// Builds the production front end and bundles the server into desktop/build.
import { build } from 'esbuild';
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(desktop, '..');
rmSync(join(desktop, 'build'), { recursive: true, force: true });

execSync(`npx vite build --outDir "${join(desktop, 'build', 'web')}" --emptyOutDir`, {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, VITE_REAL_CHANNELS: 'true', VITE_REAL_POSTS: 'true', VITE_REAL_ANALYTICS: 'true' },
});

await build({
  entryPoints: [join(root, 'server', 'src', 'index.ts')],
  outfile: join(desktop, 'build', 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
