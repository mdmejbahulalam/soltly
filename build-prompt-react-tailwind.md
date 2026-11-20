# Social Media Scheduler: React + Tailwind Build Prompt

Companion to [design-prompt.md](design-prompt.md). Paste the prompt below into Claude Code, v0, Lovable or Bolt. It assumes the visual direction in the design prompt; this one adds stack, structure, data model and build order.

---

## THE PROMPT

Build a front-end for **[AppName]**, a social media scheduler web app, using **React 18 + TypeScript + Vite + Tailwind CSS v4**. Ship it as a working prototype with mock data and a mock API layer (no real backend or OAuth yet), structured so a real API can be swapped in later.

### Stack
- **React 18, TypeScript (strict), Vite**
- **Tailwind CSS** with design tokens as CSS variables (light and dark via a `data-theme` attribute and `prefers-color-scheme`)
- **React Router** for routing
- **TanStack Query** for data fetching/caching against the mock API; **Zustand** for small UI state (sidebar, composer open, filters)
- **dnd-kit** for drag-and-drop (calendar reschedule, queue reorder, unscheduled ideas)
- **date-fns** + **date-fns-tz** for dates and timezones
- **TipTap** (or Lexical) for the composer editor
- **Radix UI primitives** (Dialog, Popover, Dropdown, Tabs, Tooltip, Toast) styled with Tailwind; **lucide-react** icons
- **Recharts** for analytics charts
- **cmdk** for the command palette
- **Zod** for schemas; **MSW** (Mock Service Worker) for the mock API
- **Vitest + Testing Library** for unit tests, **Playwright** for one smoke test of the create-and-reschedule flow

### Design tokens (`src/styles/tokens.css`)
Define as CSS variables and map in Tailwind theme:
- Colours: `--bg` #FAF9F7, `--surface` #FFFFFF, `--text` #16161A, `--muted` #6B6B76, `--border` #E7E5E0, `--accent` (pick one: green #22A06B or violet #6D5BD0), plus status colours: draft grey, scheduled blue, needs-approval amber, published green, failed red. Provide a designed dark palette, not an inversion.
- Radius: 8 / 12 / 999. Shadows: only for floating layers. Spacing on a 4px grid.
- Font: Inter (or Geist) with tabular numerals on times and metrics.
- Motion: 150–200ms ease-out; respect `prefers-reduced-motion`.

### Routes
```
/                      -> redirect to /calendar
/calendar              -> Month / Week (default) / Day / List via ?view=
/queue
/drafts
/approvals
/media
/analytics
/inbox
/settings/:tab         -> channels | team | notifications | brand | billing
/onboarding            -> connect-a-channel flow
```
Composer is not a route; it opens as a Dialog/side panel from anywhere (`C` key, "Create post" button, or clicking an empty calendar slot with the date prefilled).

### Folder structure
```
src/
  app/              router, providers, layout shell (Sidebar, Topbar, MobileTabBar)
  features/
    calendar/       CalendarGrid, MonthView, WeekView, DayView, PostChip, UnscheduledRail
    composer/       Composer, ChannelPicker, Editor, MediaUploader, PlatformPreview/*, SchedulePopover
    queue/          QueueTimeline, SlotRow
    approvals/      ApprovalBoard, ApprovalCard, CommentThread
    media/          MediaGrid, MediaTile, UploadDropzone
    analytics/      StatTile, TrendChart, TopPostsTable, BestTimeHeatmap, PlatformBars
    inbox/          ConversationList, ReplyBox
    settings/       ChannelsTab, TeamTab, NotificationsTab, BrandTab, BillingTab
    onboarding/     ConnectChannelStep
  components/ui/    Button, IconButton, Input, Select, Badge, Avatar, Card, Dialog, Popover,
                    Tabs, Tooltip, Toast, Skeleton, EmptyState, CommandPalette, SplitButton
  lib/              dates.ts, platforms.ts (limits, aspect ratios, glyphs), validation.ts, cn.ts
  mocks/            handlers.ts, seed.ts
  store/            ui.ts, filters.ts
  types/            domain.ts
```

### Data model (`src/types/domain.ts`, validated with Zod)
```ts
type Platform = 'instagram' | 'facebook' | 'linkedin' | 'x' | 'tiktok'
              | 'threads' | 'pinterest' | 'youtube' | 'bluesky';

type PostStatus = 'draft' | 'needs_approval' | 'approved' | 'scheduled'
                | 'publishing' | 'published' | 'failed';

interface Channel { id; platform; name; handle; avatarUrl; health: 'connected'|'needs_reconnect'; timezone }

interface MediaAsset { id; url; type: 'image'|'video'; width; height; altText?; tags: string[]; usageCount }

interface PostVariant {            // per-platform override
  channelId: string; caption?: string; mediaIds?: string[]; firstComment?: string
}

interface Post {
  id; caption: string; mediaIds: string[]; channelIds: string[];
  variants: PostVariant[];
  status: PostStatus; scheduledAt?: string /* ISO UTC */; queueSlotId?: string;
  authorId; approverId?; failureReason?; createdAt; updatedAt
}

interface QueueSlot { id; channelId; weekday: 0|1|2|3|4|5|6; time: 'HH:mm'; paused: boolean }
interface Comment { id; postId; authorId; body; createdAt }
interface Metric { postId; channelId; reach; impressions; likes; comments; shares; clicks; date }
interface User { id; name; avatarUrl; role: 'owner'|'admin'|'editor'|'approver'|'viewer' }
```
Store all times in UTC ISO; render in the user's selected timezone and show a secondary audience-timezone hint when it differs.

