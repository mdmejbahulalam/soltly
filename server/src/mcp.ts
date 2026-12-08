/**
 * MCP endpoint: lets Claude (Claude Code, Claude Desktop, any MCP client) manage Slotly.
 * Every tool calls the app's own REST API on localhost, so the rules there still apply.
 * It is off unless SLOTLY_MCP_TOKEN is set, and every request must carry that token.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import selfsigned from 'selfsigned';
import { DATA_DIR } from './db.js';
import { INTERNAL_KEY } from './auth.js';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const iso = z.string().describe('ISO 8601 date-time with a timezone, e.g. 2026-11-21T17:00:00+06:00');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD');

function build(port: number): McpServer {
  const base = `http://127.0.0.1:${port}/api`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-User-Role': 'owner', 'X-User-Id': 'claude', 'X-Slotly-Internal': INTERNAL_KEY },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      let message = text;
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? text;
      } catch {
        /* plain text error */
      }
      return { isError: true as const, content: [{ type: 'text' as const, text: `Slotly said (${res.status}): ${message}` }] };
    }
    return { content: [{ type: 'text' as const, text: text || 'Done.' }] };
  };

  const server = new McpServer({ name: 'slotly', version: '1.0.0' });

  server.registerTool('list_channels', { description: 'List connected social accounts and Pages (id, platform, name).', annotations: { readOnlyHint: true } }, () => call('GET', '/channels'));

  server.registerTool('list_posts', { description: 'List every post with its status (draft, scheduled, publishing, published, failed...), caption, channels and time.', annotations: { readOnlyHint: true } }, () => call('GET', '/posts'));

  server.registerTool(
    'create_post',
    {
      description:
        'Create a post. With scheduledAt and status "scheduled" it will be published automatically at that time, so only do that when the user has asked for it. Otherwise it stays a draft.',
      inputSchema: {
        caption: z.string(),
        channelIds: z.array(z.string()).describe('Ids from list_channels'),
        mediaIds: z.array(z.string()).optional().describe('Ids from list_media'),
        scheduledAt: iso.optional(),
        status: z.enum(['draft', 'scheduled', 'needs_approval']).optional(),
      },
    },
    (a) => call('POST', '/posts', { ...a, status: a.status ?? (a.scheduledAt ? 'scheduled' : 'draft') }),
  );

  server.registerTool(
    'update_post',
    {
      description: 'Change a post that has not been published yet: caption, channels, media or status.',
      inputSchema: {
        id: z.string(),
        caption: z.string().optional(),
        channelIds: z.array(z.string()).optional(),
        mediaIds: z.array(z.string()).optional(),
        status: z.enum(['draft', 'scheduled', 'needs_approval', 'approved']).optional(),
      },
    },
    ({ id, ...patch }) => call('PATCH', `/posts/${encodeURIComponent(id)}`, patch),
  );

  server.registerTool(
    'schedule_post',
    { description: 'Set or change the publish time of a post and schedule it. It will go out automatically.', inputSchema: { id: z.string(), scheduledAt: iso } },
    ({ id, scheduledAt }) => call('PATCH', `/posts/${encodeURIComponent(id)}/schedule`, { scheduledAt }),
  );

  server.registerTool(
    'delete_post',
    { description: 'Permanently delete a post. Ask the user first.', inputSchema: { id: z.string() }, annotations: { destructiveHint: true } },
    ({ id }) => call('DELETE', `/posts/${encodeURIComponent(id)}`),
  );

  server.registerTool('list_media', { description: 'List the media library (images and videos you can attach to posts).', annotations: { readOnlyHint: true } }, () => call('GET', '/media'));

  server.registerTool(
    'analytics_summary',
    { description: 'Real reach, engagement and follower numbers per channel for a date range (up to a year).', inputSchema: { from: day, to: day }, annotations: { readOnlyHint: true } },
    ({ from, to }) => call('GET', `/analytics/summary?from=${from}&to=${to}`),
  );

  server.registerTool(
    'analytics_posts',
    { description: 'Per-post performance for a date range.', inputSchema: { from: day, to: day }, annotations: { readOnlyHint: true } },
    ({ from, to }) => call('GET', `/analytics/posts?from=${from}&to=${to}`),
  );

  server.registerTool(
    'comment_on_post',
    { description: 'Add a team comment to a post (internal, not published).', inputSchema: { id: z.string(), body: z.string() } },
    ({ id, body }) => call('POST', `/posts/${encodeURIComponent(id)}/comments`, { body }),
  );

  return server;
}

