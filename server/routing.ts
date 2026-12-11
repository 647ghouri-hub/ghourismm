export function shouldServeSpaFallback(reqPath: string): boolean {
  const cleanPath = String(reqPath || '/').split('?')[0].toLowerCase();
  if (cleanPath.startsWith('/api/') || cleanPath === '/api') return false;
  if (cleanPath.startsWith('/assets/')) return false;
  // Never serve index.html for missing static files with asset extensions
  const staticExtensions = [
    '.js',
    '.mjs',
    '.cjs',
    '.css',
    '.map',
    '.json',
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.svg',
    '.ico',
    '.woff',
    '.woff2',
    '.ttf',
    '.eot',
  ];
  return !staticExtensions.some((ext) => cleanPath.endsWith(ext));
}
