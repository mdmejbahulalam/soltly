# Social Media Scheduler: UI Design Prompt

Paste the prompt below into your design/build tool (Claude, v0, Lovable, Bolt, Figma Make). The inspiration notes after it explain where the choices come from.

---

## THE PROMPT

Design a responsive web app called **[AppName]**: a social media scheduler where small teams, creators and agencies plan, write, approve and publish posts across Instagram, Facebook, LinkedIn, X, TikTok, Threads, Pinterest, YouTube Shorts and Bluesky from one calendar.

### Product goal
Make it fast to answer three questions: *What's going out this week? What needs my attention? How is it performing?* The calendar is the home screen. Everything else supports it.

### Visual direction
- **Tone:** calm, modern SaaS, editorial. Lots of whitespace, soft surfaces, one confident accent colour. Never cluttered, even with 50 posts on screen.
- **Theme:** light mode by default with a fully designed dark mode (not an inversion). Define colours as tokens.
- **Palette:** off-white canvas (#FAF9F7), white cards, near-black text (#16161A), muted grey secondary text. One accent (suggest a fresh green or violet) used only for primary actions, selected states and today's marker. Status colours: Draft = grey, Scheduled = blue, Needs approval = amber, Published = green, Failed = red. Always pair colour with an icon or label, never colour alone.
- **Platform identity:** small platform glyphs on post chips and account avatars. Don't paint whole cards in brand colours.
- **Type:** one geometric/grotesque sans (Inter, Geist or Plus Jakarta Sans). Tight scale: 12 / 14 / 16 / 20 / 28. Tabular numerals for times and metrics.
- **Shape and depth:** 12px radius on cards, 8px on inputs and chips, 999px on pills. Hairline 1px borders, very light shadows only on floating layers (modals, popovers, drag previews).
- **Motion:** 150–200ms ease-out. Drag-and-drop has a lifted ghost card and a highlighted drop slot. Publishing success gets a subtle confirmation, not confetti.

### App shell
- **Left sidebar (collapsible, 240px → 64px icons):** workspace switcher, primary **Create post** button, then Calendar, Queue, Drafts, Approvals (with badge), Media library, Analytics, Inbox, Settings. Connected channels listed below as avatars with a health dot (connected / needs reconnect).
- **Top bar:** global search, timezone selector, notification bell, help, user menu. Keep it quiet.
- **Mobile:** sidebar becomes a bottom tab bar (Calendar, Create, Queue, Analytics, More). Composer becomes a full-screen sheet.

### Screens to design (in priority order)

1. **Calendar (home)**
   - View switcher: Month / Week / Day / List. Week view is the default.
   - Header: date range with prev/next, "Today", channel filter chips, status filter, "Best times" toggle.
   - Posts appear as compact chips: platform icon, time, 1-line caption, thumbnail. Overflow shows "+3 more" opening a popover.
   - Drag a chip to reschedule; drop on an empty slot to confirm. Click an empty slot to open the composer pre-filled with that date and time.
   - Optional right rail: "Unscheduled ideas" you can drag onto the calendar.
   - Best-time suggestions shown as faint highlighted slots.

2. **Post composer (modal or side-by-side panel)**
   - Left: channel selector (avatar toggles), rich text editor with character counters per platform, hashtag and emoji helpers, link shortener, AI assist ("Rewrite", "Shorten", "Adapt for LinkedIn"), media uploader with drag-and-drop and a lightweight image crop/alt-text editor.
   - Tabs for per-platform customisation: start from a shared caption, override per network.
   - Right: **live preview** that switches between platform mockups (Instagram feed, LinkedIn post, X post, TikTok).
   - Footer: Save draft, Request approval, **Schedule** (date/time picker with timezone and "Add to queue" and "Post now" in a split button).
   - Inline validation: aspect ratio warnings, length limits, missing alt text. Warnings are specific and fixable in one click.

3. **Queue**
   - Per-channel posting-schedule slots (e.g. Mon/Wed/Fri 9:00) shown as a vertical timeline. Posts fill the next open slot. Reorder by drag. Pause queue toggle.

4. **Approvals**
   - Kanban-style or table: Draft → In review → Approved → Scheduled. Reviewer sees preview, comment thread, Approve / Request changes buttons. Show who is waiting on whom and for how long.

5. **Media library**
   - Masonry grid, folders and tags, search, upload dropzone, usage count, quick "Use in post".

6. **Analytics**
   - Summary tiles (Reach, Engagement rate, Clicks, Followers) with sparkline and delta vs previous period.
   - One main line/area chart with channel toggle, a top-posts table with thumbnails, a best-time-to-post heatmap (day × hour), and a platform comparison bar chart. Exportable PDF/CSV.

7. **Inbox** (stretch): unified comments and mentions list with reply box and sentiment tags.

8. **Onboarding and empty states:** connect-a-channel flow with clear OAuth step cards, a friendly empty calendar with "Create your first post", sample content toggle.

9. **Settings:** channels, team roles (Owner, Admin, Editor, Approver, Viewer), notification rules, brand kit (colours, logo, default hashtags), billing.

### UX details that matter
- Keyboard first: `C` create post, `T` today, `←/→` change period, `/` search, `⌘K` command palette.
- Optimistic UI with undo toasts for reschedule and delete.
- Failed posts are loud but calm: a red chip, reason in plain language, one-click "Retry" or "Reschedule".
- Timezone is always visible. Show both the user's time and the audience's time when they differ.
- Accessible: WCAG AA contrast, visible focus rings, 44px touch targets, drag-and-drop has a keyboard alternative (a "Move to…" menu).
- Loading states use skeletons, not spinners.

### Components to produce
Sidebar, top bar, calendar grid (month/week/day), post chip (4 states), composer, platform preview cards, date-time picker, channel avatar toggle, status badge, empty-state card, toast, command palette, stat tile with sparkline, heatmap, approval card, media tile, data table.

### Deliverables
Desktop (1440px) and mobile (390px) frames for screens 1–3 and 6 at minimum, a light and dark version of the calendar, a small design-token sheet (colour, type, spacing, radius, shadow), and the component states above.

### Avoid
Neon gradients and glassmorphism overload, tiny low-contrast text, brand-colour rainbows, decorative 3D illustrations, dashboards stuffed with vanity charts, and modals stacked on modals.

---

## INSPIRATION NOTES (what I collected)

Sources visited in the browser pane: Dribbble search results for "social media scheduler" and "social media calendar dashboard" (titles and thumbnails only; the pane was narrow, so I could not study full-size shots), plus the Buffer and Postiz landing pages.

**Recurring patterns on Dribbble (Postly, Sleck, Schedio, Quill, Untitled UI "Schedule post modal", Canva Schedule, Echodesk, ScheduleX):**
- Calendar-first home with week/month toggle and post thumbnails inside the cells.
- A composer with a live multi-platform preview beside the editor ("Create Post", "Schedule a Post" shots).
- AI assist built into the composer ("Generate Post with AI", "AI Social Media Agent").
- A clean schedule modal (Untitled UI's version is the most-viewed shot in the set) with date, time, timezone and channel chips.
- Analytics with competitor and tag reports, profile and post analytics (Postly).
- A keyboard-shortcut home (Postly "Home & Key Shortcut"), which inspired the shortcuts section above.
- Mostly light, airy UIs with a single accent; pastel purple and soft gradients dominate the mobile concepts.

**Buffer:** warm off-white background, bold rounded sans headings, a mint-green primary button, floating platform logos as decoration. Feature structure is Publish / Create / Community / Insights, with an AI assistant and team collaboration (approvals). I borrowed the off-white-plus-one-green direction and the Publish/Create/Community/Insights split for the sidebar.

**Postiz:** dark, high-contrast landing page with a pink accent, 30+ networks, and the pitch "AI agents plan and schedule, you review everything in one visual calendar". I took the idea that the calendar is the review surface and that AI-drafted posts should land as reviewable drafts, not auto-publish.

**Differentiators worth keeping:** per-platform overrides, queue slots plus drag-to-calendar, approval states with clear ownership, loud-but-calm failure handling.

## Next steps
- Replace `[AppName]`, pick the accent colour (green or violet), and name your top 3 platforms so the first mockups are focused.
- If you tell me the target stack (React + Tailwind, Next.js, etc.), I can turn this into a build prompt with routes, data model and component tree.