function tokenOk(header: string | undefined, token: string): boolean {
  const given = Buffer.from((header ?? '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(token);
  return given.length === want.length && timingSafeEqual(given, want);
}

export function mcpRoutes(token: string, port: number): express.Router {
  const r = express.Router();
  r.use((req, res, next) => {
    // Browsers send an Origin header; local MCP clients don't. Refusing it blocks web pages from reaching this.
    if (req.header('origin')) return void res.status(403).json({ message: 'Not allowed.' });
    if (!tokenOk(req.header('authorization'), token)) return void res.status(401).json({ message: 'Missing or wrong token.' });
    next();
  });
  // Stateless: a fresh server per request, so nothing is kept between calls.
  r.post('/', express.json({ limit: '1mb' }), async (req, res) => {
    const server = build(port);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  const notAllowed = (_req: express.Request, res: express.Response) =>
    void res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  r.get('/', notAllowed);
  r.delete('/', notAllowed);
  return r;
}

export const certPath = () => join(DATA_DIR, 'slotly-local.crt');

/** A certificate for 127.0.0.1 made once and kept, so clients only have to trust it once. */
async function localCert(): Promise<{ cert: string; key: string }> {
  const crt = certPath();
  const keyFile = join(DATA_DIR, 'slotly-local.key');
  if (existsSync(crt) && existsSync(keyFile)) return { cert: readFileSync(crt, 'utf8'), key: readFileSync(keyFile, 'utf8') };
  const notAfter = new Date();
  notAfter.setFullYear(notAfter.getFullYear() + 10);
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'Slotly local' }], {
    algorithm: 'sha256',
    notAfterDate: notAfter,
    extensions: [
      { name: 'basicConstraints', cA: true },
      { name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }, { type: 2, value: 'localhost' }] },
    ],
  });
  writeFileSync(crt, pems.cert);
  writeFileSync(keyFile, pems.private, { mode: 0o600 });
  return { cert: pems.cert, key: pems.private };
}

/** The same MCP endpoint over https on its own port, using the local certificate. Localhost only. */
export async function serveMcpHttps(token: string, apiPort: number, httpsPort: number): Promise<void> {
  const app = express();
  app.use('/mcp', mcpRoutes(token, apiPort));
  const server = createServer(await localCert(), app);
  server.on('error', (error) => console.error(`MCP https could not start on ${httpsPort}:`, error.message));
  server.listen(httpsPort, '127.0.0.1', () => console.log(`Slotly MCP (https) on https://127.0.0.1:${httpsPort}/mcp`));
}

/** What the settings screen shows: the addresses, the token and ready-to-paste setup for each Claude app. */
export function claudeSetup(token: string, port: number) {
  // On a public server the address is the site itself (real https certificate, no local certificate needed).
  const publicUrl = (process.env.PUBLIC_URL ?? '').trim().replace(/\/$/, '');
  if (publicUrl.startsWith('https://')) {
    const hosted = `${publicUrl}/mcp`;
    return {
      enabled: true as const,
      hosted: true,
      url: hosted,
      httpUrl: hosted,
      token,
      certPath: '',
      claudeCode: `claude mcp add --transport http slotly ${hosted} --header "Authorization: Bearer ${token}"`,
      claudeDesktop: JSON.stringify(
        { mcpServers: { slotly: { command: 'npx', args: ['-y', 'mcp-remote', hosted, '--header', `Authorization:Bearer ${token}`] } } },
        null,
        2,
      ),
    };
  }
  const httpUrl = `http://127.0.0.1:${port}/mcp`;
  const url = `https://127.0.0.1:${port + 1}/mcp`;
  const ca = certPath();
  const header = `Authorization: Bearer ${token}`;
  return {
    enabled: true as const,
    url,
    httpUrl,
    token,
    certPath: ca,
    // Claude Code and mcp-remote are Node programs; NODE_EXTRA_CA_CERTS makes them trust the local certificate.
    claudeCode: `$env:NODE_EXTRA_CA_CERTS="${ca}"; claude mcp add --transport http slotly ${url} --header "${header}"`,
    claudeDesktop: JSON.stringify(
      {
        mcpServers: {
          slotly: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', `Authorization:Bearer ${token}`], env: { NODE_EXTRA_CA_CERTS: ca } },
        },
      },
      null,
      2,
    ),
  };
}
