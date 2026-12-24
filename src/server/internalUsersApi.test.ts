import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";

const fakeUsers = [{ id: "user-1", email: "synthetic@example.test", created_at: "2025-01-01T00:00:00.000Z", updated_at: "2025-01-02T00:00:00.000Z", last_sign_in_at: null, banned_until: null, email_confirmed_at: "2025-01-01T00:00:00.000Z", user_metadata: {} }];
const fakeProfiles = [{ id: "user-1", display_name: "Synthetic User", handle: "synthetic", avatar_url: "", country: "ML", settings: {} }];

vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { listUsers: vi.fn(async () => ({ data: { users: fakeUsers }, error: null })) } },
    from: vi.fn(() => ({ select: vi.fn(() => ({ in: vi.fn(async () => ({ data: fakeProfiles, error: null })) })) })),
  },
}));

import { handleInternalUsersRequest } from "./internalUsersApi";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyId = "test-key";
const operatorId = "operator-test";

function request(nonce: string = crypto.randomUUID(), method = "GET", query = "page=1&pageSize=25") {
  const url = new URL(`https://afhub.test/api/internal/v1/users?${query}`);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonicalQuery = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  const message = [method, url.pathname, canonicalQuery, createHash("sha256").update("").digest("hex"), timestamp, nonce, keyId].join("\n");
  const signature = sign(null, Buffer.from(message), privateKey).toString("base64url");
  return new Request(url, { method, headers: { "X-Internal-Key-Id": keyId, "X-Internal-Timestamp": timestamp, "X-Internal-Nonce": nonce, "X-Internal-Signature": signature, "X-Operator-Id": operatorId } });
}

describe("API interne Afhub users read-only", () => {
  beforeEach(() => {
    process.env.AFHUB_INTERNAL_PUBLIC_KEYS = JSON.stringify({ [keyId]: publicKey.export({ type: "spki", format: "pem" }) });
    process.env.AFHUB_INTERNAL_OPERATOR_GRANTS = JSON.stringify({ [operatorId]: { status: "active", permissions: ["users.read"] } });
  });
  afterEach(() => { delete process.env.AFHUB_INTERNAL_PUBLIC_KEYS; delete process.env.AFHUB_INTERNAL_OPERATOR_GRANTS; });

  it("accepte une signature valide et retourne les données synthétiques", async () => {
    const response = await handleInternalUsersRequest(request("valid-nonce"));
    expect(response?.status).toBe(200);
    expect((await response?.json()).items[0].id).toBe("user-1");
  });

  it("refuse une signature invalide", async () => {
    const invalid = request("invalid-nonce");
    invalid.headers.set("X-Internal-Signature", "invalid");
    expect((await handleInternalUsersRequest(invalid))?.status).toBe(401);
  });

  it("refuse un opérateur inconnu ou sans permission", async () => {
    const unknown = request("unknown-operator");
    unknown.headers.set("X-Operator-Id", "unknown");
    expect((await handleInternalUsersRequest(unknown))?.status).toBe(403);
    process.env.AFHUB_INTERNAL_OPERATOR_GRANTS = JSON.stringify({ [operatorId]: { status: "active", permissions: [] } });
    expect((await handleInternalUsersRequest(request("no-permission")))?.status).toBe(403);
  });

  it("refuse un opérateur suspendu et un rejeu de nonce", async () => {
    process.env.AFHUB_INTERNAL_OPERATOR_GRANTS = JSON.stringify({ [operatorId]: { status: "suspended", permissions: ["users.read"] } });
    expect((await handleInternalUsersRequest(request("suspended")))?.status).toBe(403);
    process.env.AFHUB_INTERNAL_OPERATOR_GRANTS = JSON.stringify({ [operatorId]: { status: "active", permissions: ["users.read"] } });
    const first = request("replayed");
    expect((await handleInternalUsersRequest(first))?.status).toBe(200);
    expect((await handleInternalUsersRequest(request("replayed")))?.status).toBe(409);
  });

  it("refuse les écritures", async () => {
    expect((await handleInternalUsersRequest(request("write", "POST")))?.status).toBe(405);
  });
});
