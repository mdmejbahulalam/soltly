import { join } from 'node:path';
import express from 'express';
import { config } from './config.js';
import { avatarSource, disconnect, listChannels, ownedAccount, startConnect } from './composio.js';
import { availablePages, choosePages, deselectPage, splitChannelId } from './facebookPages.js';
import { analyticsRoutes } from './analytics.js';
import { authRequired, authRoutes, requireAuth, requireManager, sameOriginOnly } from './auth.js';
import { claudeSetup, mcpRoutes, serveMcpHttps } from './mcp.js';
import { apiRoutes } from './routes.js';
import { startWorker } from './worker.js';
import { isSupportedPlatform, platformForToolkit } from './platforms.js';

const loopback = ['127.0.0.1', 'localhost', '::1'].includes(config.host);
if (!loopback && !authRequired) {
  console.error(`Refusing to listen on ${config.host} without a password. Set SLOTLY_PASSWORD (10+ characters) in the environment.`);
  process.exit(1);
}

// What the web app needs and nothing more: its own scripts, Inter from Google Fonts, and pictures over https.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const app = express();
app.disable('x-powered-by');
// Behind a host's proxy (Render, Fly, Railway, Caddy...) the real client address and https come from it.
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', CSP);
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});
app.use('/api/auth', authRoutes());
app.use('/api', requireAuth, sameOriginOnly);
app.use('/api/channels', express.json({ limit: '100kb' }));

/** Wraps async handlers so a Composio failure becomes a clean JSON error, never a stack trace. */
const route =
  (fn: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler =>
  (req, res) => {
    fn(req, res).catch((error: unknown) => {
      console.error(`${req.method} ${req.path} failed:`, error instanceof Error ? error.message : error);
      res.status(502).json({ message: 'Could not reach Composio. Check the API key and try again.' });
    });
  };

const mcpToken = process.env.SLOTLY_MCP_TOKEN?.trim();
if (mcpToken) app.use('/mcp', mcpRoutes(mcpToken, config.port));

// The Settings screen reads the connection details here. Pages on other sites are refused, so they can't read the token.
app.get('/api/claude', requireManager, (req, res) => {
  const origin = req.header('origin');
  let sameSite = true;
  try {
    sameSite = !origin || new URL(origin).host === req.header('host');
  } catch {
    sameSite = false;
  }
  if (!sameSite) {
    res.status(403).json({ message: 'Not allowed.' });
    return;
  }
  res.json(mcpToken ? claudeSetup(mcpToken, config.port) : { enabled: false });
});

app.use('/api/analytics', analyticsRoutes());
app.use('/api', apiRoutes());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get(
  '/api/channels',
  route(async (_req, res) => {
    res.json(await listChannels());
  }),
);

app.get('/api/channels/:id/avatar', async (req, res) => {
  const { accountId, pageId } = splitChannelId(String(req.params.id));
  // A Facebook Page's public picture, or a YouTube channel's picture we already looked up.
  const source = pageId
    ? `https://graph.facebook.com/${encodeURIComponent(pageId)}/picture?type=square&width=160&height=160`
    : avatarSource(accountId);
  let host = '';
  try {
    host = source ? new URL(source).hostname : '';
  } catch {
    /* ignore */
  }
  // Only these image hosts, so this can never be used to fetch arbitrary addresses.
  if (!source || !/(^|\.)(ggpht\.com|googleusercontent\.com|graph\.facebook\.com|licdn\.com)$/.test(host)) {
    res.status(404).end();
    return;
  }
  const upstream = await fetch(source).catch(() => null);
  if (!upstream?.ok) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(Buffer.from(await upstream.arrayBuffer()));
});

// Which Facebook Pages are channels. The login is one connected account; each chosen Page is a channel.
const facebookAccount = async (id: string) => {
  const { accountId } = splitChannelId(id);
  const account = await ownedAccount(accountId);
  return account && platformForToolkit(account.toolkit?.slug ?? '') === 'facebook' ? accountId : null;
};

app.get(
  '/api/channels/:id/pages',
  requireManager,
  route(async (req, res) => {
    const accountId = await facebookAccount(String(req.params.id));
    if (!accountId) {
      res.status(404).json({ message: 'That is not a Facebook account.' });
      return;
    }
    res.json(await availablePages(accountId));
  }),
);

app.put(
  '/api/channels/:id/pages',
  requireManager,
  route(async (req, res) => {
    const accountId = await facebookAccount(String(req.params.id));
    if (!accountId) {
      res.status(404).json({ message: 'That is not a Facebook account.' });
      return;
    }
    const ids = (req.body as { pageIds?: unknown } | undefined)?.pageIds;
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) {
      res.status(400).json({ message: 'Send the Page ids to use.' });
      return;
    }
    await choosePages(accountId, ids as string[]);
    res.status(204).end();
  }),
);

