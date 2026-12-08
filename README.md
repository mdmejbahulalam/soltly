# Slotly: Social Media Scheduler (prototype)

React + TypeScript + Vite + Tailwind CSS v4 front end with a mock API (MSW). "Slotly" and the green accent are working placeholders; rename in `index.html`, `src/app/Sidebar.tsx`, `src/app/Topbar.tsx` and `src/styles/index.css`.

Design and build specs: [design-prompt.md](design-prompt.md), [build-prompt-react-tailwind.md](build-prompt-react-tailwind.md).

## Publishing online

See [DEPLOY.md](DEPLOY.md): a Dockerfile, per-person accounts (sign in, register, forgot password) and the settings a public server needs.

## Run

```powershell
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm test           # unit and page tests (Vitest)
npm run e2e        # browser smoke tests (Playwright)
npm run build
```

`npm run e2e` starts its own dev server on port 5199 and drives your installed Google Chrome, so no browser download is needed. On a machine without Chrome, run `npx playwright install chromium` once and set `PW_CHANNEL=chromium`. It runs on a desktop and a 375px phone profile: calendar views and navigation, scheduling a post, "Move to…" with Undo, every main page loading, and no sideways scroll on phones.

## What exists (build steps 1–12)

- Design tokens (light + dark), UI primitives, app shell (collapsible sidebar, top bar, mobile tab bar).
- Routes for every screen; **Calendar**, **Queue**, **Drafts**, **Approvals**, **Media**, **Analytics**, **Inbox**, **Settings** and **Onboarding** are built.
- Calendar with **Month, Week, Day and List** views (`?view=month|week|day|list`, remembered in the URL along with `?date=`). Status chips, channel filters, today/prev/next (a month, week or day at a time, depending on the view), a chip popover (failed posts show the reason and a Retry button), and click-an-empty-slot to open the composer. Phones open on the Day view; Month cells collapse extra posts into a "+N more" popover (and on phones show status dots that open that day). Drag a chip to another hour (Week/Day) or another day (Month, time of day is kept); every view also has the keyboard-friendly "Move to…" form.
- **Composer** (`src/features/composer`): opens from the sidebar, `C`, or an empty calendar slot (which pre-fills the time).
  - Channel toggles, a shared caption with per-channel overrides, per-platform character counters, emoji and hashtag helpers.
  - Drag-and-drop media with alt text, **Choose from library** to attach saved media, and live Instagram / LinkedIn / X / TikTok previews.
  - Validation with one-click fixes (trim to limit, use caption as alt text, next hour), plus an Instagram aspect-ratio warning.
  - A schedule popover and a split button: **Schedule**, **Add to queue**, **Post now**, plus **Save draft** and **Request approval**. `Ctrl/Cmd+Enter` schedules.
  - The text autosaves to localStorage and is restored on the next open.
  - Phones get a full-screen sheet with a Write/Preview toggle; desktop gets two panes.
- **Drag to reschedule** (dnd-kit): drag a chip to another slot and the calendar updates at once.
  - Day and hour change; the minutes stay as they were. The slot under the pointer is highlighted, and past hours can't be dropped on.
  - A toast offers **Undo**. If the server refuses, only that post is put back and a toast says so.
  - Mouse needs a small drag, so clicking still opens the popover. Touch needs a short press, so swiping still scrolls.
  - Keyboard alternative: open a post and choose **Move to…** to pick a date and time.
  - Published posts can't be moved. A failed or draft post that is moved goes back to Scheduled.
- **Queue** (`src/features/queue`): pick a channel and see its next three weeks of recurring slots, filled or open.
  - Drag a post by its handle to another slot (or press Space on the handle, then the arrow keys). Slot times stay put; the posts move between them, empty slots included. A toast offers **Undo**, and a server error puts everything back.
  - **Fill slot** offers a draft for that channel or opens the composer on that slot. The arrow button sends a queued post back to Drafts.
  - **Pause queue** per channel, with a banner and a Resume button. Paused posts keep their slots.
  - A **Posting schedule** panel adds and removes weekly slots (duplicates are refused).
