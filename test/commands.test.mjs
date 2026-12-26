import { requests } from './mock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RestClient } from 'gateio-api';
import { createHeatmapServer } from '../dist/index.js';

const cli = ['--import', './test/mock.mjs', 'dist/cli.js'];
const run = (...args) =>
  execFileSync(process.execPath, [...cli, ...args], { encoding: 'utf8', stdio: 'pipe' });

test('CLI validates options, formats summaries and writes the same snapshot as stdout', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'liquidity-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'snapshot.json');
  assert.match(run('--help'), /snapshot/);
  assert.match(run('snapshot', '--demo'), /10\/10 venues.*walls[\s\S]*±100 bps/);
  const output = run(
    'snapshot',
    '--exchanges',
    'gateio,kraken',
    '--symbol',
    'eth',
    '--out',
    path,
    '--json',
  );
  assert.equal(await readFile(path, 'utf8'), output);
  const data = JSON.parse(output);
  assert.equal(data.symbol, 'ETH');
  assert.deepEqual(
    data.books.map((b) => b.exchange),
    ['gateio', 'kraken'],
  );
  assert.equal(data.mid, 10000);
  assert.throws(() => run('snapshot', '--exchanges', 'unknown'));
  assert.throws(() => run('serve', '--port', '99999'));
});

test('loopback serves demo, script and CORS JSON with coalescing and one stale cycle', async (t) => {
  const server = createHeatmapServer({ exchanges: ['gateio'], refreshMs: 1000 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const get = (path, method = 'GET') =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, { method });
  const html = await (await get('/demo/index.html')).text();
  assert.match(html, /src="\/api\/heatmap.json".*refresh-ms="1000"/);
  assert.equal(await (await get('/')).text(), html);
  const js = await get('/dist/widget.js');
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.match(await js.text(), /customElements/);
  assert.equal((await get('/package.json')).status, 404);
  const api = '/api/heatmap.json';
  assert.equal((await get(api, 'POST')).status, 405);
  assert.equal((await get(api, 'OPTIONS')).status, 204);
  const [a, b] = await Promise.all([get(api), get(api)]);
  assert.equal(a.headers.get('access-control-allow-origin'), '*');
  const data = await a.json();
  assert.equal(data.mid, 10000);
  assert.deepEqual(await b.json(), data);
  assert.equal(requests.length, 1);
  let now = data.timestamp;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(RestClient.prototype, 'getSpotOrderBook', async () => {
    throw new Error();
  });
  for (const status of ['ok', 'stale', 'unavailable']) {
    const next = await (await get(api)).json();
    assert.equal(next.books[0].status, status);
    now += 1001;
  }
});

for (const signal of ['SIGINT', 'SIGTERM'])
  test(`serve shuts down on ${signal}`, { timeout: 10000 }, async (t) => {
    const child = spawn(process.execPath, [
      ...cli,
      'serve',
      '--port',
      '0',
      '--exchanges',
      'kucoin',
    ]);
    t.after(() => {
      if (child.exitCode === null) child.kill();
    });
    const [message] = await once(child.stdout, 'data');
    const base = new URL(String(message).split(' on ')[1]);
    const data = await (await fetch(new URL('/api/heatmap.json', base))).json();
    assert.equal(data.books[0].exchange, 'kucoin');
    child.kill(signal);
    assert.deepEqual(await once(child, 'exit'), [0, null]);
  });
