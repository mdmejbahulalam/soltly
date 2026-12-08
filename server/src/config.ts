/** Everything the server reads from the environment, checked once at start-up. */

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}. Add it to server/.env (see server/.env.example).`);
    process.exit(1);
  }
  return value;
}

export const config = {
  composioApiKey: required('COMPOSIO_API_KEY'),
  port: Number(process.env.PORT ?? 8787),
  /** 127.0.0.1 keeps the server private to this PC. Use 0.0.0.0 on a host, together with SLOTLY_PASSWORD. */
  host: process.env.HOST?.trim() || '127.0.0.1',
  /** Where the web app runs. Used for the OAuth callback and to send people back after connecting. */
  frontendUrl: (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  /**
   * Composio keeps connections per "user". Slotly has one shared workspace, so every
   * teammate sees and uses the same connected accounts.
   */
  /** Who can see YouTube uploads. Stays private until you deliberately change it in server/.env. */
  youtubePrivacy: (['public', 'unlisted'].includes(process.env.YOUTUBE_PRIVACY ?? '') ? process.env.YOUTUBE_PRIVACY : 'private') as 'private' | 'unlisted' | 'public',
  /** Your own YouTube auth config in Composio (ac_...), so uploads use your Google quota, not the shared app's. */
  youtubeAuthConfigId: process.env.YOUTUBE_AUTH_CONFIG_ID?.trim() || undefined,
  /** A folder on this PC whose photos and videos appear in the media library. */
  mediaFolder: process.env.MEDIA_FOLDER?.trim() || undefined,
  workspaceUserId: process.env.WORKSPACE_USER_ID ?? 'slotly-workspace',
};
