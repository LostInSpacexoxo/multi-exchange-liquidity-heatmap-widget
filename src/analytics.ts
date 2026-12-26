export const venues = {
  gateio: 'Gate.io',
  kucoin: 'KuCoin',
  coinbase: 'Coinbase',
  hyperliquid: 'Hyperliquid',
  kraken: 'Kraken',
  htx: 'HTX',
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  bitget: 'Bitget',
} as const;
export type Exchange = keyof typeof venues;
export const exchanges = Object.keys(venues) as Exchange[];
export type Side = 'bid' | 'ask';
export type Level = [price: number, size: number];
export interface Book {
  exchange: Exchange;
  bids: Level[];
  asks: Level[];
  timestamp: number;
  status: 'ok' | 'stale' | 'unavailable';
}
export interface Settings {
  depthBps?: number;
  wallMultiplier?: number;
}
export interface Bucket {
  offsetBps: number;
  bid: number;
  ask: number;
  bids: Partial<Record<Exchange, number>>;
  asks: Partial<Record<Exchange, number>>;
}
export interface Wall {
  exchange: Exchange;
  side: Side;
  offsetBps: number;
  notional: number;
}

export function parseSymbol(value = 'BTC') {
  const symbol = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,20}$/.test(symbol)) throw new Error('Expected a base symbol such as BTC');
  return symbol;
}

export function parseExchanges(value = exchanges.join(',')): Exchange[] {
  return [
    ...new Set(
      value.split(',').map((name) => {
        const key = name.trim().toLowerCase();
        if (!Object.hasOwn(venues, key))
          throw new Error(`Expected exchanges from ${exchanges.join(', ')}`);
        return key as Exchange;
      }),
    ),
  ];
}

function levels(rows: unknown, direction: number): Level[] {
  const result: Level[] = [];
  if (!Array.isArray(rows)) return result;
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [price, size] = row
      .slice(0, 2)
      .map((v) => (typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN));
    if (price > 0 && size > 0 && Number.isFinite(price * size)) result.push([price, size]);
  }
  return result.sort(([a], [b]) => direction * (a - b));
}

export function normalizeBook(
  exchange: Exchange,
  rawBids: unknown,
  rawAsks: unknown,
  timestamp: number,
): Book {
  const bids = levels(rawBids, -1);
  const asks = levels(rawAsks, 1);
  const status = bids.length && asks.length ? 'ok' : 'unavailable';
  return { exchange, bids, asks, timestamp, status };
}

function totals(bps: number) {
  return { bps, bid: 0, ask: 0, imbalance: 0 };
}

export function analyze(books: Book[], { depthBps = 100, wallMultiplier = 3 }: Settings = {}) {
  if (
    !Number.isInteger(depthBps) ||
    depthBps < 1 ||
    depthBps > 10000 ||
    !Number.isFinite(wallMultiplier) ||
    wallMultiplier <= 0
  )
    throw new Error('Invalid depth or wall multiplier');
  type Quote = { price: number; exchange: Exchange };
  let bestBid: Quote | null = null;
  let bestAsk: Quote | null = null;
  const active = books.filter((b) => b.status !== 'unavailable' && b.bids.length && b.asks.length);
  for (const { exchange, bids, asks } of active) {
    if (!bestBid || bids[0][0] > bestBid.price) bestBid = { exchange, price: bids[0][0] };
    if (!bestAsk || asks[0][0] < bestAsk.price) bestAsk = { exchange, price: asks[0][0] };
  }
  const mid = bestBid && bestAsk ? (bestBid.price + bestAsk.price) / 2 : null;
  const spread = bestBid && bestAsk ? bestAsk.price - bestBid.price : null;
  const cumulative = [10, 25, 50, 100].map(totals);
  const depth = totals(depthBps);
  const ranges = [...cumulative, depth];
  const half = 20;
  const step = depthBps / half;
  const buckets = Array.from(
    { length: half * 2 },
    (_, i): Bucket => ({
      offsetBps: (i - half + (i >= half ? 1 : 0)) * step,
      bids: {},
      asks: {},
      bid: 0,
      ask: 0,
    }),
  );
  // Keep the side independent of the signed offset for crossed venue quotes.
  if (mid)
    for (const book of active) {
      for (const side of ['bid', 'ask'] as const) {
        const key = side === 'bid' ? 'bids' : 'asks';
        for (const [price, size] of book[key]) {
          const notional = price * size;
          const distance = (Math.abs(price - mid) / mid) * 10000;
          // Allow sub-nanobasis-point rounding at inclusive outer edges.
          for (const range of ranges) if (distance <= range.bps + 1e-9) range[side] += notional;
          if (distance > depthBps + 1e-9) continue;
          const index = Math.max(1, Math.ceil((distance - 1e-9) / step));
          const left = price < mid || (price === mid && side === 'bid');
          const bucket = buckets[left ? half - index : half + index - 1];
          bucket[side] += notional;
          bucket[key][book.exchange] = (bucket[key][book.exchange] ?? 0) + notional;
        }
      }
    }
  for (const range of ranges) {
    const { bid, ask } = range;
    range.imbalance = bid + ask ? (bid - ask) / (bid + ask) : 0;
  }
  const cells: Wall[] = [];
  for (const bucket of buckets)
    for (const { exchange } of active) {
      for (const side of ['bid', 'ask'] as const) {
        const notional = (side === 'bid' ? bucket.bids : bucket.asks)[exchange];
        if (notional) cells.push({ exchange, side, offsetBps: bucket.offsetBps, notional });
      }
    }
  const sorted = cells.map((c) => c.notional).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const medianBucketNotional =
    sorted.length % 2
      ? sorted[middle]
      : sorted.length
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : 0;
  const walls = cells.filter(
    (c) => c.notional * (1 + Number.EPSILON) >= medianBucketNotional * wallMultiplier,
  );
  return {
    bestBid,
    bestAsk,
    mid,
    spread,
    depthBps,
    wallMultiplier,
    depth,
    cumulative,
    buckets,
    medianBucketNotional,
    walls,
  };
}

export type Snapshot = ReturnType<typeof analyze> & {
  symbol: string;
  timestamp: number;
  books: Book[];
};
