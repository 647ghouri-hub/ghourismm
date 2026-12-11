import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { apiRouter } from './server/routes/apiRoutes.ts';
import { publicApiV2Router } from './server/routes/publicApiV2.ts';
import {
  syncAllProviderCatalogsAndPrices,
  syncOrdersWithProviders,
} from './server/logic/ordersAndLedger.ts';
import { isIamPermissionError } from './server/firebaseAdmin.ts';
import { shouldServeSpaFallback } from './server/routing.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDevServer = process.env.VITE_DEV_SERVER === 'true';

function resolveProjectRoot(): string {
  const candidates = [__dirname, process.cwd()];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) ||
      fs.existsSync(path.join(dir, 'dist', 'index.html'))
    ) {
      return dir;
    }
  }
  return __dirname;
}

const projectRoot = resolveProjectRoot();

async function ensureProductionDist(distDir: string): Promise<boolean> {
  const indexHtml = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    return true;
  }
  console.log('[server] dist/index.html missing — building frontend bundle automatically...');
  try {
    const { build } = await import('vite');
    await build({
      root: projectRoot,
      logLevel: 'info',
    });
    return fs.existsSync(indexHtml);
  } catch (err) {
    console.error(
      '[server] Automatic frontend build failed:',
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Health endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: isDevServer ? 'development' : 'production',
      node: process.version,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  // Public Reseller API v2 (rate-limited, API-key authenticated)
  app.use('/api/v2', publicApiV2Router);

  // Authenticated User & Admin APIs
  app.use('/api', apiRouter);

  if (isDevServer) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: projectRoot,
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(projectRoot, 'dist');
    const hasDist = await ensureProductionDist(distDir);
    if (!hasDist) {
      console.warn('[server] Serving without dist/index.html; run "npm run build" to generate static assets.');
    }

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );

    app.get('*', (req, res) => {
      if (!shouldServeSpaFallback(req.path)) {
        res.status(404).type('text/plain').send('Asset not found');
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res
          .status(503)
          .type('text/html')
          .send(
            '<!doctype html><html><body style="font-family:system-ui;padding:2rem;background:#f8fafc;color:#0f172a"><h1>App Build Required</h1><p>Static frontend build is missing. Please run <code>npm run build</code> and restart Node.js.</p></body></html>'
          );
      }
    });
  }

  const rawPort = process.env.PORT;
  const isSocketPath = Boolean(rawPort && Number.isNaN(Number(rawPort)));

  if (isSocketPath && rawPort) {
    app.listen(rawPort, () => {
      console.log(`[server] SocialPulse listening on socket ${rawPort}`);
    });
  } else {
    const port = Number(rawPort || 3000);
    app.listen(port, '0.0.0.0', () => {
      console.log(
        `[server] SocialPulse running (${isDevServer ? 'vite-dev' : 'production'}) on http://0.0.0.0:${port}`
      );
    });
  }

  // Scheduled order status & auto-refund sync every 2 minutes
  const SYNC_INTERVAL_MS = 2 * 60 * 1000;
  setInterval(() => {
    syncOrdersWithProviders().catch((err) => {
      if (!isIamPermissionError(err)) {
        console.warn('[scheduler] Order sync cycle error:', err instanceof Error ? err.message : err);
      }
    });
  }, SYNC_INTERVAL_MS);

  // Daily service availability & price safety sync every 24 hours
  const DAILY_CATALOG_SYNC_MS = 24 * 60 * 60 * 1000;
  setInterval(() => {
    syncAllProviderCatalogsAndPrices().catch((err) => {
      if (!isIamPermissionError(err)) {
        console.warn('[scheduler] Daily catalog safety sync error:', err instanceof Error ? err.message : err);
      }
    });
  }, DAILY_CATALOG_SYNC_MS);
}

startServer().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
