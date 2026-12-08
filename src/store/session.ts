import { create } from 'zustand';
import type { Account } from '@/lib/account';
import { roleSchema, type Role, type User } from '@/types/domain';

// Who is using the app. On a server with accounts this comes from the signed-in account (setAccount).
// With no accounts (local development, mock-only), the top bar lets you pick a user to try each role.

const KEY = 'slotly-user';
const DEFAULT = { userId: 'u_ava', role: 'owner' as Role };

function load(): { userId: string; role: Role } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw) as { userId?: unknown; role?: unknown };
    const role = roleSchema.safeParse(parsed.role);
    if (typeof parsed.userId === 'string' && role.success) return { userId: parsed.userId, role: role.data };
  } catch {
    /* storage can be blocked or hold junk; fall back to the default user */
  }
  return DEFAULT;
}

interface SessionState {
  userId: string;
  role: Role;
  /** Set when signed in to a server with accounts. */
  account: Account | null;
  setAccount: (account: Account) => void;
  setUser: (user: Pick<User, 'id' | 'role'>) => void;
}

export const useSession = create<SessionState>((set) => ({
  ...load(),
  account: null,
  setAccount: (account) => set({ account, userId: account.id, role: account.role }),
  setUser: (user) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ userId: user.id, role: user.role }));
    } catch {
      /* ignore: the choice still applies for this session */
    }
    set({ userId: user.id, role: user.role });
  },
}));
