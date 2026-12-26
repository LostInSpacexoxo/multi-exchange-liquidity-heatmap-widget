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
import {
  analyze,
  type Exchange,
  exchanges,
  normalizeBook,
  parseSymbol,
  parseExchanges,
  type Settings,
  type Snapshot,
} from './analytics.js';

export interface SnapshotOptions extends Settings {
  symbol?: string;
  exchanges?: Exchange[];
}

export function selection(options: SnapshotOptions) {
  const symbol = parseSymbol(options.symbol);
  const selected = parseExchanges((options.exchanges ?? exchanges).join(','));
  return { symbol, selected };
}

// Keep SDK metadata caches (in particular Hyperliquid's asset map) across refreshes.
export function createSnapshotReader(signal?: AbortSignal) {
  const network = { timeout: 10000, signal };
  const gate = new Gate({}, network);
  const kucoin = new Kucoin({}, network);
  const coinbase = new Coinbase({}, network);
  const hyper = new Hyperliquid({}, network);
  const kraken = new Kraken({}, network);
  const htx = new Htx({}, network);
  const binance = new Binance({}, network);
  const bybit = new Bybit({}, network);
  const okx = new Okx({}, network);
  const bitget = new Bitget({}, network);

  async function read(exchange: Exchange, base: string) {
    const symbol = `${base}USDT`;
    switch (exchange) {
      case 'gateio':
        return gate.getSpotOrderBook({ currency_pair: `${base}_USDT`, limit: 100 });
      case 'kucoin':
        return (await kucoin.getOrderBookLevel100({ symbol: `${base}-USDT` })).data;
      case 'coinbase': {
        const { pricebook } = await coinbase.getPublicProductBook({
          product_id: `${base}-USD`,
          limit: 100,
        });
        const tuple = ({ price, size }: { price: string; size: string }) => [price, size];
        return { bids: pricebook.bids.map(tuple), asks: pricebook.asks.map(tuple) };
      }
      case 'hyperliquid': {
        const { levels } = await hyper.getOrderBook({ coin: base });
        const [bids, asks] = levels.map((rows) => rows.map(({ px, sz }) => [px, sz]));
        return { bids, asks };
      }
      case 'kraken': {
        const pair = `${base === 'BTC' ? 'XBT' : base}USD`;
        const { result } = await kraken.getOrderBook({ pair, count: 100 });
        return Object.values(result)[0];
      }
      case 'htx':
        return (await htx.getMarketDepth({ symbol: symbol.toLowerCase(), type: 'step0' })).tick;
      case 'binance':
        return binance.getOrderBook({ symbol, limit: 100 });
      case 'bybit': {
        const { result } = await bybit.getOrderbook({ category: 'spot', symbol, limit: 100 });
        return { bids: result.b, asks: result.a };
      }
      case 'okx':
        return (await okx.getOrderBook({ instId: `${base}-USDT`, sz: '100' }))[0];
      case 'bitget': {
        const { data } = await bitget.getOrderBook({ category: 'SPOT', symbol, limit: '100' });
        return { bids: data.b, asks: data.a };
      }
    }
  }

  return async function snapshot(options: SnapshotOptions = {}): Promise<Snapshot> {
    const { symbol, selected } = selection(options);
    const books = await Promise.all(
      selected.map(async (exchange) => {
        try {
          const { bids, asks } = await read(exchange, symbol);
          return normalizeBook(exchange, bids, asks, Date.now());
        } catch {
          // SDK errors can include transport internals. Expose only venue status.
          return normalizeBook(exchange, [], [], Date.now());
        }
      }),
    );
    return { symbol, books, timestamp: Date.now(), ...analyze(books, options) };
  };
}

export const fetchSnapshot = createSnapshotReader();
