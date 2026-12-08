import { can } from './permissions';
import type { Role } from '@/types/domain';

export type Decision = { allowed: true } | { allowed: false; reason: string };

/** Roles that can be handed out. There is one owner and that doesn't change. */
export const ASSIGNABLE_ROLES: readonly Role[] = ['admin', 'editor', 'approver', 'viewer'];

/**
 * Who may change whose role. Admins run the team day to day, but only the owner
 * decides who else is an admin, and nobody can edit themselves or the owner.
 */
export function roleChangeDecision(
  actor: { id: string; role: Role },
  target: { id: string; role: Role },
  next: Role,
): Decision {
  if (!can(actor.role, 'manage')) return { allowed: false, reason: 'Only admins and the owner can change roles.' };
  if (actor.id === target.id) return { allowed: false, reason: "You can't change your own role." };
  if (target.role === 'owner') return { allowed: false, reason: "The owner's role can't be changed." };
  if (!ASSIGNABLE_ROLES.includes(next)) return { allowed: false, reason: 'There can only be one owner.' };
  if ((target.role === 'admin' || next === 'admin') && actor.role !== 'owner') {
    return { allowed: false, reason: 'Only the owner can make or change admins.' };
  }
  return { allowed: true };
}

/** Who may remove whom. Same rules as roles: nobody removes themselves or the owner, and only the owner removes admins. */
export function removeDecision(actor: { id: string; role: Role }, target: { id: string; role: Role }): Decision {
  if (!can(actor.role, 'manage')) return { allowed: false, reason: 'Only admins and the owner can remove people.' };
  if (actor.id === target.id) return { allowed: false, reason: "You can't remove yourself." };
  if (target.role === 'owner') return { allowed: false, reason: "The owner can't be removed." };
  if (target.role === 'admin' && actor.role !== 'owner') return { allowed: false, reason: 'Only the owner can remove admins.' };
  return { allowed: true };
}

/** Loose on purpose: a real check is the invite email arriving. */
export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
