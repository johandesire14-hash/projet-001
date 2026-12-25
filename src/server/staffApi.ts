// Gestion du personnel Mansa Hub (comptes opérateurs), côté serveur uniquement.
//
// Séparation stricte avec les clients Afhub :
// - Ces routes ne lisent ni ne modifient jamais la liste des clients Afhub.
// - Un compte client ne peut ni créer un membre du personnel, ni s'auto-attribuer
//   un rôle, ni suspendre/révoquer un membre du personnel.
// - Chaque action exige : signature valide d'un opérateur + membre du personnel
//   actif + permission précise, vérifiés côté serveur avant toute écriture.
// - La création d'un compte personnel ne crée AUCUN compte client : aucun profil
//   Afhub n'est créé pour un membre du personnel.
//
// Routes :
//   GET  /api/internal/v1/staff                         (staff.read)
//   POST /api/internal/v1/staff                         (staff.manage) créer un membre
//   POST /api/internal/v1/staff/:operatorId/role        (staff.manage) changer le rôle
//   POST /api/internal/v1/staff/:operatorId/suspend     (staff.manage) suspendre
//   POST /api/internal/v1/staff/:operatorId/reactivate  (staff.manage) réactiver
//   POST /api/internal/v1/staff/:operatorId/revoke      (staff.manage) révoquer

import { createHash, createPublicKey, verify } from "node:crypto";
import {
  createStaffMember,
  getStaffMember,
  hasStaffPermission,
  isStaffPermission,
  isStaffRole,
  readStaffRegistry,
  revokeStaffMember,
  setStaffRole,
  setStaffStatus,
  toPublicStaffView,
  type StaffPermission,
} from "./staffRegistry";

const CLOCK_SKEW_SECONDS = 300;
const NONCE_TTL_MS = CLOCK_SKEW_SECONDS * 2 * 1000;
const consumedNonces = new Map<string, number>();

const MAX_BODY_BYTES = 4096;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OPERATOR_ID_PATTERN = /^staff-[0-9a-fA-F-]{36}$/;

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

