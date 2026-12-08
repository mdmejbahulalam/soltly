import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, LogOut, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUsers } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { signOut } from '@/lib/account';
import { ROLE_LABEL } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

const ITEM = 'flex cursor-pointer items-center gap-2.5 rounded-ctl px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2';

/**
 * The account menu. Signed in to a server with accounts: your details, Profile, Sign out.
 * Otherwise (local development, no accounts) it keeps the "view as" picker for trying each role.
 */
export function UserMenu() {
  const { data: users = [] } = useUsers();
  const userId = useSession((s) => s.userId);
  const role = useSession((s) => s.role);
  const account = useSession((s) => s.account);
  const setUser = useSession((s) => s.setUser);
  const navigate = useNavigate();
  const name = account?.name ?? users.find((u) => u.id === userId)?.name ?? 'Ava Morgan';

  async function leave() {
    try {
      await signOut();
    } catch {
      toast({ title: "Couldn't sign out", description: 'Check your connection and try again.' });
      return;
    }
    window.location.assign('/login');
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="ml-1 rounded-full"
        aria-label={account ? `Account: ${name}, ${ROLE_LABEL[role]}` : `Account: ${name}, ${ROLE_LABEL[role]}. Switch user`}
        title={`${name} · ${ROLE_LABEL[role]}`}
      >
        <Avatar name={name} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-30 w-64 rounded-card border border-line bg-surface p-1 shadow-float">
          {account ? (
            <>
              <div className="px-2.5 py-2">
                <p className="truncate text-sm font-medium">{account.name}</p>
                <p className="truncate text-xs text-muted">{account.email}</p>
                <p className="mt-0.5 text-xs text-muted">{ROLE_LABEL[role]}</p>
              </div>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              <DropdownMenu.Item className={ITEM} onSelect={() => navigate('/settings/profile')}>
                <UserRound className="size-4 text-muted" aria-hidden="true" />
                Profile and password
              </DropdownMenu.Item>
              <DropdownMenu.Item className={ITEM} onSelect={() => void leave()}>
                <LogOut className="size-4 text-muted" aria-hidden="true" />
                Sign out
              </DropdownMenu.Item>
            </>
          ) : (
            <>
              <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-muted">Viewing as (try each role)</DropdownMenu.Label>
              <DropdownMenu.RadioGroup
                value={userId}
                onValueChange={(id) => {
                  const next = users.find((u) => u.id === id);
                  if (!next) return;
                  setUser(next);
                  toast({ title: `Now viewing as ${next.name}`, description: `${ROLE_LABEL[next.role]} access.` });
                }}
              >
                {users.map((u) => (
                  <DropdownMenu.RadioItem key={u.id} value={u.id} className={ITEM}>
                    <Avatar name={u.name} className="size-7 text-[11px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{u.name}</span>
                      <span className="block text-xs text-muted">{ROLE_LABEL[u.role]}</span>
                    </span>
                    <DropdownMenu.ItemIndicator>
                      <Check className="size-4 text-accent" aria-hidden="true" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
