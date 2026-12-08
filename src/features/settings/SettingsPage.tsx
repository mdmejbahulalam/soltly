import { Navigate, NavLink, useParams } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { BillingTab } from './BillingTab';
import { BrandTab } from './BrandTab';
import { ClaudeTab } from './ClaudeTab';
import { ChannelsTab } from './ChannelsTab';
import { NotificationsTab } from './NotificationsTab';
import { ProfileTab } from './ProfileTab';

const TABS = [
  { id: 'channels', label: 'Channels', Component: ChannelsTab },
  { id: 'profile', label: 'Profile', Component: ProfileTab },
  { id: 'notifications', label: 'Notifications', Component: NotificationsTab },
  { id: 'brand', label: 'Brand kit', Component: BrandTab },
  { id: 'billing', label: 'Billing', Component: BillingTab },
  { id: 'claude', label: 'Claude (MCP)', Component: ClaudeTab },
] as const;

export default function SettingsPage() {
  const { tab } = useParams();
  const active = TABS.find((t) => t.id === tab);
  if (!active) return <Navigate to="/settings/channels" replace />;
  const { Component } = active;

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <nav aria-label="Settings sections" className="mt-3 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
          {TABS.map((t) => (
            <NavLink
              key={t.id}
              to={`/settings/${t.id}`}
              className={({ isActive }) =>
                cn(
                  '-mb-px shrink-0 border-b-2 px-3 py-2.5 pointer-coarse:py-3.5 text-sm font-medium whitespace-nowrap',
                  isActive ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink',
                )
              }
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-6">
          <Component />
        </div>
      </div>
    </div>
  );
}