app.post(
  '/api/channels/connect',
  requireManager,
  route(async (req, res) => {
    const platform = (req.body as { platform?: unknown } | undefined)?.platform;
    if (!isSupportedPlatform(platform)) {
      res.status(400).json({ message: 'That platform is not supported yet.' });
      return;
    }
    res.json(await startConnect(platform));
  }),
);

// Composio sends the browser here after the OAuth screen. The query string is untrusted,
// so it is only used to look the account up again on Composio's side.
app.get(
  '/api/connect/callback',
  route(async (req, res) => {
    const id = typeof req.query.connected_account_id === 'string' ? req.query.connected_account_id : '';
    const account = id ? await ownedAccount(id) : null;
    const platform = platformForToolkit(account?.toolkit?.slug ?? '');
    const ok = account !== null && String(account.status).toUpperCase() === 'ACTIVE';
    const target = new URL('/settings/channels', config.frontendUrl);
    target.searchParams.set('connect', ok ? 'success' : 'failed');
    if (platform) target.searchParams.set('platform', platform);
    res.redirect(target.toString());
  }),
);

app.delete(
  '/api/channels/:id',
  requireManager,
  route(async (req, res) => {
    const { accountId, pageId } = splitChannelId(String(req.params.id));
    if (pageId) {
      // A Page channel: stop using the Page, keep the Facebook login.
      deselectPage(accountId, pageId);
      res.status(204).end();
      return;
    }
    const removed = await disconnect(accountId);
    res.status(removed ? 204 : 404).end();
  }),
);

// The built web app is served from here too, so one address does everything.
const staticDir = process.env.SLOTLY_STATIC_DIR;
if (staticDir) {
  app.use('/assets', express.static(join(staticDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(staticDir, { maxAge: '5m', index: false }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/mcp')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(staticDir, 'index.html'));
    } else next();
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'Not found.' });
});

// Last resort: bad JSON, oversized bodies and unexpected errors answer in JSON, never a stack trace.
app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(error);
  const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : 500;
  if (status >= 500) console.error(`${req.method} ${req.path} crashed:`, error instanceof Error ? error.message : error);
  const message = status === 413 ? 'That is too large.' : status === 400 ? 'The request was not valid.' : 'Something went wrong on the server.';
  res.status(status >= 400 && status < 600 ? status : 500).json({ message });
});

// Localhost only unless HOST says otherwise (and then a password is required, checked above).
const server = app.listen(config.port, config.host, () => {
  console.log(`Slotly server on http://${config.host}:${config.port}${authRequired ? ' (password protected)' : ''}`);
  startWorker();
  // The https copy of the MCP endpoint uses a local certificate, so it only exists for the desktop/local setup.
  if (mcpToken && loopback) void serveMcpHttps(mcpToken, config.port, config.port + 1);
});
server.requestTimeout = 0; // large uploads can take minutes
server.headersTimeout = 30_000;

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`${signal}: shutting down.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
