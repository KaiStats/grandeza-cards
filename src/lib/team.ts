// Shared by the team page and its Server Actions. The database enforces every rule here;
// the app mirrors them only to hide controls a member can't use.
export const ROLES = ['owner', 'admin', 'designer', 'sales', 'employee', 'analyst', 'billing'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_HINTS: Record<Role, string> = {
  owner: 'Everything, including other owners',
  admin: 'Team, cards and profiles; not owners',
  designer: 'Edits profiles',
  sales: 'Sees profiles and cards',
  employee: 'Sees profiles and cards',
  analyst: 'Read-only',
  billing: 'Read-only',
};

export const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Can `me` manage a teammate (or invitation) holding `theirs`? Owners manage all; admins all but owners. */
export const canManage = (me: Role, theirs: Role) => me === 'owner' || (me === 'admin' && theirs !== 'owner');

/** Roles `me` may hand out. */
export const assignable = (me: Role): Role[] => (me === 'owner' ? [...ROLES] : me === 'admin' ? ROLES.filter((r) => r !== 'owner') : []);
