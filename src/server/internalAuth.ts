// Vérification partagée des requêtes internes signées (Ed25519).
//
// Utilisé par les routes internes Afhub (utilisateurs, paiements, personnel).
// - Signature Ed25519 avec clé publique indexée par keyId (AFHUB_INTERNAL_PUBLIC_KEYS).
// - Horodatage borné (±300 s) et nonce anti-rejeu en mémoire.
// - Opérateur vérifié dans le registre du personnel Mansa (MANSA_STAFF_REGISTRY),
//   jamais un compte client Afhub, avec la permission requise.
// Aucun secret n'est exposé au navigateur : ce module ne tourne que côté serveur.
import { createHash, createPublicKey, verify } from "node:crypto";
import { getStaffMember, hasStaffPermission, type StaffPermission } from "./staffRegistry";

const CLOCK_SKEW_SECONDS = 300;
const NONCE_TTL_MS = CLOCK_SKEW_SECONDS * 2 * 1000;
const consumedNonces = new Map<string, number>();

export function internalJson(data: unknown, status = 200, headers: HeadersInit = {}) {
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

function canonicalMessage(request: Request, url: URL, timestamp: string, nonce: string, keyId: string, body: string) {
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

export type InternalAuthResult =
  | { operatorId: string }
  | { error: string; status: number };

export function verifyInternalRequest(
  request: Request,
  url: URL,
  body: string,
  requiredPermission: StaffPermission,
): InternalAuthResult {
  const keyId = request.headers.get("x-internal-key-id");
  const timestamp = request.headers.get("x-internal-timestamp");
  const nonce = request.headers.get("x-internal-nonce");
  const signature = request.headers.get("x-internal-signature");
  const operatorId = request.headers.get("x-operator-id");
  if (!keyId || !timestamp || !nonce || !signature || !operatorId) return { error: "Requête interne incomplète.", status: 401 };

  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > CLOCK_SKEW_SECONDS) {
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
    valid = verify(null, Buffer.from(canonicalMessage(request, url, timestamp, nonce, keyId, body)), createPublicKey(publicKeyPem), Buffer.from(signature, "base64url"));
  } catch {
    valid = false;
  }
  if (!valid) return { error: "Signature interne invalide.", status: 401 };

  consumedNonces.set(nonceKey, now + NONCE_TTL_MS);
  // Séparation stricte : seul un membre du registre du personnel Mansa peut
  // agir ici. Un compte client Afhub n'est jamais reconnu comme opérateur.
  const staff = getStaffMember(operatorId);
  if (!staff || staff.status !== "active") return { error: "Opérateur non autorisé.", status: 403 };
  if (!hasStaffPermission(staff, requiredPermission)) return { error: "Permission insuffisante.", status: 403 };
  return { operatorId };
}
