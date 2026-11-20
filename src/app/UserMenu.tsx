import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { useUsers } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { ROLE_LABEL } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

/**
 * Stand-in for sign-in: pick who you are to try each role. Approvals, the
 * composer and the mock API all follow this choice.
 */
export function UserMenu() {
  const { data: users = [] } = useUsers();
  const userId = useSession((s) => s.userId);
  const role = useSession((s) => s.role);
  const setUser = useSession((s) => s.setUser);
  const current = users.find((u) => u.id === userId);
  const name = current?.name ?? 'Ava Morgan';

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="ml-1 rounded-full"
        aria-label={`Account: ${name}, ${ROLE_LABEL[role]}. Switch user`}
        title={`${name} · ${ROLE_LABEL[role]}`}
      >
        <Avatar name={name} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-30 w-64 rounded-card border border-line bg-surface p-1 shadow-float"
        >
          <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-muted">
            Viewing as (try each role)
          </DropdownMenu.Label>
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
              <DropdownMenu.RadioItem
                key={u.id}
                value={u.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-ctl px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
              >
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
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
