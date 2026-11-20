import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  FileText,
  Image,
  Inbox,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useChannels, useInbox, usePosts } from '@/api/client';
import { unreadCount } from '@/lib/inbox';
import { Button } from '@/components/ui/Button';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { cn } from '@/lib/cn';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { useUI } from '@/store/ui';

interface NavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/calendar', label: 'Calendar', Icon: CalendarDays },
  { to: '/queue', label: 'Queue', Icon: ListOrdered },
  { to: '/drafts', label: 'Drafts', Icon: FileText },
  { to: '/approvals', label: 'Approvals', Icon: CheckCircle2 },
  { to: '/media', label: 'Media library', Icon: Image },
  { to: '/analytics', label: 'Analytics', Icon: BarChart3 },
  { to: '/inbox', label: 'Inbox', Icon: Inbox },
  { to: '/settings/channels', label: 'Settings', Icon: Settings },
];

export function Sidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const toggle = useUI((s) => s.toggleSidebar);
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');
  const { data: channels = [] } = useChannels();
  const { data: posts = [] } = usePosts();
  const approvals = posts.filter((p) => p.status === 'needs_approval').length;
  const { data: inbox = [] } = useInbox();
  const unread = unreadCount(inbox);

  return (
    <aside
      aria-label="Primary"
      className={cn(
        'hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200 ease-out md:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
    >
      <div className={cn('flex h-14 items-center gap-2 px-4', collapsed && 'justify-center px-0')}>
        <span className="flex size-8 items-center justify-center rounded-ctl bg-accent text-sm font-bold text-accent-ink">
          S
        </span>
        {!collapsed && <span className="text-base font-semibold tracking-tight">Slotly</span>}
      </div>

      {canCreate && <div className="px-3 pb-2">
        <Button
          variant="primary"
          size={collapsed ? 'icon' : 'md'}
          className={cn('w-full', collapsed && 'justify-center')}
          onClick={() => openComposer()}
          aria-label="Create post"
          title="Create post (C)"
        >
          <Plus className="size-4" aria-hidden="true" />
          {!collapsed && 'Create post'}
        </Button>
      </div>}

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {NAV_ITEMS.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'flex h-9 items-center gap-3 rounded-ctl px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink',
                isActive && 'bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent',
                collapsed && 'justify-center px-0',
              )
            }
          >
            <Icon className="size-[18px] shrink-0" aria-hidden="true" />
            {!collapsed && <span className="flex-1 truncate">{label}</span>}
            {to === '/inbox' && unread > 0 && (
              <span
                className={cn(
                  'rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-ink',
                  collapsed && 'absolute translate-x-3 -translate-y-3',
                )}
                aria-label={`${unread} unread`}
              >
                {unread}
              </span>
            )}
            {to === '/approvals' && approvals > 0 && (
              <span
                className={cn(
                  'rounded-full bg-st-approval px-1.5 text-[11px] font-semibold text-canvas',
                  collapsed && 'absolute translate-x-3 -translate-y-3',
                )}
                aria-label={`${approvals} awaiting approval`}
              >
                {approvals}
              </span>
            )}
          </NavLink>
        ))}

        <div className="pt-4">
          {!collapsed && (
            <h2 className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">
              Channels
            </h2>
          )}
          <ul className="space-y-0.5">
            {channels.map((channel) => (
              <li
                key={channel.id}
                title={collapsed ? `${channel.name} (${channel.handle})` : undefined}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-ctl px-2.5',
                  collapsed && 'justify-center px-0',
                )}
              >
                <PlatformGlyph platform={channel.platform} size="sm" />
                {!collapsed && (
                  <span className="min-w-0 flex-1 truncate text-sm">{channel.handle}</span>
                )}
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    channel.health === 'connected' ? 'bg-st-published' : 'bg-st-approval',
                  )}
                />
                <span className="sr-only">
                  {channel.health === 'connected' ? 'Connected' : 'Needs reconnect'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      <div className="border-t border-line p-3">
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'sm'}
          className={cn('w-full', collapsed ? 'justify-center' : 'justify-start text-muted')}
          onClick={toggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" aria-hidden="true" />
          ) : (
            <>
              <PanelLeftClose className="size-4" aria-hidden="true" />
              Collapse
            </>
          )}
        </Button>
      </div>
    </aside>
  );
}
