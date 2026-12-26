import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { demoSnapshot } from '../dist/index.js';

const bundle = await readFile('dist/widget.js', 'utf8');
const html = await readFile('demo/index.html', 'utf8');

function mount(t) {
  const { window } = new JSDOM(html, { runScripts: 'outside-only' });
  t.after(() => window.close());
  let fills = 0;
  window.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  const context = new Proxy(
    {
      fill() {
        fills++;
      },
      createLinearGradient: () => ({ addColorStop() {} }),
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  Object.defineProperty(window.HTMLCanvasElement.prototype, 'clientWidth', { value: 800 });
  window.HTMLCanvasElement.prototype.getContext = () => context;
  window.eval(bundle);
  const el = window.document.querySelector('liquidity-heatmap-widget');
  return { el, window, root: el.shadowRoot, fills: () => fills };
}

test('standalone offline script paints a deterministic interactive Shadow DOM canvas', (t) => {
  assert.doesNotMatch(bundle, /\b(?:require|import)\s*\(|https?:\/\/|node:|axios|@siebly/);
  const { el, window, root, fills } = mount(t);
  window.eval(bundle);
  assert.ok(fills() > 400);
  assert.equal(root.querySelector('#source').textContent, 'Demo data');
  assert.equal(el.snapshot.mid, demoSnapshot().mid);
  root.querySelector('#theme').click();
  assert.equal(el.getAttribute('theme'), 'light');
  root.querySelector('.range button').click();
  assert.equal(el.snapshot.depthBps, 50);
  root.querySelector('#options input').click();
  assert.equal(el.snapshot.books.length, 9);
  el.setAttribute('wall-multiplier', '100');
  assert.equal(el.snapshot.walls.length, 0);
  el.setAttribute('symbol', 'ETH');
  assert.equal(el.snapshot.symbol, 'ETH');
  const canvas = root.querySelector('canvas');
  canvas.onpointermove({ offsetX: 200, offsetY: 100 });
  assert.match(root.querySelector('#tip').textContent, /Total.*\$[\s\S]*KuCoin/);
  canvas.onpointerleave();
  assert.ok(root.querySelector('#tip').hidden);
});

test('inline data recomputes venue selection, shows stale and unavailable badges', (t) => {
  const { el, root } = mount(t);
  const data = demoSnapshot('SOL', ['htx', 'kraken']);
  data.books[0].status = 'stale';
  el.setAttribute('snapshot', JSON.stringify(data));
  el.setAttribute('exchanges', 'htx,binance');
  assert.equal(el.snapshot.symbol, 'SOL');
  assert.match(root.querySelector('#venues').textContent, /stale.*unavailable/);
  el.snapshot = demoSnapshot('ETH', ['binance']);
  assert.equal(el.snapshot.symbol, 'ETH');
  el.setAttribute('symbol', 'BTC');
  assert.equal(el.snapshot, undefined);
});

test('URL refresh retains the last snapshot on error, cleans up and never substitutes demo data', async (t) => {
  const { el, root, window } = mount(t);
  let poll;
  window.setTimeout = (fn) => {
    poll = fn;
    return 7;
  };
  window.clearTimeout = (id) => {
    if (id === 7) poll = undefined;
  };
  const data = demoSnapshot('ETH', ['bybit']);
  data.timestamp = Date.now();
  let first = true;
  window.fetch = async (url, options) => {
    assert.equal(url, '/api/heatmap.json');
    assert.equal(options.credentials, 'omit');
    if (!first) throw new Error();
    first = false;
    return { ok: true, json: async () => data };
  };
  el.setAttribute('refresh-ms', '5000');
  el.setAttribute('src', '/api/heatmap.json');
  assert.equal(el.snapshot, undefined);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(el.snapshot.symbol, 'ETH');
  await poll();
  assert.equal(el.snapshot.books[0].status, 'stale');
  el.remove();
  assert.equal(poll, undefined);
  window.document.body.append(el);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(root.querySelector('#source').textContent, /unavailable/);
});
