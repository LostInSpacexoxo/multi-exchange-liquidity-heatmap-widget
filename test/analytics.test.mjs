import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, normalizeBook, parseExchanges, parseSymbol } from '../dist/analytics.js';

const book = (bids, asks, exchange = 'gateio') => normalizeBook(exchange, bids, asks, 123);

test('filters invalid levels, sorts and preserves a crossed composite spread', () => {
  const a = book(
    [
      [9990, 1],
      ['10002', '2'],
      [10003, 0],
      [Infinity, 2],
    ],
    [[10005, 1]],
  );
  const b = book(
    [[9995, 1]],
    [
      [10001, 1],
      [9998, 1],
    ],
    'kraken',
  );
  const data = analyze([a, b]);
  assert.deepEqual(a.bids, [
    [10002, 2],
    [9990, 1],
  ]);
  assert.equal(data.mid, 10000);
  assert.equal(data.spread, -4);
  assert.equal(data.bestBid.exchange, 'gateio');
  assert.equal(data.bestAsk.exchange, 'kraken');
  assert.equal(data.buckets.find((x) => x.offsetBps === 5).bids.gateio, 20004);
  assert.equal(data.buckets.find((x) => x.offsetBps === -5).asks.kraken, 9998);
});

test('sums venue cells and counts exact boundaries independently of display range', () => {
  const a = book(
    [
      [9999, 1],
      [9995, 2],
      [9990, 1],
      [9975, 1],
      [9950, 1],
      [9900, 1],
      [9899, 10],
    ],
    [[10001, 1]],
  );
  const b = book([[9999, 1]], [[10002, 1]], 'bybit');
  const data = analyze([a, b], { depthBps: 50 });
  const bid = 9999 * 2 + 9995 * 2 + 9990;
  assert.deepEqual(
    data.cumulative.map((x) => x.bid),
    [bid, bid + 9975, bid + 9975 + 9950, bid + 9975 + 9950 + 9900],
  );
  assert.equal(data.depth.bid, data.cumulative[2].bid);
  assert.equal(data.depth.ask, 20003);
  assert.equal(data.depth.imbalance, (data.depth.bid - 20003) / (data.depth.bid + 20003));
  const cell = analyze([a, b]).buckets.find((x) => x.offsetBps === -5);
  assert.deepEqual(cell.bids, { gateio: 9999 + 9995 * 2, bybit: 9999 });
  assert.equal(cell.bid, cell.bids.gateio + cell.bids.bybit);
});

test('walls include equality with a multiple of the median populated cell', () => {
  const a = book(
    [
      [9999, 30 / 9999],
      [9991, 10 / 9991],
      [9989, 10 / 9989],
    ],
    [
      [10001, 10 / 10001],
      [10009, 30 / 10009],
    ],
  );
  const data = analyze([a], { wallMultiplier: 3 });
  assert.equal(data.medianBucketNotional, 10);
  assert.deepEqual(
    data.walls.map((w) => [w.side, w.offsetBps]),
    [
      ['bid', -5],
      ['ask', 10],
    ],
  );
  assert.equal(analyze([a], { wallMultiplier: 4 }).walls.length, 0);
});

test('missing sides, invalid settings and unknown venues', () => {
  const a = book([], [[100, 1]]);
  assert.equal(a.status, 'unavailable');
  assert.equal(analyze([a]).mid, null);
  assert.equal(analyze([]).depth.imbalance, 0);
  assert.deepEqual(parseExchanges('Kraken, bybit,kraken'), ['kraken', 'bybit']);
  assert.throws(() => parseExchanges('unknown'));
  assert.throws(() => parseSymbol('BTC/USD'));
  assert.throws(() => analyze([], { wallMultiplier: 0 }));
  assert.throws(() => analyze([], { depthBps: Infinity }));
});