- **Drafts** (`src/features/drafts`): search, channel filter, and per draft **Edit**, **Schedule…** (date and time), **Add to queue** (next open slot) and **Delete**, each with an Undo toast.
- **Edit mode**: the composer also opens on an existing post (Edit on a chip, a queue card or a draft). Saving updates it in place; a queued post keeps its slot if its time doesn't change.
- **Approvals** (`src/features/approvals`): a board with Draft → In review → Approved → Scheduled. Phones show one column at a time.
  - Cards show channels, caption, author, how long a review has waited (flagged **Overdue** after 48 hours), the comment count, and for approved or scheduled posts who approved it and when it publishes. The longest-waiting review is first.
  - Click a card for a drawer (also deep-linkable as `/approvals?post=<id>`) with the post, **Approve**, **Request changes** (a note is required and lands in the discussion) and a comment thread. Draft → **Request approval**, In review → **Withdraw**, Approved → pick a time and **Schedule**.
  - Every move shows at once, offers **Undo** (which restores the original review clock), and rolls back with a toast if the server refuses.
  - "Everyone / My posts" filter, plus a count of reviews waiting for you.
- **Roles** (`src/lib/permissions.ts`): the top-bar avatar switches who you are (Ava owner, Ben editor, Cam approver, Dee viewer) so each role can be tried.
  - Owner and admin: everything. Editor: write, schedule, comment. Approver: review and comment. Viewer: read only.
  - Only approvers, admins and the owner can approve or request changes, and nobody but the owner reviews their own post.
  - The mock API enforces the same rules (`403` with a reason), so hiding a button is never the only guard. The client sends the user in an `X-User-Id` header.
- **Media library** (`src/features/media`): a masonry grid of images and video.
  - Search (name, alt text, tags), folders with counts and **New folder**, an All / Images / Video filter, tag chips (a tile must have every chosen tag) and a sort (newest, most used, name).
  - Upload by dropping files on the page or with **browse**; files go into the folder you're viewing (or *Unsorted*). Tiles show size, aspect ratio, **Used in N posts**, and a **No alt text** flag.
  - Click a tile for a drawer (deep-linkable as `/media?asset=<id>`): rename, alt text, folder, tags, **Use in post** (opens the composer with it attached) and **Delete**.
  - Select several tiles for **Use in post**, **Move to…** or **Delete**. Anything used in a post is kept and the toast says how many were skipped; deletes offer **Undo**.
  - In the composer, **Choose from library** opens a picker over it. Files uploaded in the composer are added to the library when you save, so a post's media ids always exist. Editing a post shows its media again.
  - Viewers can browse but not upload, edit or select. The mock API refuses those writes with `403` too.
- **Analytics** (`src/features/analytics`, loaded on demand because of the chart library): about six months of seeded numbers.
  - A date range (7, 30 or 90 days ending yesterday, or a custom range of up to a year; it lives in the address as `?range=30d` or `?from=…&to=…`) and the same channel chips as the calendar. Everything compares with the period of equal length just before.
  - Four tiles: **Reach**, **Engagement rate** (engagements ÷ impressions), **Clicks** and **Followers**, each with a sparkline and a change vs the previous period. The rate's change is in percentage points; followers' is growth since the previous period ended. Arrows and text carry the direction, not just colour.
  - A trend chart (Recharts) of reach, impressions, engagements or clicks, with the previous period dashed behind it and the same numbers as a hidden table for screen readers.
  - **By platform** bars, a **Top posts** table (thumbnails; sort by reach, engagement rate or clicks) and a **Best time to post** heatmap (weekday × hour, a CSS grid, with the three best slots listed in words; slots need three posts to be recommended).
  - **Export CSV** downloads the daily numbers per channel for what's on screen. There is no PDF export.
  - Each section loads and fails on its own, with a Retry. A reconnect banner appears for channels that stopped reporting (the seeded TikTok has been quiet for 12 days, which pulls reach down).
