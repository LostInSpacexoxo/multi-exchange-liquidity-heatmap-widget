# multi-exchange-liquidity-heatmap-widget

```sh
npm install multi-exchange-liquidity-heatmap-widget
npx liquidity-heatmap snapshot --demo
npx liquidity-heatmap serve --symbol BTC --port 8080
```

Open [the local demo](http://127.0.0.1:8080/demo/index.html) for a live view. Node 20+ is required for the CLI and server. The browser only needs the bundled script. Version 0.1.0 uses read-only public order books, with no account, API keys, telemetry or runtime CDN.

To install from GitHub before the npm release, use the repository with npm build scripts enabled.

```sh
npm install github:LostInSpacexoxo/multi-exchange-liquidity-heatmap-widget
npx liquidity-heatmap --help
```

## Embed

Copy the installed assets to a static site's public directory, keeping the relative paths.

```sh
mkdir -p public/dist public/demo
cp node_modules/multi-exchange-liquidity-heatmap-widget/dist/widget.js public/dist/
cp node_modules/multi-exchange-liquidity-heatmap-widget/demo/index.html public/demo/
```

With `public` as the site root, this complete example runs offline using deterministic books.

```html
<script defer src="/dist/widget.js"></script>
<liquidity-heatmap-widget
  symbol="BTC" theme="dark" exchanges="gateio,coinbase,kraken,binance"
  depth-bps="100" wall-multiplier="3">
</liquidity-heatmap-widget>
```

For a standalone iframe, embed the static demo. The same path on the CLI server automatically loads its live JSON endpoint.

```html
<iframe src="/demo/index.html" title="Order book liquidity"
  width="100%" height="1040" style="border:0" allowfullscreen></iframe>
```

To display a saved file, serve the snapshot as public JSON and reference it by URL. To poll the CLI server from a local page, use `src="http://127.0.0.1:8080/api/heatmap.json" refresh-ms="5000"`. Use HTTPS for feeds on HTTPS sites.

```html
<script defer src="/dist/widget.js"></script>
<liquidity-heatmap-widget src="/snapshot.json" theme="light"></liquidity-heatmap-widget>
```

For inline data, set the element's `.snapshot` property to the parsed CLI or library result. A JSON string in the `snapshot` attribute or a child `<script type="application/json">` also works. Inline data takes precedence over `src`. Use the complete snapshot including `books`, so changing the controls can recompute the midpoint and walls.

```js
const widget = document.querySelector('liquidity-heatmap-widget');
widget.snapshot = JSON.parse(snapshotText);
```

| Attribute | Default | Meaning |
| --- | --- | --- |
| `symbol` | BTC or source symbol | Base asset. An explicit symbol must match the supplied snapshot. |
| `exchanges` | All available | Comma-separated IDs from the table below |
| `theme` | dark | dark or light |
| `src` | Offline demo | Public snapshot URL, fetched without credentials |
| `refresh-ms` | Once | Positive polling interval, minimum 1000 ms |
| `depth-bps` | 100 or source setting | Half-width in basis points, integer 1–10000 |
| `wall-multiplier` | 3 or source setting | Positive multiple of median cell notional |

The Shadow DOM canvas shows aggregate bucket heights above venue rows. Brighter cells have more depth. Outlined cells are walls. Hover, tap or focus the canvas and use the arrow keys to inspect bucket totals and venue amounts. Escape closes the tooltip. Use the exchange selector, depth buttons and wall threshold to explore the same books locally.

## CLI

```sh
npx liquidity-heatmap snapshot
npx liquidity-heatmap snapshot --symbol ETH --exchanges coinbase,kraken,okx --json
npx liquidity-heatmap snapshot --symbol BTC --out public/snapshot.json
npx liquidity-heatmap serve --symbol BTC --exchanges bybit,binance,bitget --port 8080 --refresh-ms 5000
```

Actual output from `npx liquidity-heatmap snapshot --demo` using the bundled fixture

```text
BTC  |  10/10 venues  |  25 walls
Mid 67432.5000  Bid 67431.2862 (Gate.io)  Ask 67433.7138 (Binance)  Spread 2.4276
±10 bps  Bid $7980012.74  Ask $7364112.37  Imbalance 4.01%
±25 bps  Bid $22326791.81  Ask $17591019.67  Imbalance 11.86%
±50 bps  Bid $45118470.80  Ask $34567539.94  Imbalance 13.24%
±100 bps  Bid $75329772.23  Ask $64068132.74  Imbalance 8.08%
```

Live results vary by region, market availability and time. A failed venue is marked unavailable. With no usable venues, the snapshot command exits nonzero after printing its result.

The server binds to loopback. It serves `/`, `/demo/index.html`, `/dist/widget.js` and `/api/heatmap.json`. GET and HEAD are read-only, with CORS enabled for public data. The first JSON request starts a fetch. Concurrent requests share it and subsequent requests reuse the result for the refresh interval (default 5000 ms, minimum 1000 ms). SIGINT and SIGTERM close the server.

After a failed venue refresh, its last successful book contributes for one stale cycle. A second failure marks it unavailable and excludes it. The widget also flags books older than 30 seconds or twice the polling interval, whichever is longer. If a URL refresh fails, the last displayed snapshot stays visible with a stale warning.

## Library and calculations

```js
import { fetchSnapshot, analyze } from 'multi-exchange-liquidity-heatmap-widget';

const snapshot = await fetchSnapshot({
  symbol: 'BTC',
  exchanges: ['hyperliquid', 'kraken', 'htx'],
});
const view = analyze(snapshot.books, { depthBps: 50, wallMultiplier: 4 });
console.log(view.bestBid, view.bestAsk, view.depth.imbalance, view.walls);
```

The `/analytics` export is pure and free of exchange dependencies. `normalizeBook(exchange, bids, asks, timestamp)` accepts price/size tuples, filters invalid levels, and sorts bids descending and asks ascending. Timestamps are local receipt times in milliseconds since epoch. Demo timestamps are zero.

- Mid is the average of the highest bid and lowest ask. Spread is best ask minus best bid and can be negative across venues. A basis point is 0.01% of mid.
- Each half of the band has 20 equal buckets. Signed offsets label inclusive outer edges. A level at mid goes into its side's nearest bucket. Crossed quotes retain their actual side.
- Depth sums price times base size. A wall is a venue-side cell at or above the multiplier times the median of populated cells in the displayed band.
- Imbalance is `(bid − ask) / (bid + ask)`, zero for empty depth. The balance bar shows side shares. Cumulative totals use individual levels within ±10, ±25, ±50 and ±100 bps regardless of display width.
- USD and USDT are treated at parity. The composite combines spot and Hyperliquid perpetual books sampled at different times. Public endpoints return limited levels, so totals measure the returned depth and can undercount wider bands. No FX, fees or execution costs are modeled.

## Exchange SDKs

The Node layer uses the Siebly SDKs for typed responses, unified client setup and common transport conventions. The SDKs also provide WebSocket reconnects for streaming applications. This widget polls REST snapshots. SDK broker, referral and channel settings are preserved. Public reads do not trigger trades, signatures or approvals.

| Exchange ID | Market | npm | GitHub |
| --- | --- | --- | --- |
| `gateio` | Gate.io USDT | [gateio-api](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) |
| `kucoin` | KuCoin USDT | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) |
| `coinbase` | Coinbase USD | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) |
| `hyperliquid` | Hyperliquid perpetual | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) |
| `kraken` | Kraken USD | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) |
| `htx` | HTX USDT | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) |
| `binance` | Binance USDT | [binance](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) |
| `bybit` | Bybit USDT | [bybit-api](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) |
| `okx` | OKX USDT | [okx-api](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) |
| `bitget` | Bitget USDT | [bitget-api](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) |

The Hyperliquid SDK discloses referral code `SIEBLY` and a 0.1% builder-fee approval limit for trading. Neither applies to the widget's public book reads.

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run build
npm test
npm run verify:package
```

Open `demo/index.html` after building for a fully local preview. The offline tests intercept real SDK transports and compare outgoing requests with default clients. Package verification uses npm and tar to check the archive and install it in a temporary directory.

Only in an environment authorized for live public endpoints, run `RUN_LIVE_TESTS=1 npm run test:live`. Without explicit opt-in the command exits nonzero. The live test requires two-sided books from all ten exchanges.

[MIT license](LICENSE)
