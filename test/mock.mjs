import nock from 'nock';
process.env.NO_PROXY = '*';
nock.disableNetConnect();
nock.enableNetConnect('127.0.0.1');

const bids = [['9999', '2']],
  asks = [['10001', '3']];
const book = { bids, asks };
const info = {
  allPerpMetas: [{ universe: [{ name: 'BTC', szDecimals: 5 }] }],
  spotMeta: { universe: [], tokens: [] },
  perpDexs: [null],
  l2Book: {
    coin: 'BTC',
    time: 123,
    levels: [[{ px: '9999', sz: '2', n: 1 }], [{ px: '10001', sz: '3', n: 1 }]],
  },
};
const replies = {
  '/api/v4/spot/order_book': book,
  '/api/v1/market/orderbook/level2_100': { code: '200000', data: book },
  '/api/v3/brokerage/market/product_book': {
    pricebook: { bids: [{ price: '9999', size: '2' }], asks: [{ price: '10001', size: '3' }] },
  },
  '/0/public/Depth': { error: [], result: { XXBTZUSD: book } },
  '/market/depth': { status: 'ok', tick: book },
  '/api/v3/depth': book,
  '/v5/market/orderbook': { retCode: 0, result: { b: bids, a: asks } },
  '/api/v5/market/books': { code: '0', msg: '', data: [book] },
  '/api/v3/market/orderbook': { code: '00000', data: { b: bids, a: asks } },
};

export const requests = [];
function reply(uri, body) {
  const { headers, method } = this.req;
  requests.push({ headers, method, uri, body });
  const response = uri === '/info' ? info[body.type] : replies[uri.split('?')[0]];
  return response ? [200, response] : [404, {}];
}
nock(/https:\/\/.*/)
  .persist()
  .get(/.*/)
  .reply(reply);
nock(/https:\/\/.*/)
  .persist()
  .post(/.*/)
  .reply(reply);
