import { requests } from './mock.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SpotClient as Htx } from '@siebly/htx-api';
import { RestClient as Hyperliquid } from '@siebly/hyperliquid-api';
import { SpotClient as Kraken } from '@siebly/kraken-api';
import { MainClient as Binance } from 'binance';
import { RestClientV3 as Bitget } from 'bitget-api';
import { RestClientV5 as Bybit } from 'bybit-api';
import { CBAdvancedTradeClient as Coinbase } from 'coinbase-api';
import { RestClient as Gate } from 'gateio-api';
import { SpotClient as Kucoin } from 'kucoin-api';
import { RestClient as Okx } from 'okx-api';
import { fetchSnapshot } from '../dist/snapshot.js';

const cases = [
  [
    'gateio',
    Gate,
    'getSpotOrderBook',
    { currency_pair: 'BTC_USDT', limit: 100 },
    'x-gate-channel-id',
  ],
  ['kucoin', Kucoin, 'getOrderBookLevel100', { symbol: 'BTC-USDT' }],
  ['coinbase', Coinbase, 'getPublicProductBook', { product_id: 'BTC-USD', limit: 100 }],
  ['hyperliquid', Hyperliquid, 'getOrderBook', { coin: 'BTC' }],
  ['kraken', Kraken, 'getOrderBook', { pair: 'XBTUSD', count: 100 }],
  ['htx', Htx, 'getMarketDepth', { symbol: 'btcusdt', type: 'step0' }],
  ['binance', Binance, 'getOrderBook', { symbol: 'BTCUSDT', limit: 100 }],
  [
    'bybit',
    Bybit,
    'getOrderbook',
    { category: 'spot', symbol: 'BTCUSDT', limit: 100 },
    'x-referer',
  ],
  ['okx', Okx, 'getOrderBook', { instId: 'BTC-USDT', sz: '100' }],
  [
    'bitget',
    Bitget,
    'getOrderBook',
    { category: 'SPOT', symbol: 'BTCUSDT', limit: '100' },
    'x-channel-api-code',
  ],
];
for (const [exchange, Client, method, params, attribution] of cases) {
  test(`${exchange} sends the unmodified SDK public request`, async (t) => {
    // Establish the wire baseline from a pristine client. Includes every SDK
    // attribution header, query parameter and body field on this public route.
    requests.length = 0;
    await new Client()[method](params);
    const baseline = requests.splice(0);
    assert.ok(baseline.length);
    if (attribution) assert.ok(baseline[0].headers[attribution]);
    const spy = t.mock.method(Client.prototype, method);
    const { books, buckets } = await fetchSnapshot({ exchanges: [exchange] });
    assert.equal(spy.mock.callCount(), 1);
    assert.deepEqual(requests, baseline);
    assert.deepEqual(books[0].bids, [[9999, 2]]);
    assert.deepEqual(books[0].asks, [[10001, 3]]);
    assert.ok(buckets.some((x) => x.bid > 0));
  });
}
test('isolates SDK failures and omits transport errors', async (t) => {
  t.mock.method(Gate.prototype, 'getSpotOrderBook', async () => {
    throw new Error('transport detail');
  });
  const data = await fetchSnapshot();
  assert.equal(data.books.length, 10);
  assert.equal(data.books[0].status, 'unavailable');
  assert.equal(data.books.filter((b) => b.status === 'ok').length, 9);
  assert.ok(!JSON.stringify(data).includes('transport detail'));
});
