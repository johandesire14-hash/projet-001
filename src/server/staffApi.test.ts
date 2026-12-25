import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { handleStaffRequest } from "./staffApi";
import {
  createStaffMember,
  getStaffMember,
  permissionsForRole,
  type StaffMember,
} from "./staffRegistry";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyId = "staff-test-key";

function signedRequest(
  nonce: string,
  method: string,
  path: string,
  body = "",
  operatorId = "operator-test",
) {
  const url = new URL(`https://mansa.test${path}`);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonicalQuery = [...url.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const message = [
    method,
    url.pathname,
    canonicalQuery,
    createHash("sha256").update(body).digest("hex"),
    timestamp,
    nonce,
    keyId,
  ].join("\n");
  const signature = sign(null, Buffer.from(message), privateKey).toString("base64url");
  return new Request(url, {
    method,
    body: method === "POST" ? body : undefined,
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Key-Id": keyId,
      "X-Internal-Timestamp": timestamp,
      "X-Internal-Nonce": nonce,
      "X-Internal-Signature": signature,
      "X-Operator-Id": operatorId,
    },
  });
}

function seedStaff(overrides: Partial<StaffMember> = {}): StaffMember {
  const member: StaffMember = {
    operatorId: "operator-test",
    email: "admin@mansa.test",
    displayName: "Admin de test",
    role: "admin",
    permissions: permissionsForRole("admin"),
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
  process.env.MANSA_STAFF_REGISTRY = JSON.stringify([member]);
  return member;
}

describe("Gestion du personnel Mansa (séparation stricte)", () => {
  beforeEach(() => {
    process.env.AFHUB_INTERNAL_PUBLIC_KEYS = JSON.stringify({
      [keyId]: publicKey.export({ type: "spki", format: "pem" }),
    });
    seedStaff();
  });

  afterEach(() => {
    delete process.env.AFHUB_INTERNAL_PUBLIC_KEYS;
    delete process.env.MANSA_STAFF_REGISTRY;
  });

  it("un administrateur peut créer un membre du personnel sans créer de compte client", async () => {
    const body = JSON.stringify({ email: "mod@mansa.test", displayName: "Modératrice Test", role: "moderator" });
    const response = await handleStaffRequest(signedRequest("create-1", "POST", "/api/internal/v1/staff", body));
    expect(response?.status).toBe(201);
    const created = await response?.json();
    expect(created.role).toBe("moderator");
    expect(created.permissions).toEqual(["users.read", "content.moderate"]);
    expect(created.status).toBe("active");
    expect(created.operatorId).toMatch(/^staff-/);
    // Le membre créé n'a aucun profil client : son identifiant est un identifiant
    // d'opérateur interne, jamais un identifiant de compte client Afhub.
    expect(getStaffMember(created.operatorId)?.email).toBe("mod@mansa.test");
  });

  it("refuse un doublon d'adresse e-mail du personnel", async () => {
    const body = JSON.stringify({ email: "admin@mansa.test", displayName: "Doublon", role: "agent" });
    const response = await handleStaffRequest(signedRequest("create-dup", "POST", "/api/internal/v1/staff", body));
    expect(response?.status).toBe(409);
  });

  it("un agent ne peut pas créer de membre du personnel", async () => {
    seedStaff({ role: "agent", permissions: ["users.read"] });
    const body = JSON.stringify({ email: "new@mansa.test", displayName: "Nouveau", role: "agent" });
    const response = await handleStaffRequest(signedRequest("create-denied", "POST", "/api/internal/v1/staff", body));
    expect(response?.status).toBe(403);
  });

  it("un compte client inconnu du registre est toujours refusé (séparation stricte)", async () => {
    const response = await handleStaffRequest(
      signedRequest("client-try", "GET", "/api/internal/v1/staff", "", "client-afhub-123"),
    );
    expect(response?.status).toBe(403);
  });

  it("suspend, réactive, change le rôle puis révoque un membre", async () => {
    const member = createStaffMember({ email: "agent@mansa.test", displayName: "Agent Test", role: "agent" });
    const base = `/api/internal/v1/staff/${member.operatorId}`;

    const suspended = await handleStaffRequest(signedRequest("suspend-1", "POST", `${base}/suspend`, "{}"));
    expect(suspended?.status).toBe(200);
    expect((await suspended?.json()).status).toBe("suspended");

    const reactivated = await handleStaffRequest(signedRequest("reactivate-1", "POST", `${base}/reactivate`, "{}"));
    expect((await reactivated?.json()).status).toBe("active");

    const roleBody = JSON.stringify({ role: "moderator" });
    const roleChanged = await handleStaffRequest(signedRequest("role-1", "POST", `${base}/role`, roleBody));
    expect(roleChanged?.status).toBe(200);
    const roleView = await roleChanged?.json();
    expect(roleView.role).toBe("moderator");
    expect(roleView.permissions).toEqual(["users.read", "content.moderate"]);

    const revoked = await handleStaffRequest(signedRequest("revoke-1", "POST", `${base}/revoke`, "{}"));
    expect((await revoked?.json()).status).toBe("revoked");
  });

  it("un membre suspendu ou révoqué ne peut plus rien faire", async () => {
    const member = createStaffMember({ email: "gone@mansa.test", displayName: "Parti Test", role: "admin" });
    const registry = (JSON.parse(process.env.MANSA_STAFF_REGISTRY ?? "[]") as StaffMember[]).map(
      (entry) => (entry.operatorId === member.operatorId ? { ...entry, status: "revoked" as const } : entry),
    );
    process.env.MANSA_STAFF_REGISTRY = JSON.stringify(registry);
    const response = await handleStaffRequest(
      signedRequest("revoked-try", "GET", "/api/internal/v1/staff", "", member.operatorId),
    );
    expect(response?.status).toBe(403);
  });

  it("la liste du personnel ne contient que des opérateurs, jamais des clients", async () => {
    createStaffMember({ email: "only-staff@mansa.test", displayName: "Staff Only", role: "agent" });
    const response = await handleStaffRequest(signedRequest("list-1", "GET", "/api/internal/v1/staff"));
    expect(response?.status).toBe(200);
    const list = await response?.json();
    expect(list.items.every((item: { operatorId: string }) => item.operatorId.startsWith("staff-") || item.operatorId === "operator-test")).toBe(true);
    expect(list.items.some((item: { email: string }) => item.email === "only-staff@mansa.test")).toBe(true);
  });
});
