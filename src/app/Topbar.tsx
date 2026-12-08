import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { Bell, Keyboard, Moon, Plus, Search, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useUI } from '@/store/ui';
import { UserMenu } from './UserMenu';

export function Topbar() {
  const theme = useUI((s) => s.theme);
  const setTheme = useUI((s) => s.setTheme);
  const openComposer = useUI((s) => s.openComposer);
  const canCreate = can(useSession((s) => s.role), 'create');
  const setShortcutsOpen = useUI((s) => s.setShortcutsOpen);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <Link to="/calendar" aria-label="Slotly home" className="text-base font-semibold tracking-tight md:hidden">
        Slotly
      </Link>

      <label className="relative hidden max-w-md flex-1 md:block">
        <span className="sr-only">Search posts</span>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          placeholder="Search posts, channels, media"
          className="h-9 w-full rounded-ctl border border-line bg-canvas pr-3 pl-9 text-sm placeholder:text-muted"
        />
      </label>

      <div className="ml-auto flex items-center gap-1">
        <span
          className="mr-2 hidden rounded-full border border-line px-2.5 py-1 text-xs text-muted lg:inline"
          title="Times are shown in this timezone"
        >
          {timezone}
        </span>
        {canCreate && <Button
          variant="primary"
          size="sm"
          className="md:hidden"
          onClick={() => openComposer()}
          aria-label="Create post"
        >
          <Plus className="size-4" aria-hidden="true" />
          Create
        </Button>}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? (
            <Sun className="size-[18px]" aria-hidden="true" />
          ) : (
            <Moon className="size-[18px]" aria-hidden="true" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex"
          onClick={() => setShortcutsOpen(true)}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          <Keyboard className="size-[18px]" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Notifications">
          <Bell className="size-[18px]" aria-hidden="true" />
        </Button>
        <UserMenu />
      </div>
    </header>
  );
}
