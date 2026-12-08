# Publishing Slotly online

Slotly runs as **one container** (web app + API + the publisher that sends due posts). It stores data in SQLite and uploaded media on disk, so it needs **one persistent volume** and **exactly one running instance**.

## Required settings

| Variable | What it is |
|---|---|
| `SLOTLY_PASSWORD` | Turns accounts on (10+ characters). It is **not** asked for at sign-up any more: anyone can register, but must click the link emailed to them before they can sign in. The server refuses to listen publicly without it. |
| `COMPOSIO_API_KEY` | Developer key from platform.composio.dev. |
| `FRONTEND_URL` | Your public https address, e.g. `https://slotly.example.com`. Used after connecting a channel. |

Accounts and password reset:

| Variable | What it is |
|---|---|
| `PUBLIC_URL` | Your public https address. Password-reset links are built from it (never from the request), and it makes the session cookie `Secure`. **Set it.** |
| `SLOTLY_OWNER_EMAIL` | The email that becomes the **owner** once it is confirmed. Without it, the first confirmed account is the owner. Everyone else starts as a read-only **viewer**. |
| `RESEND_API_KEY`, `MAIL_FROM` | Sends reset emails through [Resend](https://resend.com) (`MAIL_FROM` like `Slotly <no-reply@yourdomain.com>`). **Needed for sign-up too**: without a mail provider sign-up is refused and password reset is off (set `SLOTLY_LOG_RESET_LINKS=true` to write links to the log temporarily; they are credentials). |

Optional: `YOUTUBE_PRIVACY` (private/unlisted/public), `YOUTUBE_AUTH_CONFIG_ID`, `FAL_KEY` (AI media), `SLOTLY_MCP_TOKEN` (Claude over MCP at `/mcp`).

The container already sets `HOST=0.0.0.0`, `SLOTLY_DATA_DIR=/data` and serves the built web app.

**`TRUST_PROXY=true`**: set it on hosts that put their own proxy in front (Railway, Render, Fly). It makes the secure cookie and the per-address login limit work. Do **not** set it if the container is reachable directly (for example plain `docker compose` with a published port), because clients could then fake their address.

## Run it with Docker

```powershell
$env:COMPOSIO_API_KEY = "..."
$env:SLOTLY_PASSWORD  = "a-long-password"
$env:FRONTEND_URL     = "https://slotly.example.com"
docker compose up -d --build
```

Put it behind https (a host's built-in TLS, Caddy, Cloudflare Tunnel...). The cookie is marked `Secure` once the request arrives over https.

## On a platform (Render, Railway, Fly.io...)

- Deploy from this repo using the `Dockerfile`.
- Attach a Railway volume mounted at `/data` (the Dockerfile has no VOLUME line because Railway rejects it).
- Set the environment variables above, plus `TRUST_PROXY=true`. Keep the instance count at 1.
- Health check path: `/api/health`.

## Composio / OAuth

After you have a public address, set `FRONTEND_URL` to it and make sure the callback `https://<your-domain>/api/connect/callback` is allowed in your Composio auth configs. Meta, TikTok and YouTube still need their own app review for real public use.

## Security notes

- Each person has their own account (email + password, hashed with scrypt). Anyone can register, but only after confirming their email, and new people are read-only viewers. Everyone shares one workspace (posts, media, channels), so open sign-up suits a team, not separate customers.
- Roles: the owner and admins can connect or remove social accounts and see the Claude (MCP) settings; editors can create and schedule posts; viewers can only look. There is no screen to change another person's role yet.
- Sign-in, registration, password-reset and password-change attempts are rate limited per address and per account. Reset links last one hour and work once. Changing or resetting a password signs out every other device.
- Session cookies are random, HttpOnly, SameSite=Lax (and `__Host-`/Secure on https); the server stores only a hash of each. Requests from other websites are refused, and the page is served with a strict Content-Security-Policy.
- Sign-ins, failures, resets and blocked cross-site requests are written to the server log as `[security]` lines (never passwords or tokens).
- Back up the `/data` volume (`slotly.db` and `uploads/`).
- The built-in media-folder feature (`MEDIA_FOLDER`) reads a folder on the server's disk; leave it unset online.

## Railway notes

- Railway sets `PORT` itself (8080). Point the domain at the port the app logs on start, not 8787.
- Set `RAILWAY_RUN_UID=0` so the app can write to the volume (Railway mounts it as root).
- Set `TRUST_PROXY=true`.
- Auto deploy only works when the GitHub account linked to your Railway login can see the repo (Railway account page → Integrations). If the repo picker doesn't list it, add that account as a collaborator and make sure Railway App has access to the repo.