### Mock API (MSW)
`GET/POST/PATCH/DELETE /api/posts`, `GET /api/channels`, `GET/POST /api/media`, `GET /api/queue-slots`, `PATCH /api/posts/:id/schedule`, `POST /api/posts/:id/approve`, `POST /api/posts/:id/request-changes`, `GET /api/analytics/summary`, `GET /api/analytics/heatmap`, `GET /api/inbox`. Seed ~60 posts across 5 channels in the current month with a mix of statuses, including two failed posts with realistic reasons ("Instagram: image aspect ratio unsupported"). Add 300ms latency and a 5% random failure toggle in dev to exercise error states.

### Key components: behaviour spec
- **PostChip** (4 states: draft / scheduled / needs approval / published, plus failed): platform glyph, time, one-line caption, 24px thumbnail. Failed shows a red icon and a Retry action in its popover. Fully keyboard focusable.
- **CalendarGrid**: CSS grid, 7 columns; week view has 30-minute rows with a sticky time column and a "now" line. Droppable slots; dragging a chip shows a lifted ghost and a highlighted target; drop triggers an optimistic PATCH with an **Undo** toast. Provide a keyboard alternative: chip menu → "Move to…" opens the schedule popover. Overflow cell shows "+N more" in a popover. A "Best times" toggle shades suggested slots from the heatmap endpoint.
- **Composer**: two panes on desktop (editor left, live preview right), stacked tabs on mobile (full-screen sheet). Channel avatar toggles; shared caption with per-platform override tabs; character counter per platform from `platforms.ts`; TipTap editor with hashtag/emoji helpers; drag-and-drop media upload with alt-text field; validation panel with one-click fixes (aspect ratio, length, missing alt text). Footer SplitButton: **Schedule** (primary) with menu items "Add to queue" and "Post now"; secondary "Save draft" and "Request approval". Autosave draft to localStorage (wrapped in try/catch).
- **PlatformPreview**: separate presentational components for Instagram, LinkedIn, X and TikTok that render the current caption/media with truncation rules matching each platform.
- **Queue**: per-channel list of recurring slots; posts auto-fill the next open slot; reorder via dnd-kit; "Pause queue" switch.
- **ApprovalBoard**: columns Draft → In review → Approved → Scheduled; card shows preview, owner, waiting time; detail drawer has comments and Approve / Request changes (role-gated: only approvers/admins).
- **Analytics**: four StatTiles with sparkline and delta vs previous period; area chart with channel toggles; top-posts table; day×hour heatmap built as a CSS grid (not a chart lib); platform comparison bars; date-range picker; CSV export.
- **CommandPalette** (`⌘K`): navigate, create post, jump to date, switch workspace, toggle theme.

### Shortcuts
`C` create · `T` today · `←/→` prev/next period · `W/M/D` switch view · `/` search · `⌘K` palette · `Esc` close layers. Show a "?" shortcuts dialog. Ignore shortcuts when focus is in an input or the editor.

### Responsive and accessibility
- Breakpoints: mobile < 768 (bottom tab bar, sheet composer, calendar defaults to day/list), tablet 768–1199 (icon-only sidebar), desktop ≥ 1200.
- WCAG AA contrast in both themes, visible focus rings, 44px touch targets, `aria-live` region for toasts and drag-and-drop announcements, status never conveyed by colour alone.
- Loading states use skeletons; every list has an empty state and an error state with retry.

### Build order (commit after each step)
1. Scaffold Vite + TS + Tailwind, tokens, theme toggle, `components/ui` primitives.
2. App shell: sidebar (collapsible), topbar, mobile tab bar, routing, command palette.
3. Types, Zod schemas, MSW handlers and seed data.
4. Calendar: week view first, then month/day/list; PostChip; filters.
5. Composer with live preview, validation, schedule popover; open from calendar slot.
6. Drag-to-reschedule with optimistic update and undo.
7. Queue and Drafts.
8. Approvals with role gating.
9. Media library.
10. Analytics.
11. Settings, onboarding, empty/error states.
12. Dark mode polish, accessibility pass, responsive pass, tests (unit for `validation.ts` and `dates.ts`, one Playwright smoke test).

### Definition of done
- `npm run dev` shows a seeded calendar; I can create a post, schedule it, drag it to a new slot, undo, and see it in Queue/Approvals as appropriate.
- Light and dark themes both polished; works at 390px and 1440px.
- No TypeScript errors (`tsc --noEmit`), lint clean, tests pass.
- README documents how to swap MSW for a real API (single `api/client.ts` boundary).

### Do not
Add a real backend, real OAuth, or paid services. Use `any`. Hard-code colours outside tokens. Use heavy animation libraries. Build features beyond the routes above.

---

## Notes
- Fill in `[AppName]` and the accent colour before running.
- If you want less scope for a first pass, stop after build step 6 (calendar + composer + drag-to-reschedule): that's the core loop.
- I chose Zustand + TanStack Query over Redux because the UI state is small and most state is server-shaped. Swap if your team prefers otherwise.
