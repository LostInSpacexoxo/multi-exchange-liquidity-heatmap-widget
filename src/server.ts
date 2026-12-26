import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createSnapshotReader, selection, type SnapshotOptions } from './snapshot.js';
import { analyze, type Snapshot } from './analytics.js';

export interface ServerOptions extends SnapshotOptions {
  refreshMs?: number;
}

export function createHeatmapServer(options: ServerOptions = {}) {
  const { symbol, selected } = selection(options);
  const refreshMs = options.refreshMs ?? 5000;
  if (!Number.isInteger(refreshMs) || refreshMs < 1000 || refreshMs > 2147483647)
    throw new Error('Refresh must be at least 1000 ms and fit a timer');
  const controller = new AbortController();
  const read = createSnapshotReader(controller.signal);
  let cached: Snapshot | undefined;
  let pending: Promise<Snapshot> | undefined;

  // One on-demand refresh shared by every iframe. Never poll an idle server.
  async function snapshot() {
    if (cached && Date.now() - cached.timestamp < refreshMs) return cached;
    pending ??= read({ ...options, symbol, exchanges: selected })
      .then((next) => {
        const books = next.books.map((book, i) => {
          const prior = cached?.books[i];
          if (book.status === 'unavailable' && prior?.status === 'ok')
            return { ...prior, status: 'stale' as const };
          return book;
        });
        cached = { ...next, books, ...analyze(books, options) };
        return cached;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' }).end();
    const path = req.url?.split('?')[0];
    try {
      if (path === '/api/heatmap.json') {
        const data = await snapshot();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(data));
      } else if (path === '/dist/widget.js') {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.end(await readFile(new URL('./widget.js', import.meta.url)));
      } else if (path === '/' || path === '/demo/' || path === '/demo/index.html') {
        const html = await readFile(new URL('../demo/index.html', import.meta.url), 'utf8');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          html.replace(
            '<liquidity-heatmap-widget>',
            `<liquidity-heatmap-widget src="/api/heatmap.json" symbol="${symbol}" refresh-ms="${refreshMs}">`,
          ),
        );
      } else res.writeHead(404).end();
    } catch {
      res.writeHead(500).end('Snapshot or asset unavailable');
    }
  });
  server.on('close', () => controller.abort());
  return server;
}
