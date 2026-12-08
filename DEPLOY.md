# Publishing Slotly online

Slotly runs as **one container** (web app + API + the publisher that sends due posts). It stores data in SQLite and uploaded media on disk, so it needs **one persistent volume** and **exactly one running instance**.

## Required settings

| Variable | What it is |
|---|---|
| `SLOTLY_PASSWORD` | The workspace password (10+ characters). The server refuses to listen publicly without it. |
| `COMPOSIO_API_KEY` | Developer key from platform.composio.dev. |
| `FRONTEND_URL` | Your public https address, e.g. `https://slotly.example.com`. Used after connecting a channel. |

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

- Everyone who signs in is the owner; there are no per-person accounts yet. Share the password only with people you trust.
- Sign-in attempts are rate limited and the session cookie is HttpOnly, SameSite=Lax and signed.
- Back up the `/data` volume (`slotly.db` and `uploads/`).
- The built-in media-folder feature (`MEDIA_FOLDER`) reads a folder on the server's disk; leave it unset online.

## Railway notes

- Railway sets `PORT` itself (8080). Point the domain at the port the app logs on start, not 8787.
- Set `RAILWAY_RUN_UID=0` so the app can write to the volume (Railway mounts it as root).
- Set `TRUST_PROXY=true`.
- Auto deploy only works when the GitHub account linked to your Railway login can see the repo (Railway account page → Integrations). If the repo picker doesn't list it, add that account as a collaborator and make sure Railway App has access to the repo.
