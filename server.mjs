// ExitDoor server — zero dependencies, Node >= 18. `npm start`, no install.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, sampleReport, EXAMPLES } from './lib/analyze.mjs';
import { cgConfig, rpcUrl } from './lib/providers.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
// Minimal .env loader (never overrides real environment, never logs values)
try { if (existsSync(join(root, '.env'))) for (const line of readFileSync(join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
} } catch {}
const PORT = Number(process.env.PORT || 4173);
const TYPES = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const json = (res, status, body) => { res.writeHead(status, { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store', 'x-content-type-options':'nosniff' }); res.end(JSON.stringify(body)); };

export const handler = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health') return json(res, 200, { ok:true, tool:'ExitDoor', node:process.version,
      coingeckoMode: cgConfig().mode, solanaRpc: rpcUrl().replace(/([?&](api[-_]?key|key|token)=)[^&]+/gi,'$1•••'), readOnly:true });
    if (url.pathname === '/api/examples') return json(res, 200, { examples: EXAMPLES });
    if (url.pathname === '/api/sample') return json(res, 200, sampleReport());
    if (url.pathname === '/api/analyze') {
      const { status, body } = await analyze(Object.fromEntries(url.searchParams));
      return json(res, status, body);
    }
    if (url.pathname.startsWith('/api/')) return json(res, 404, { error:'unknown endpoint' });
    const rel = url.pathname === '/' ? 'index.html' : normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
    const file = join(root, 'public', rel);
    if (!file.startsWith(join(root, 'public'))) return json(res, 403, { error:'forbidden' });
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream',
      'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer' });
    res.end(data);
  } catch (e) {
    if (e.code === 'ENOENT') return json(res, 404, { error:'not found' });
    console.error(e); return json(res, 500, { error:'server error — see server log' });
  }
};
export const server = createServer(handler);
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  server.listen(PORT, () => console.log(`ExitDoor → http://localhost:${PORT}  (read-only · ${cgConfig().mode})`));
