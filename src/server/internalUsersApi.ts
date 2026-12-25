import { supabaseAdmin } from "../integrations/supabase/client.server";
import { internalJson as json, verifyInternalRequest } from "./internalAuth";

type UserListItem = {
  id: string;
  name: string;
  handle: string;
  email: string;
  joinedAt: string;
  activityDate: string;
  status: "Actif" | "Suspendu";
  role: string;
  company: string;
  location: string;
  verified: boolean;
  avatarUrl: string;
};

function normalizeSearch(value: string | null) {
  return (value ?? "").trim().slice(0, 120);
}

function mapUser(user: Record<string, any>, profile: Record<string, any> | null): UserListItem {
  const settings = (profile?.settings ?? {}) as Record<string, unknown>;
  const name = profile?.display_name?.trim() || user.user_metadata?.full_name?.trim() || user.email?.split("@")[0] || "Utilisateur";
  const role = typeof settings.accountType === "string" ? settings.accountType : profile?.settings?.storeName ? "Créatrice" : "Utilisateur";
  return {
    id: user.id,
    name,
    handle: profile?.handle ? `@${String(profile.handle).replace(/^@/, "")}` : "—",
    email: user.email ?? "—",
    joinedAt: user.created_at,
    activityDate: user.last_sign_in_at ?? user.updated_at ?? user.created_at,
    status: user.banned_until ? "Suspendu" : "Actif",
    role,
    company: typeof settings.storeName === "string" && settings.storeName ? settings.storeName : "—",
    location: profile?.country ?? "—",
    verified: Boolean(user.email_confirmed_at) || settings.verified === true,
    avatarUrl: profile?.avatar_url ?? "",
  };
}

async function listUsers(url: URL) {
  const page = Math.max(1, Math.min(Number(url.searchParams.get("page") ?? "1") || 1, 10000));
  const perPage = Math.max(1, Math.min(Number(url.searchParams.get("pageSize") ?? "25") || 25, 100));
  const query = normalizeSearch(url.searchParams.get("q"));
  const fetchPage = async (requestedPage: number, requestedPerPage: number) => supabaseAdmin.auth.admin.listUsers({ page: requestedPage, perPage: requestedPerPage });
  let authResult = await fetchPage(page, perPage);
  if (authResult.error) return json({ error: "Lecture des utilisateurs Afhub indisponible." }, 502);
  let users = authResult.data.users;
  let totalFromAuth = (authResult.data as any).total as number | undefined;
  if (query) {
    // Supabase Auth does not expose a server-side search predicate. For a
    // bounded administrative read, scan at most 10,000 synthetic/account
    // records, then paginate the filtered projection below.
    const firstSearchPage = await fetchPage(1, perPage);
    if (firstSearchPage.error) return json({ error: "Lecture des utilisateurs Afhub indisponible." }, 502);
    const allUsers = [...firstSearchPage.data.users];
    users = firstSearchPage.data.users;
    for (let scanPage = 2; users.length === perPage && scanPage <= 100; scanPage += 1) {
      authResult = await fetchPage(scanPage, perPage);
      if (authResult.error) return json({ error: "Lecture des utilisateurs Afhub indisponible." }, 502);
      users = authResult.data.users;
      allUsers.push(...users);
    }
    users = allUsers;
    totalFromAuth = allUsers.length;
  }
  const ids = users.map((user) => user.id);
  let profiles = new Map<string, Record<string, any>>();
  if (ids.length) {
    // The generated Database type in this checkout only contains user_roles;
    // profiles remains the existing runtime source of truth for creator identity.
    const profileResult = await (supabaseAdmin as any).from("profiles").select("id,display_name,handle,avatar_url,country,settings").in("id", ids);
    if (profileResult.error) return json({ error: "Lecture des profils Afhub indisponible." }, 502);
    profiles = new Map<string, Record<string, any>>((profileResult.data ?? []).map((profile: Record<string, any>) => [profile.id, profile]));
  }

  let items = users.map((user) => mapUser(user as Record<string, any>, profiles.get(user.id) ?? null));
  if (query) {
    const normalized = query.toLocaleLowerCase("fr");
    items = items.filter((item) => `${item.id} ${item.name} ${item.handle} ${item.email}`.toLocaleLowerCase("fr").includes(normalized));
  }
  const total = query ? items.length : totalFromAuth ?? items.length;
  const pagedItems = query ? items.slice((page - 1) * perPage, page * perPage) : items;
  return json({ items: pagedItems, page, pageSize: perPage, total, hasMore: query ? page * perPage < total : users.length === perPage });
}

const SUSPEND_BAN_DURATION = "876000h"; // ~100 years: suspension until an operator reactivates.
const USER_ID_PATTERN = /^[0-9a-fA-F-]{36}$/;

async function setUserSuspension(userId: string, suspended: boolean, reason: string) {
  const result = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: suspended ? SUSPEND_BAN_DURATION : "none",
  });
  if (result.error || !result.data?.user) {
    const notFound = /not found|missing/i.test(result.error?.message ?? "");
    return json({ error: notFound ? "Utilisateur Afhub introuvable." : "Mise à jour du compte Afhub indisponible." }, notFound ? 404 : 502);
  }
  // Operational trail without personal payloads.
  console.info("[internal-api] account status changed", { userId, suspended, reasonLength: reason.length });
  return json({ id: userId, status: suspended ? "Suspendu" : "Actif" });
}

function readReason(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    const reason = typeof parsed.reason === "string" ? parsed.reason.trim() : "";
    return reason.length >= 3 && reason.length <= 500 ? reason : null;
  } catch {
    return null;
  }
}

export async function handleInternalUsersRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/internal/v1/users")) return null;

  const actionMatch = /^\/api\/internal\/v1\/users\/([^/]+)\/(suspend|reactivate)$/.exec(url.pathname);
  if (url.pathname !== "/api/internal/v1/users" && !actionMatch) return json({ error: "Ressource introuvable." }, 404);
  const method = actionMatch ? "POST" : "GET";
  if (request.method !== method) return json({ error: "Méthode non autorisée." }, 405, { allow: method });

  const body = method === "POST" ? await request.text() : "";
  if (body.length > 2048) return json({ error: "Requête trop volumineuse." }, 413);
  const auth = verifyInternalRequest(request, url, body, actionMatch ? "users.manage" : "users.read");
  if ("error" in auth) return json({ error: auth.error }, auth.status);

  if (!actionMatch) return listUsers(url);

  const userId = decodeURIComponent(actionMatch[1]);
  if (!USER_ID_PATTERN.test(userId)) return json({ error: "Identifiant utilisateur invalide." }, 400);
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return json({ error: "Content-Type application/json requis." }, 415);
  const reason = readReason(body);
  if (!reason) return json({ error: "Motif requis (3 à 500 caractères)." }, 400);
  return setUserSuspension(userId, actionMatch[2] === "suspend", reason);
}
