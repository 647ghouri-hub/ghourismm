import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entryFile = path.join(rootDir, 'server.ts');
const outFile = path.join(rootDir, 'server.js');

async function main() {
  let esbuild;
  try {
    esbuild = await import('esbuild');
  } catch {
    if (fs.existsSync(outFile)) {
      console.log('[build-server] esbuild not installed (omit=dev); keeping existing server.js.');
      return;
    }
    throw new Error('esbuild is required to compile server.ts into server.js.');
  }

  await esbuild.build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'esm',
    packages: 'external',
    sourcemap: false,
    logLevel: 'info',
  });

  console.log('[build-server] Built standalone Node.js entry -> server.js');
}

main().catch((err) => {
  console.error('[build-server] Failed:', err);
  process.exit(1);
});
