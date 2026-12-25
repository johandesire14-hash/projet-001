// API interne Afhub — paiements (lecture seule).
//
// Même modèle de sécurité que l'API interne utilisateurs :
// - requête signée Ed25519, vérifiée par verifyInternalRequest ;
// - permission dédiée « payments.read » exigée (jamais accordée par défaut) ;
// - lecture côté serveur via le client administrateur Supabase (service_role),
//   qui contourne la RLS uniquement ici, jamais exposé au navigateur ;
// - aucune écriture : seuls des GET sont acceptés, toute autre méthode est refusée ;
// - seuls les champs d'affichage nécessaires quittent le serveur Afhub
//   (jamais d'idempotency_key, jamais de métadonnées internes).
import { supabaseAdmin } from "../integrations/supabase/client.server";
import { internalJson as json, verifyInternalRequest } from "./internalAuth";

const PAYMENT_STATUSES = ["pending", "success", "failed"] as const;
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

type PaymentListItem = {
  id: string;
  clientId: string;
  clientName: string;
  clientEmail: string;
  offerId: string;
  offerName: string;
  companyId: string;
  companyName: string;
  amount: number | null;
  currency: string;
  status: PaymentStatus | string;
  billingCycle: string;
  provider: string;
  sasPayReference: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
};

function normalizeSearch(value: string | null) {
  return (value ?? "").trim().slice(0, 120);
}

function text(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function toAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function listPayments(url: URL) {
  const page = Math.max(1, Math.min(Number(url.searchParams.get("page") ?? "1") || 1, 10000));
  const perPage = Math.max(1, Math.min(Number(url.searchParams.get("pageSize") ?? "25") || 25, 100));
  const query = normalizeSearch(url.searchParams.get("q"));
  const statusParam = (url.searchParams.get("status") ?? "").trim().toLowerCase();
  const status = (PAYMENT_STATUSES as readonly string[]).includes(statusParam)
    ? (statusParam as PaymentStatus)
    : null;

  // Base de la requête : les vrais paiements enregistrés dans Supabase.
  let paymentsQuery = (supabaseAdmin as any)
    .from("payments")
    .select(
      "id,user_id,offer_id,amount,currency,billing_cycle,status,provider,sas_pay_transaction_id,created_at,updated_at,confirmed_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });
  if (status) paymentsQuery = paymentsQuery.eq("status", status);
  if (!query) {
    // Sans recherche : pagination directe en base, total exact.
    const from = (page - 1) * perPage;
    const result = await paymentsQuery.range(from, from + perPage - 1);
    if (result.error) return json({ error: "Lecture des paiements Afhub indisponible." }, 502);
    const rows = (result.data ?? []) as Record<string, any>[];
    const total = typeof result.count === "number" ? result.count : rows.length;
    const items = await mapPayments(rows);
    return json({ items, page, pageSize: perPage, total, hasMore: page * perPage < total });
  }

  // Avec recherche : lecture bornée (5 000 lignes récentes, triées par date)
  // puis filtrage sur la projection d'affichage, comme pour les utilisateurs.
  const SEARCH_SCAN_LIMIT = 5000;
  const scan = await paymentsQuery.limit(SEARCH_SCAN_LIMIT);
  if (scan.error) return json({ error: "Lecture des paiements Afhub indisponible." }, 502);
  const scanned = (scan.data ?? []) as Record<string, any>[];
  const allItems = await mapPayments(scanned);
  const normalized = query.toLocaleLowerCase("fr");
  const filtered = allItems.filter((item) =>
    `${item.id} ${item.clientId} ${item.clientName} ${item.clientEmail} ${item.offerId} ${item.offerName} ${item.companyId} ${item.companyName} ${item.sasPayReference}`
      .toLocaleLowerCase("fr")
      .includes(normalized),
  );
  const total = filtered.length;
  const pagedItems = filtered.slice((page - 1) * perPage, page * perPage);
  return json({ items: pagedItems, page, pageSize: perPage, total, hasMore: page * perPage < total });
}

async function mapPayments(rows: Record<string, any>[]): Promise<PaymentListItem[]> {
  if (!rows.length) return [];

  const clientIds = [...new Set(rows.map((row) => String(row.user_id ?? "")).filter(Boolean))];
  const offerIds = [...new Set(rows.map((row) => String(row.offer_id ?? "")).filter(Boolean))];

  // Noms des clients : profils publics uniquement (même source que les utilisateurs).
  const clients = new Map<string, { name: string; email: string }>();
  if (clientIds.length) {
    const profileResult = await (supabaseAdmin as any)
      .from("profiles")
      .select("id,display_name")
      .in("id", clientIds);
    if (!profileResult.error) {
      for (const profile of profileResult.data ?? []) {
        clients.set(String(profile.id), { name: text(profile.display_name, 200), email: "" });
      }
    }
    // E-mail : lu dans Auth côté serveur, jamais renvoyé au-delà de cette projection.
    for (const clientId of clientIds) {
      const authResult = await supabaseAdmin.auth.admin.getUserById(clientId);
      if (!authResult.error && authResult.data?.user?.email) {
        const entry = clients.get(clientId) ?? { name: "", email: "" };
        entry.email = String(authResult.data.user.email);
        clients.set(clientId, entry);
      }
    }
  }

  // Offres et entreprises référencées.
  const offers = new Map<string, { name: string; companyId: string; companyName: string }>();
  if (offerIds.length) {
    const offerResult = await (supabaseAdmin as any)
      .from("offers")
      .select("id,name,title,company_id,company_name")
      .in("id", offerIds);
    if (!offerResult.error) {
      for (const offer of offerResult.data ?? []) {
        offers.set(String(offer.id), {
          name: text(offer.name || offer.title, 200),
          companyId: text(offer.company_id, 128),
          companyName: text(offer.company_name, 200),
        });
      }
    }
  }

  return rows.map((row) => {
    const clientId = text(row.user_id, 128);
    const offerId = text(row.offer_id, 128);
    const client = clients.get(clientId);
    const offer = offers.get(offerId);
    return {
      id: text(row.id, 128),
      clientId,
      clientName: client?.name || "Client Afhub",
      clientEmail: client?.email || "—",
      offerId,
      offerName: offer?.name || "Offre Afhub",
      companyId: offer?.companyId || "",
      companyName: offer?.companyName || "",
      amount: toAmount(row.amount),
      currency: text(row.currency, 20).toUpperCase(),
      status: text(row.status, 40) || "pending",
      billingCycle: text(row.billing_cycle, 40),
      provider: text(row.provider, 40),
      sasPayReference: text(row.sas_pay_transaction_id, 128),
      createdAt: text(row.created_at, 80),
      updatedAt: text(row.updated_at, 80),
      confirmedAt: row.confirmed_at ? text(row.confirmed_at, 80) : null,
    };
  });
}

export async function handleInternalPaymentsRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/internal/v1/payments")) return null;
  if (url.pathname !== "/api/internal/v1/payments") return json({ error: "Ressource introuvable." }, 404);
  if (request.method !== "GET") return json({ error: "Méthode non autorisée." }, 405, { allow: "GET" });

  const auth = verifyInternalRequest(request, url, "", "payments.read");
  if ("error" in auth) return json({ error: auth.error }, auth.status);
  return listPayments(url);
}
