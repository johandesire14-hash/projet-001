// Registre du personnel Mansa Hub — STRICTEMENT séparé des comptes clients Afhub.
//
// Règle d'architecture (exigence owner) :
// - Un compte client Afhub n'est JAMAIS un membre du personnel, et un membre du
//   personnel n'a jamais besoin d'exister comme client Afhub.
// - Le personnel est enregistré ici, côté serveur uniquement, avec son propre
//   identifiant d'opérateur, son rôle, ses permissions et son statut.
// - Les listes ne se mélangent jamais : les clients vivent dans Supabase Auth /
//   la table profiles ; le personnel vit uniquement dans ce registre.
// - Aucune de ces données n'est exposée au navigateur : pas de variable VITE_*,
//   pas d'endpoint public. Seules les routes serveur signées y accèdent.

export type StaffRole = "admin" | "moderator" | "agent";

export type StaffStatus = "active" | "suspended" | "revoked";

export type StaffPermission =
  | "staff.read"
  | "staff.manage"
  | "users.read"
  | "users.manage"
  | "payments.read"
  | "content.moderate";

export interface StaffMember {
  /** Identifiant d'opérateur interne (jamais un id de compte client). */
  operatorId: string;
  /** Adresse e-mail professionnelle du membre du personnel. */
  email: string;
  /** Nom d'affichage du membre du personnel. */
  displayName: string;
  role: StaffRole;
  permissions: StaffPermission[];
  status: StaffStatus;
  /** Identifiant du compte Supabase Auth lié, créé uniquement pour le personnel. */
  authUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export const STAFF_ROLES: StaffRole[] = ["admin", "moderator", "agent"];

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  "staff.read",
  "staff.manage",
  "users.read",
  "users.manage",
  "payments.read",
  "content.moderate",
];

export function permissionsForRole(role: StaffRole): StaffPermission[] {
  switch (role) {
    case "admin":
      return [...ALL_STAFF_PERMISSIONS];
    case "moderator":
      return ["users.read", "content.moderate"];
    case "agent":
      return ["users.read"];
  }
}

export function isStaffRole(value: unknown): value is StaffRole {
  return value === "admin" || value === "moderator" || value === "agent";
}

export function isStaffStatus(value: unknown): value is StaffStatus {
  return value === "active" || value === "suspended" || value === "revoked";
}

export function isStaffPermission(value: unknown): value is StaffPermission {
  return (ALL_STAFF_PERMISSIONS as string[]).includes(value as string);
}

const STAFF_REGISTRY_ENV = "MANSA_STAFF_REGISTRY";

function nowIso(): string {
  return new Date().toISOString();
}

export function readStaffRegistry(): StaffMember[] {
  const raw = process.env[STAFF_REGISTRY_ENV];
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Configuration ${STAFF_REGISTRY_ENV} invalide`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Configuration ${STAFF_REGISTRY_ENV} invalide`);
  }
  return parsed as StaffMember[];
}

export function getStaffMember(operatorId: string): StaffMember | null {
  return readStaffRegistry().find((member) => member.operatorId === operatorId) ?? null;
}

export function getStaffMemberByEmail(email: string): StaffMember | null {
  const normalized = email.trim().toLowerCase();
  return readStaffRegistry().find((member) => member.email.toLowerCase() === normalized) ?? null;
}

export function hasStaffPermission(member: StaffMember, permission: StaffPermission): boolean {
  return member.status === "active" && member.permissions.includes(permission);
}

export interface NewStaffInput {
  email: string;
  displayName: string;
  role: StaffRole;
  permissions?: StaffPermission[];
  authUserId?: string;
}

export function createStaffMember(input: NewStaffInput): StaffMember {
  const registry = readStaffRegistry();
  const email = input.email.trim().toLowerCase();
  if (registry.some((member) => member.email.toLowerCase() === email)) {
    throw new Error("Un membre du personnel existe déjà avec cette adresse e-mail.");
  }
  const timestamp = nowIso();
  const member: StaffMember = {
    operatorId: `staff-${crypto.randomUUID()}`,
    email,
    displayName: input.displayName.trim(),
    role: input.role,
    permissions: input.permissions ?? permissionsForRole(input.role),
    status: "active",
    ...(input.authUserId ? { authUserId: input.authUserId } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  registry.push(member);
  process.env[STAFF_REGISTRY_ENV] = JSON.stringify(registry);
  return member;
}

export function setStaffRole(operatorId: string, role: StaffRole): StaffMember {
  const registry = readStaffRegistry();
  const member = registry.find((entry) => entry.operatorId === operatorId);
  if (!member) throw new Error("Membre du personnel introuvable.");
  member.role = role;
  member.permissions = permissionsForRole(role);
  member.updatedAt = nowIso();
  process.env[STAFF_REGISTRY_ENV] = JSON.stringify(registry);
  return member;
}

export function setStaffStatus(operatorId: string, status: StaffStatus): StaffMember {
  const registry = readStaffRegistry();
  const member = registry.find((entry) => entry.operatorId === operatorId);
  if (!member) throw new Error("Membre du personnel introuvable.");
  member.status = status;
  member.updatedAt = nowIso();
  process.env[STAFF_REGISTRY_ENV] = JSON.stringify(registry);
  return member;
}

export function revokeStaffMember(operatorId: string): StaffMember {
  return setStaffStatus(operatorId, "revoked");
}

/**
 * Vue publique minimale d'un membre du personnel pour les réponses d'API.
 * N'expose jamais de secret ni d'identifiant de session.
 */
export function toPublicStaffView(member: StaffMember) {
  return {
    operatorId: member.operatorId,
    email: member.email,
    displayName: member.displayName,
    role: member.role,
    permissions: member.permissions,
    status: member.status,
    createdAt: member.createdAt,
    updatedAt: member.updatedAt,
  };
}
