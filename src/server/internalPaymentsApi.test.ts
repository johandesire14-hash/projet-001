import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync, sign } from "node:crypto";

const fakePayments = [
  {
    id: "pay-1",
    user_id: "11111111-2222-3333-4444-555555555555",
    offer_id: "22222222-3333-4444-5555-666666666666",
    amount: "15000.00",
    currency: "XOF",
    billing_cycle: "monthly",
    status: "success",
    provider: "saspay",
    sas_pay_transaction_id: "SASPAY-TEST-1",
    created_at: "2026-01-02T00:00:00.000Z",
    updated_at: "2026-01-02T00:05:00.000Z",
    confirmed_at: "2026-01-02T00:05:00.000Z",
    idempotency_key: "SECRET-IDEMPOTENCY-KEY",
  },
];
const fakeProfiles = [
  { id: "11111111-2222-3333-4444-555555555555", display_name: "Cliente Synthétique" },
];
const fakeOffers = [
  {
    id: "22222222-3333-4444-5555-666666666666",
    name: "Offre Synthétique",
    title: null,
    company_id: "comp-test",
    company_name: "Entreprise Synthétique",
  },
];

function chain(rows: unknown[], count: number) {
  const builder: Record<string, unknown> = {
    select: () => builder,
    order: () => builder,
    eq: () => builder,
    range: async () => ({ data: rows, count, error: null }),
    limit: async () => ({ data: rows, count, error: null }),
    in: async () => ({ data: rows, error: null }),
  };
  return builder;
}

vi.mock("../integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        getUserById: vi.fn(async () => ({
          data: { user: { email: "cliente@example.test" } },
          error: null,
        })),
      },
    },
    from: vi.fn((table: string) => {
      if (table === "payments") return chain(fakePayments, fakePayments.length);
      if (table === "profiles") return chain(fakeProfiles, fakeProfiles.length);
      if (table === "offers") return chain(fakeOffers, fakeOffers.length);
      return chain([], 0);
    }),
  },
}));

import { handleInternalPaymentsRequest } from "./internalPaymentsApi";
import type { StaffMember } from "./staffRegistry";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const keyId = "test-key";
const operatorId = "operator-test";

function staffRegistry(overrides: Partial<StaffMember> = {}): string {
  const member: StaffMember = {
    operatorId,
    email: "operator@test.invalid",
    displayName: "Opérateur de test",
    role: "agent",
    permissions: ["payments.read"],
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
  return JSON.stringify([member]);
}

function request(
  nonce: string = crypto.randomUUID(),
  method = "GET",
  query = "page=1&pageSize=25",
  path = "/api/internal/v1/payments",
) {
  const url = new URL(`https://afhub.test${path}${query ? `?${query}` : ""}`);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonicalQuery = [...url.searchParams.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const message = [method, url.pathname, canonicalQuery, createHash("sha256").update("").digest("hex"), timestamp, nonce, keyId].join("\n");
  const signature = sign(null, Buffer.from(message), privateKey).toString("base64url");
  return new Request(url, {
    method,
    headers: {
      "X-Internal-Key-Id": keyId,
      "X-Internal-Timestamp": timestamp,
      "X-Internal-Nonce": nonce,
      "X-Internal-Signature": signature,
      "X-Operator-Id": operatorId,
    },
  });
}

describe("API interne Afhub payments lecture seule", () => {
  beforeEach(() => {
    process.env.AFHUB_INTERNAL_PUBLIC_KEYS = JSON.stringify({ [keyId]: publicKey.export({ type: "spki", format: "pem" }) });
    process.env.MANSA_STAFF_REGISTRY = staffRegistry();
  });
  afterEach(() => {
    delete process.env.AFHUB_INTERNAL_PUBLIC_KEYS;
    delete process.env.MANSA_STAFF_REGISTRY;
  });

  it("accepte une signature valide avec payments.read et retourne la projection", async () => {
    const response = await handleInternalPaymentsRequest(request("valid-nonce"));
    expect(response?.status).toBe(200);
    const body = await response?.json();
    expect(body.items[0].id).toBe("pay-1");
    expect(body.items[0].amount).toBe(15000);
    expect(body.items[0].currency).toBe("XOF");
    expect(body.items[0].status).toBe("success");
    expect(body.items[0].sasPayReference).toBe("SASPAY-TEST-1");
    expect(body.items[0].clientName).toBe("Cliente Synthétique");
    expect(body.items[0].offerName).toBe("Offre Synthétique");
    expect(body.total).toBe(1);
    // Aucun champ sensible ne doit quitter le serveur Afhub.
    expect(JSON.stringify(body)).not.toContain("SECRET-IDEMPOTENCY-KEY");
    expect(JSON.stringify(body)).not.toContain("idempotency");
  });

  it("refuse un opérateur sans payments.read, même avec users.read", async () => {
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ permissions: ["users.read"] });
    expect((await handleInternalPaymentsRequest(request("users-only")))?.status).toBe(403);
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ permissions: [] });
    expect((await handleInternalPaymentsRequest(request("no-permission")))?.status).toBe(403);
  });

  it("refuse une signature invalide, un opérateur inconnu et un rejeu", async () => {
    const invalid = request("invalid-nonce");
    invalid.headers.set("X-Internal-Signature", "invalid");
    expect((await handleInternalPaymentsRequest(invalid))?.status).toBe(401);

    const unknown = request("unknown-operator");
    unknown.headers.set("X-Operator-Id", "unknown");
    expect((await handleInternalPaymentsRequest(unknown))?.status).toBe(403);

    const first = request("replayed");
    expect((await handleInternalPaymentsRequest(first))?.status).toBe(200);
    expect((await handleInternalPaymentsRequest(request("replayed")))?.status).toBe(409);
  });

  it("refuse toute écriture et les ressources inconnues", async () => {
    expect((await handleInternalPaymentsRequest(request("write", "POST")))?.status).toBe(405);
    expect((await handleInternalPaymentsRequest(request("delete", "DELETE")))?.status).toBe(405);
    expect((await handleInternalPaymentsRequest(request("other", "GET", "", "/api/internal/v1/payments/abc")))?.status).toBe(404);
  });

  it("refuse un opérateur suspendu", async () => {
    process.env.MANSA_STAFF_REGISTRY = staffRegistry({ status: "suspended" });
    expect((await handleInternalPaymentsRequest(request("suspended")))?.status).toBe(403);
  });
});