function envJson<T>(name: string, fallback: T): T {
  const raw = process.env[name];
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Configuration ${name} invalide`);
  }
}

function canonicalQuery(url: URL) {
  return [...url.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

function bodyHash(body: string) {
  return createHash("sha256").update(body).digest("hex");
}

function canonicalMessage(
  request: Request,
  url: URL,
  timestamp: string,
  nonce: string,
  keyId: string,
  body: string,
) {
  return [
    request.method.toUpperCase(),
    url.pathname,
    canonicalQuery(url),
    bodyHash(body),
    timestamp,
    nonce,
    keyId,
  ].join("\n");
}

function cleanupNonces(now: number) {
  for (const [nonce, expiresAt] of consumedNonces) {
    if (expiresAt <= now) consumedNonces.delete(nonce);
  }
}

function verifyStaffRequest(
  request: Request,
  url: URL,
  body: string,
  requiredPermission: StaffPermission,
) {
  const keyId = request.headers.get("x-internal-key-id");
  const timestamp = request.headers.get("x-internal-timestamp");
  const nonce = request.headers.get("x-internal-nonce");
  const signature = request.headers.get("x-internal-signature");
  const operatorId = request.headers.get("x-operator-id");
  if (!keyId || !timestamp || !nonce || !signature || !operatorId) {
    return { error: "Requête interne incomplète.", status: 401 };
  }

  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(nowSeconds - timestampSeconds) > CLOCK_SKEW_SECONDS
  ) {
    return { error: "Requête interne expirée.", status: 401 };
  }

  const now = Date.now();
  cleanupNonces(now);
  const nonceKey = `${keyId}:${nonce}`;
  if (consumedNonces.has(nonceKey)) return { error: "Rejeu détecté.", status: 409 };

  const publicKeys = envJson<Record<string, string>>("AFHUB_INTERNAL_PUBLIC_KEYS", {});
  const publicKeyPem = publicKeys[keyId];
  if (!publicKeyPem) return { error: "Clé interne inconnue.", status: 401 };

  let valid = false;
  try {
    valid = verify(
      null,
      Buffer.from(canonicalMessage(request, url, timestamp, nonce, keyId, body)),
      createPublicKey(publicKeyPem),
      Buffer.from(signature, "base64url"),
    );
  } catch {
    valid = false;
  }
  if (!valid) return { error: "Signature interne invalide.", status: 401 };

  consumedNonces.set(nonceKey, now + NONCE_TTL_MS);

  // Seul un membre actif du registre du personnel Mansa est reconnu ici.
  const staff = getStaffMember(operatorId);
  if (!staff || staff.status !== "active") {
    return { error: "Opérateur non autorisé.", status: 403 };
  }
  if (!hasStaffPermission(staff, requiredPermission)) {
    return { error: "Permission insuffisante.", status: 403 };
  }
  return { operatorId, staff };
}

function parseJsonBody(body: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(body) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function handleCreateStaff(body: string) {
  const payload = parseJsonBody(body);
  if (!payload) return json({ error: "Corps JSON invalide." }, 400);

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const displayName =
    typeof payload.displayName === "string" ? payload.displayName.trim() : "";
  if (!EMAIL_PATTERN.test(email)) return json({ error: "Adresse e-mail invalide." }, 400);
  if (displayName.length < 2 || displayName.length > 120) {
    return json({ error: "Nom d'affichage invalide." }, 400);
  }
  if (!isStaffRole(payload.role)) {
    return json({ error: "Rôle invalide (admin, moderator ou agent)." }, 400);
  }

  let permissions: StaffPermission[] | undefined;
  if (payload.permissions !== undefined) {
    if (
      !Array.isArray(payload.permissions) ||
      !payload.permissions.every((permission) => isStaffPermission(permission))
    ) {
      return json({ error: "Permissions invalides." }, 400);
    }
    permissions = payload.permissions as StaffPermission[];
  }

  const authUserId =
    typeof payload.authUserId === "string" && payload.authUserId.trim()
      ? payload.authUserId.trim()
      : undefined;

  try {
    const member = createStaffMember({ email, displayName, role: payload.role, permissions, authUserId });
    console.info("[staff-api] membre du personnel créé", { operatorId: member.operatorId, role: member.role });
    return json(toPublicStaffView(member), 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Création impossible.";
    return json({ error: message }, 409);
  }
}

function handleStaffAction(operatorId: string, action: string, body: string) {
  if (!OPERATOR_ID_PATTERN.test(operatorId)) {
    return json({ error: "Identifiant opérateur invalide." }, 400);
  }
  const target = getStaffMember(operatorId);
  if (!target) return json({ error: "Membre du personnel introuvable." }, 404);

  try {
    switch (action) {
      case "role": {
        const payload = parseJsonBody(body);
        if (!payload || !isStaffRole(payload.role)) {
          return json({ error: "Rôle invalide (admin, moderator ou agent)." }, 400);
        }
        const updated = setStaffRole(operatorId, payload.role);
        console.info("[staff-api] rôle du personnel modifié", { operatorId, role: updated.role });
        return json(toPublicStaffView(updated));
      }
      case "suspend": {
        const updated = setStaffStatus(operatorId, "suspended");
        console.info("[staff-api] membre du personnel suspendu", { operatorId });
        return json(toPublicStaffView(updated));
      }
      case "reactivate": {
        const updated = setStaffStatus(operatorId, "active");
        console.info("[staff-api] membre du personnel réactivé", { operatorId });
        return json(toPublicStaffView(updated));
      }
      case "revoke": {
        const updated = revokeStaffMember(operatorId);
        console.info("[staff-api] membre du personnel révoqué", { operatorId });
        return json(toPublicStaffView(updated));
      }
      default:
        return json({ error: "Action introuvable." }, 404);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action impossible.";
    return json({ error: message }, 400);
  }
}

export async function handleStaffRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/internal/v1/staff")) return null;

  const actionMatch =
    /^\/api\/internal\/v1\/staff\/([^/]+)\/(role|suspend|reactivate|revoke)$/.exec(url.pathname);
  const isCollection = url.pathname === "/api/internal/v1/staff";
  if (!isCollection && !actionMatch) return json({ error: "Ressource introuvable." }, 404);

  const method = isCollection && request.method === "GET" ? "GET" : "POST";
  if (request.method !== method) {
    return json({ error: "Méthode non autorisée." }, 405, { allow: method });
  }

  const body = method === "POST" ? await request.text() : "";
  if (body.length > MAX_BODY_BYTES) return json({ error: "Requête trop volumineuse." }, 413);

  const requiredPermission: StaffPermission = isCollection && method === "GET" ? "staff.read" : "staff.manage";
  const auth = verifyStaffRequest(request, url, body, requiredPermission);
  if ("error" in auth) return json({ error: auth.error }, auth.status);

  if (isCollection && method === "GET") {
    return json({ items: readStaffRegistry().map(toPublicStaffView) });
  }
  if (isCollection) return handleCreateStaff(body);

  const operatorId = decodeURIComponent(actionMatch![1]);
  return handleStaffAction(operatorId, actionMatch![2], body);
}
