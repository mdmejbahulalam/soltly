import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { BarChart3, CalendarDays, CheckCircle2, FileText, Image, Inbox, ListOrdered, MoreHorizontal, Plus, Settings } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useInbox, usePosts } from '@/api/client';
import { cn } from '@/lib/cn';
import { unreadCount } from '@/lib/inbox';
import { useUI } from '@/store/ui';

const TABS = [
  { to: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { to: '/queue', label: 'Queue', Icon: ListOrdered },
  null, // centre Create button
  { to: '/analytics', label: 'Analytics', Icon: BarChart3 },
  'more',
] as const;

/** Everything the four tabs don't reach, so no page is desktop-only. */
const MORE = [
  { to: '/inbox', label: 'Inbox', Icon: Inbox },
  { to: '/drafts', label: 'Drafts', Icon: FileText },
  { to: '/approvals', label: 'Approvals', Icon: CheckCircle2 },
  { to: '/media', label: 'Media library', Icon: Image },
  { to: '/settings/channels', label: 'Settings', Icon: Settings },
] as const;

export function MobileTabBar() {
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data: inbox = [] } = useInbox();
  const { data: posts = [] } = usePosts();
  const unread = unreadCount(inbox);
  const approvals = posts.filter((p) => p.status === 'needs_approval').length;
  const moreActive = MORE.some((m) => pathname.startsWith(m.to.split('/').slice(0, 2).join('/')));

  return (
    <nav
      aria-label="Primary"
      className="grid h-16 shrink-0 grid-cols-5 items-center border-t border-line bg-surface md:hidden"
    >
      {TABS.map((tab) =>
        tab === null ? (
          !canCreate ? <span key="create" /> : <button
            key="create"
            type="button"
            onClick={() => openComposer()}
            aria-label="Create post"
            className="mx-auto flex size-12 items-center justify-center rounded-full bg-accent text-accent-ink shadow-float"
          >
            <Plus className="size-6" aria-hidden="true" />
          </button>
        ) : tab === 'more' ? (
          <DropdownMenu.Root key="more">
            <DropdownMenu.Trigger
              className={cn(
                'relative flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted',
                moreActive && 'text-accent',
              )}
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
              More
              {unread + approvals > 0 && <span className="absolute top-1 right-4 size-2 rounded-full bg-accent" aria-label="Has items waiting" />}
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                side="top"
                align="end"
                sideOffset={8}
                className="z-30 w-56 rounded-card border border-line bg-surface p-1 shadow-float"
              >
                {MORE.map(({ to, label, Icon }) => (
                  <DropdownMenu.Item
                    key={to}
                    onSelect={() => navigate(to)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-ctl px-2.5 py-2.5 text-sm outline-none data-[highlighted]:bg-surface-2"
                  >
                    <Icon className="size-4 text-muted" aria-hidden="true" />
                    <span className="flex-1">{label}</span>
                    {to === '/inbox' && unread > 0 && (
                      <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-ink">{unread}</span>
                    )}
                    {to === '/approvals' && approvals > 0 && (
                      <span className="rounded-full bg-st-approval px-1.5 text-[11px] font-semibold text-canvas">{approvals}</span>
                    )}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted',
                isActive && 'text-accent',
              )
            }
          >
            <tab.Icon className="size-5" aria-hidden="true" />
            {tab.label}
          </NavLink>
        ),
      )}
    </nav>
  );
}
