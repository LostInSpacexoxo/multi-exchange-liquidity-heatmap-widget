#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { once } from 'node:events';
import {
  createHeatmapServer,
  parseExchanges,
  parseSymbol,
  fetchSnapshot,
  demoSnapshot,
  venues,
  type Snapshot,
} from './index.js';

const help = `liquidity-heatmap 0.1.0
  snapshot [--json] [--out snapshot.json] [--demo]
  serve [--port 8080] [--refresh-ms 5000]

Both commands accept --symbol BTC and --exchanges gateio,kraken (default all).
Venues: ${Object.keys(venues).join(', ')}
Use --demo for an offline snapshot. Live commands read only public L2 data.`;

function format(data: Snapshot) {
  const { symbol, mid, bestBid, bestAsk, spread, books, walls, cumulative } = data;
  const lines = [
    `${symbol}  |  ${books.filter((b) => b.status === 'ok').length}/${books.length} venues  |  ${walls.length} walls`,
  ];
  if (mid && bestBid && bestAsk && spread !== null) {
    lines.push(
      `Mid ${mid.toFixed(4)}  Bid ${bestBid.price.toFixed(4)} (${venues[bestBid.exchange]})  Ask ${bestAsk.price.toFixed(4)} (${venues[bestAsk.exchange]})  Spread ${spread.toFixed(4)}`,
    );
    for (const { bps, bid, ask, imbalance } of cumulative) {
      lines.push(
        `±${bps} bps  Bid $${bid.toFixed(2)}  Ask $${ask.toFixed(2)}  Imbalance ${(imbalance * 100).toFixed(2)}%`,
      );
    }
  }
  for (const book of books)
    if (book.status !== 'ok') lines.push(`${venues[book.exchange]} ${book.status}`);
  return lines.join('\n');
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h' || args.includes('--help'))
    return console.log(help);
  if (command !== 'snapshot' && command !== 'serve')
    throw new Error('Expected snapshot or serve. See --help');
  const common = { symbol: { type: 'string' }, exchanges: { type: 'string' } } as const;
  if (command === 'snapshot') {
    const { values } = parseArgs({
      args,
      options: {
        ...common,
        json: { type: 'boolean' },
        out: { type: 'string' },
        demo: { type: 'boolean' },
      },
    });
    const symbol = parseSymbol(values.symbol);
    const exchanges = parseExchanges(values.exchanges);
    const data = values.demo
      ? demoSnapshot(symbol, exchanges)
      : await fetchSnapshot({ symbol, exchanges });
    const json = JSON.stringify(data, null, 2);
    if (typeof values.out === 'string') await writeFile(values.out, `${json}\n`);
    console.log(values.json ? json : format(data));
    if (!data.mid) process.exitCode = 1;
    return;
  }
  const { values } = parseArgs({
    args,
    options: { ...common, port: { type: 'string' }, 'refresh-ms': { type: 'string' } },
  });
  const symbol = parseSymbol(values.symbol);
  const exchanges = parseExchanges(values.exchanges);
  const port = Number(values.port ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  const server = createHeatmapServer({
    symbol,
    exchanges,
    refreshMs: Number(values['refresh-ms'] ?? 5000),
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address && typeof address !== 'string')
    console.log(`Listening on http://127.0.0.1:${address.port}/demo/index.html`);
  function shutdown() {
    server.close();
    server.closeAllConnections();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Command failed');
  process.exitCode = 1;
});
