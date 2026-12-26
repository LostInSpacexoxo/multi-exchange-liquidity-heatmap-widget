import {
  analyze,
  exchanges,
  normalizeBook,
  parseSymbol,
  type Settings,
  type Snapshot,
} from './analytics.js';

export function demoSnapshot(
  base = 'BTC',
  selected = exchanges,
  settings: Settings = {},
): Snapshot {
  const symbol = parseSymbol(base);
  const mid =
    symbol === 'BTC' ? 67432.5 : symbol === 'ETH' ? 3512.4 : symbol === 'SOL' ? 149.85 : 100;
  const books = selected.map((exchange) => {
    const row = exchanges.indexOf(exchange);
    let seed = 137 + row * 501 + symbol.charCodeAt(0);
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    function side(sign: number) {
      return Array.from({ length: 80 }, (_, i) => {
        const offset =
          i === 0 ? 0.18 + ((row + (sign === 1 ? 4 : 0)) % 10) * 0.024 : i * 2.5 + random() * 2;
        const price = mid * (1 + (sign * offset) / 10000);
        const liquidity = (1.45 - (0.8 * i) / 80) * (0.25 + random() ** 2 * 1.7);
        const wall = random() < 0.024 || (i === 6 + row && row % 3 === 0);
        const notional =
          125000 *
          (0.78 + 0.05 * row) *
          (wall ? 6 + random() * 10 : liquidity) *
          (sign === 1 ? 0.93 : 1.07);
        return [price, notional / price];
      });
    }
    return normalizeBook(exchange, side(-1), side(1), 0);
  });
  return { symbol, books, timestamp: 0, ...analyze(books, settings) };
}