- **Inbox** (`/inbox`): comments and mentions from every channel in one list, with Open / Unread / Mentions / Resolved filters, channel chips and search. Open one to read the thread, reply and Resolve (with Undo). Sentiment tags come from a small word list, not a model. The sidebar shows the unread count; on phones, Inbox, Drafts, Approvals, Media and Settings live under **More**.
- **Settings** (`/settings/:tab`): **Channels** (reconnect or disconnect; channels are never deleted so old posts keep a real channel, and a sample-content switch), **Team** (roles, invites, a role-capabilities table), **Notifications** (per-event in-app and email switches that save at once, plus a digest), **Brand kit** (logo, colours, saved hashtags, added to a caption with **Brand hashtags** in the composer) and **Billing** (plan, usage meters, invoices). Admins and the owner manage channels, team and brand; only the owner changes the plan. Nobody can change their own role or the owner's, and only the owner makes admins.
- **Plan limits** are enforced by the mock API too: connecting a channel or sending an invite past the plan's limit returns `402`, and a downgrade is refused with `409` while usage is above the lower plan's limits.
- **Onboarding** (`/onboarding`): pick a platform, a stand-in for the platform's OAuth screen, then connected. No real OAuth happens.
- **Empty and error states**: with **Sample content** off (Settings > Channels, or **Load sample content** on the empty calendar) there are no posts, media, messages or analytics, and every list shows an empty state. Failed loads show a message with Retry. Dev switches in the console: `window.__slotlyFailNext = true` fails the next write, `window.__slotlyFailNextRead = true` the next read.
- Shortcuts: `C` create, `T` today, `←/→` previous/next month, week or day, `M` `W` `D` `L` switch calendar view, `/` focus search, `?` list the shortcuts, `Ctrl/⌘ K` the **command palette** (go to any page, create a post, switch theme).
- **Accessibility and polish (step 12):** colour tokens are tested for WCAG AA contrast in both themes (`src/lib/contrast.test.ts`; the light accent, scheduled, published and approval colours were darkened to pass); a skip-to-content link; a title for each page; on touch screens controls are at least 44px (dense calendar chips opt out with `data-dense`); the sidebar starts icon-only below 1200px. Toasts and drag-and-drop use live regions (Radix and dnd-kit).
- Toasts (`src/store/toasts.ts`).
- Domain types (Zod), seed data (about 60 posts plus drafts, two failures) and MSW handlers.
- Unit tests (plus a few that render pages against the mock API, in `inbox.test.tsx`, and the palette tests) for validation, dates, the queue-slot finder, the composer reducer, post patches (including the review clock), roles, the approval pipeline, media filtering, sorting and counts, and analytics (ranges, totals, deltas, series, rankings, the heatmap and CSV).

## Real accounts (Composio)

