import { create } from 'zustand';
import { roleSchema, type Role, type User } from '@/types/domain';

// There is no sign-in yet. This store stands in for "who is using the app" so
// role-gated screens can be tried by switching user from the top bar.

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
  setUser: (user: Pick<User, 'id' | 'role'>) => void;
}

export const useSession = create<SessionState>((set) => ({
  ...load(),
  setUser: (user) => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ userId: user.id, role: user.role }));
    } catch {
      /* ignore: the choice still applies for this session */
    }
    set({ userId: user.id, role: user.role });
  },
}));
