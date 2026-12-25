import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";

const fakeUsers = [{ id: "user-1", email: "synthetic@example.test", created_at: "2025-01-01T00:00:00.000Z", updated_at: "2025-01-02T00:00:00.000Z", last_sign_in_at: null, banned_until: null, email_confirmed_at: "2025-01-01T00:00:00.000Z", user_metadata: {} }];
const fakeProfiles = [{ id: "user-1", display_name: "Synthetic User", handle: "synthetic", avatar_url: "", country: "ML", settings: {} }];
const updateUserById = vi.fn(async (id: string, attrs: Record<string, unknown>) => ({ data: { user: { id, ...attrs } }, error: null }));

vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { listUsers: vi.fn(async () => ({ data: { users: fakeUsers }, error: null })), updateUserById: (...args: [string, Record<string, unknown>]) => updateUserById(...args) } },
    from: vi.fn(() => ({ select: vi.fn(() => ({ in: vi.fn(async () => ({ data: fakeProfiles, error: null })) })) })),
  },
}));

import { handleInternalUsersRequest } from "./internalUsersApi";
import type { StaffMember } from "./staffRegistry";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyId = "test-key";
const operatorId = "operator-test";

function staffRegistry(overrides: Partial<StaffMember> = {}): string {
  const member: StaffMember = {
    operatorId,
    email: "operator@test.invalid",
    displayName: "Opérateur de test",
    role: "admin",
    permissions: ["users.read"],
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
  return JSON.stringify([member]);
}

function request(nonce: string = crypto.randomUUID(), method = "GET", query = "page=1&pageSize=25", path = "/api/internal/v1/users", body = "") {
  const url = new URL(`https://afhub.test${path}${query ? `?${query}` : ""}`);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonicalQuery = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  const message = [method, url.pathname, canonicalQuery, createHash("sha256").update(body).digest("hex"), timestamp, nonce, keyId].join("\n");
  const signature = sign(null, Buffer.from(message), privateKey).toString("base64url");
  return new Request(url, { method, body: method === "POST" ? body : undefined, headers: { "Content-Type": "application/json", "X-Internal-Key-Id": keyId, "X-Internal-Timestamp": timestamp, "X-Internal-Nonce": nonce, "X-Internal-Signature": signature, "X-Operator-Id": operatorId } });
}

const accountPath = "/api/internal/v1/users/11111111-2222-3333-4444-555555555555/suspend";

describe("API interne Afhub users read-only", () => {
  beforeEach(() => {
    process.env.AFHUB_INTERNAL_PUBLIC_KEYS = JSON.stringify({ [keyId]: publicKey.export({ type: "spki", format: "pem" }) });
    process.env.MANSA_STAFF_REGISTRY = staffRegistry();
    updateUserById.mockClear();
  });
  afterEach(() => { delete process.env.AFHUB_INTERNAL_PUBLIC_KEYS; delete process.env.MANSA_STAFF_REGISTRY; });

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
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ permissions: [] });
    expect((await handleInternalUsersRequest(request("no-permission")))?.status).toBe(403);
  });

  it("refuse un opérateur suspendu et un rejeu de nonce", async () => {
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ status: "suspended" });
    expect((await handleInternalUsersRequest(request("suspended")))?.status).toBe(403);
    process.env.MANSA_STAFF_REGISTRY = staffRegistry();
    const first = request("replayed");
    expect((await handleInternalUsersRequest(first))?.status).toBe(200);
    expect((await handleInternalUsersRequest(request("replayed")))?.status).toBe(409);
  });

  it("refuse les écritures", async () => {
    expect((await handleInternalUsersRequest(request("write", "POST")))?.status).toBe(405);
  });

  it("refuse la gestion des comptes sans permission users.manage", async () => {
    const response = await handleInternalUsersRequest(request("manage-denied", "POST", "", accountPath, JSON.stringify({ reason: "Test synthétique" })));
    expect(response?.status).toBe(403);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("suspend puis réactive un compte avec users.manage", async () => {
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ permissions: ["users.read", "users.manage"] });
    const suspend = await handleInternalUsersRequest(request("suspend", "POST", "", accountPath, JSON.stringify({ reason: "Test synthétique" })));
    expect(suspend?.status).toBe(200);
    expect((await suspend?.json()).status).toBe("Suspendu");
    expect(updateUserById).toHaveBeenLastCalledWith("11111111-2222-3333-4444-555555555555", { ban_duration: "876000h" });
    const reactivate = await handleInternalUsersRequest(request("reactivate", "POST", "", "/api/internal/v1/users/11111111-2222-3333-4444-555555555555/reactivate", JSON.stringify({ reason: "Test synthétique" })));
    expect(reactivate?.status).toBe(200);
    expect(updateUserById).toHaveBeenLastCalledWith("11111111-2222-3333-4444-555555555555", { ban_duration: "none" });
  });

  it("exige un motif, un identifiant valide et refuse le rejeu d’une action", async () => {
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ permissions: ["users.read", "users.manage"] });
    expect((await handleInternalUsersRequest(request("no-reason", "POST", "", accountPath, JSON.stringify({ reason: "x" }))))?.status).toBe(400);
    expect((await handleInternalUsersRequest(request("bad-id", "POST", "", "/api/internal/v1/users/not-an-id/suspend", JSON.stringify({ reason: "Motif valide" }))))?.status).toBe(400);
    const body = JSON.stringify({ reason: "Motif valide" });
    expect((await handleInternalUsersRequest(request("replay-action", "POST", "", accountPath, body)))?.status).toBe(200);
    expect((await handleInternalUsersRequest(request("replay-action", "POST", "", accountPath, body)))?.status).toBe(409);
  });
});