Real social accounts connect through a small server in `server/` that uses [Composio](https://composio.dev) for OAuth. Only channels are real so far; posts, queue, inbox and the rest still use the mock API.

1. Create a **developer** API key at platform.composio.dev (project → API Keys, with write access) and put it in `server/.env` as `COMPOSIO_API_KEY=` (copy `server/.env.example`). The consumer key from the "For You" dashboard (`ck_...`) does not work.
2. Create `.env.local` in the project root containing `VITE_REAL_CHANNELS=true`, then restart the dev server.
3. Start the server in a second terminal: `cd server`, then `npm install`, then `npm run dev` (http://127.0.0.1:8787, localhost only).

Endpoints: `GET /api/channels`, `POST /api/channels/connect` (body `{platform}`, returns the sign-in link), `GET /api/connect/callback`, `DELETE /api/channels/:id`. Supported: X, LinkedIn, Facebook, Instagram, TikTok, YouTube. X and TikTok need your own developer app in Composio; Meta, TikTok and YouTube need their own app review for real use. The server has no sign-in yet, so keep it on localhost. Publishing (a scheduler worker) is not built.

## Real publishing (server worker)

Set `VITE_REAL_POSTS=true` in `.env.local` (next to `VITE_REAL_CHANNELS`), restart the dev server, and run the server in `server/`. Posts and media are then stored by the server in SQLite (`server/data/`), and a worker checks every 15 seconds for `scheduled` posts that are due.

- Only YouTube is wired up so far. It uploads the post's first video through Composio. Uploads are **private** unless you set `YOUTUBE_PRIVACY=unlisted` or `public` in `server/.env`.
- A post moves `scheduled` → `publishing` → `published` or `failed`, with the reason on the post. Each (post, channel) delivery is recorded, so a retry never re-sends a channel that already went out.
- If the server stops mid-upload, that post is marked `failed` on the next start rather than retried, because it can't know whether YouTube got the video. Check the channel, then reschedule.
- There is no sign-in yet: the server trusts the `X-User-Role` header the app sends, so keep it on localhost.
- Composio's shared Google app has a daily upload quota shared by all its users. If you see "Quota exceeded", create your own Google OAuth client and use it in Composio as a custom auth config.
- Queue slots, inbox and analytics still use the mock API.

## Real analytics

Set `VITE_REAL_ANALYTICS=true` in `.env.local`, restart the dev server and run the server in `server/`. The Analytics screen then reads real numbers through Composio, with a ten-minute cache (`server/src/analytics.ts`):

- **Facebook Pages:** daily Page insights (views, unique viewers, post engagements, call-to-action clicks, followers) and per-post results (views, unique viewers, reactions, comments, shares).
- **YouTube:** the Data API only, so the screen shows today's subscriber count and each video's views, likes and comments. There is no per-day history, because the YouTube Analytics API is switched off in Composio's shared Google project. Create your own Google OAuth client in Composio and enable the YouTube Analytics API to get daily numbers.
- **LinkedIn personal profiles** have no analytics API and report nothing. Per-post clicks aren't available from either platform, so clicks are 0 per post.
- Facebook counts days in Pacific time, so a day's numbers can differ slightly from Meta Business Suite.

## Roles

Viewers (and any role without the create permission) see no Create buttons, no hover `+` on calendar slots and no Edit button on chips; the `C` shortcut and palette entry show a short "role can't write posts" message. The mock server also returns 403 on writes. The e2e test "viewers get no create controls" covers it.

Nothing else from the build order is outstanding.

## Composer notes

- The caption editor is a plain `<textarea>`, not TipTap: social captions are plain text, so rich-text would add weight without helping.
- Uploaded files stay in the browser (object URLs); the mock API stores only their details, and its database resets on reload, so uploads don't survive a refresh. A post keeps media ids that point into the library.
- Media endpoints: `GET /api/media`, `POST /api/media` (idempotent by id), `PATCH /api/media/:id`, `DELETE /api/media/:id` (`409` while a post uses it), `GET` and `POST /api/media-folders`. **Used in N posts** is computed from the posts on every read, never stored.
- Analytics endpoints: `GET /api/analytics/summary?from&to` (daily numbers per channel for the range and the period before), `GET /api/analytics/posts?from&to` (per-post results joined to the post), `GET /api/analytics/heatmap?channels=` (computed server-side over all history). The screen does the channel filtering, totals, deltas and ranking with the pure functions in `src/lib/analytics.ts`. Unless `VITE_REAL_ANALYTICS=true` is set (see Real analytics below) the numbers are generated, not real, and the seed adds about 320 older published posts (some using the first ten library images).
- Step 11 endpoints: `GET`/`PATCH /api/inbox` and `POST /api/inbox/:id/replies`; `POST /api/channels`, `PATCH /api/channels/:id`; `GET`/`POST /api/invites`, `DELETE /api/invites/:id`, `PATCH /api/users/:id`; `GET`/`PUT /api/notification-prefs`; `GET`/`PUT /api/brand-kit`; `GET /api/billing`, `PUT /api/billing/plan`; `GET`/`PUT /api/workspace`.
- There is no AI-assist button yet because there is no AI backend to call.
- "Add to queue" uses the seeded queue slots (`GET /api/queue-slots`), picks the next free one and stores it as the post's `queueSlotId`.
- Review endpoints: `POST /api/posts/:id/approve`, `POST /api/posts/:id/request-changes` (needs a `note`), `GET /api/comments`, `POST /api/posts/:id/comments`. `PATCH /api/posts/:id` can't set `approved` unless the caller may review.
- There is no sign-in yet: the user switcher stands in for it and is remembered in localStorage.
- Queue endpoints: `POST /api/queue/reorder`, `POST /api/queue-slots`, `DELETE /api/queue-slots/:id`, `PATCH /api/channels/:id/queue` (pause).

## Using a real API

`src/api/client.ts` is the only place that talks to the backend. Set `VITE_API_URL` to your API and `VITE_USE_MOCKS=false` to turn the mock service worker off.

## Notes

- Installed versions are newer than the build prompt assumed: React 19, TypeScript 7, MSW 3 (its option is `onUnhandledFrame`, not `onUnhandledRequest`).
- The mock database lives in memory and resets on reload.
- To test the rollback path, run `window.__slotlyFailNext = true` in the browser console; the next schedule, edit, delete, reorder or pause request fails once.

## Windows desktop app

`desktop/` packages Slotly (front end, server and publisher) as an installable Windows app.

```powershell
cd desktop
npm install
npm run dist     # builds desktop/dist/Slotly Setup 1.0.0.exe
npm start        # run it without installing
```

On first launch a settings window asks for your Composio API key (stored encrypted with Windows), an optional media folder and whether to start with Windows. Closing the window keeps Slotly in the tray so scheduled posts keep publishing; use the tray menu to quit. Data lives in `%APPDATA%\Slotly\data` and logs in `%APPDATA%\Slotly\logs`. Stop the dev servers before using it so two publishers don't run against the same Page.

### Connect Claude (MCP)

The desktop app exposes Slotly to Claude as an MCP server at `https://127.0.0.1:<port+1>/mcp (plain http on <port> also works)`, protected by a secret token and reachable only from this PC. Open the tray menu, choose **Connect Claude…** and copy the ready-made command for Claude Code or the config for Claude Desktop. Tools: list channels/posts/media, create, update, schedule and delete posts, comment, and read analytics. In dev, set `SLOTLY_MCP_TOKEN` in `server/.env` to enable it.
