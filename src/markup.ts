import type { Exchange } from './analytics.js';

const logos: Record<Exchange, string> = {
  gateio:
    '<path fill="#2981ff" d="M22 10H12v4h5a6 6 0 1 1-5-8h4V2h-4a10 10 0 1 0 10 10Z"/><path fill="#10d8a1" d="M17 2h5v5h-5z"/>',
  kucoin:
    '<path stroke="#29d3ac" stroke-width="3" fill="none" d="M4 3v18m15-17-3-2L5 12l11 10 3-2M3 12l9-8m-9 8 9 8"/><circle fill="#29d3ac" cx="15" cy="12" r="2"/>',
  coinbase:
    '<circle cx="12" cy="12" r="11" fill="#326bff"/><path fill="white" d="M19 11a7 7 0 1 0 0 2h-4a3 3 0 1 1 0-2Z"/>',
  hyperliquid:
    '<path fill="#6ce8cd" d="M1 12C2 4 6 3 9 8S14 10 16 6Q21 0 23 11C24 19 18 23 15 17S10 14 8 18 0 21 1 12"/>',
  kraken:
    '<path fill="#9d74ff" d="M2 19V11a10 10 0 0 1 20 0v8a1.6 1.6 0 0 1-3.2 0v-4a1.2 1.2 0 0 0-2.4 0v4a1.6 1.6 0 0 1-3.2 0v-4a1.2 1.2 0 0 0-2.4 0v4a1.6 1.6 0 0 1-3.2 0v-4a1.2 1.2 0 0 0-2.4 0v4A1.6 1.6 0 0 1 2 19"/>',
  htx: '<path fill="#398aff" d="M12 0C14 9-5 14 10 23 6 16 24 11 12 0"/><path fill="#70cfff" d="M19 10C18 15 9 19 13 23 22 21 23 16 19 10"/>',
  binance:
    '<path fill="#f3ba2f" d="M12 0 19 7 16 10 12 6 8 10 5 7ZM0 12l3-3 3 3-3 3zm9 0 3-3 3 3-3 3zm9 0 3-3 3 3-3 3zM5 17l3-3 4 4 4-4 3 3-7 7Z"/>',
  bybit:
    '<path fill="currentColor" fill-rule="evenodd" d="M2 5h7q8 0 5 7 5 8-4 8H2Zm4 3v3h4q3-1 0-3Zm0 6v3h5q3-1 0-3Z"/><path fill="#ffae16" d="M18 2h4v15h-4z"/>',
  okx: '<path fill="currentColor" d="M1 1h7v7H1zm15 0h7v7h-7zM8.5 8.5h7v7h-7zM1 16h7v7H1zm15 0h7v7h-7z"/>',
  bitget:
    '<path fill="#22d5e9" d="M0 10 9 1h6L9 7h15L12 19H6l8-8H0Zm24 4-9 9H9l6-6H0l12-12h6l-8 8h14Z"/>',
};

export function logo(exchange: Exchange) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${logos[exchange]}</svg>`;
}

function icon(path: string) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
const down = icon('m6 9 6 6 6-6');
const sun = icon(
  'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
);
const moon = icon('M21 13A9 9 0 1 1 11 3a8 8 0 0 0 10 10');
const expand = icon('M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5');
const layers = icon('m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5');
export const template = `
<header>
  <div class="brand"><svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
    <rect x="1" y="12" width="4.5" height="9" rx="2"/><rect x="7.5" y="6" width="4.5" height="20" rx="2"/>
    <rect x="14" y="1" width="4.5" height="30" rx="2"/><rect x="20.5" y="9" width="4.5" height="18" rx="2"/><rect x="27" y="5" width="4.5" height="13" rx="2"/>
  </svg>Liquidity Heatmap</div>
  <small id="source" role="status"></small>
  <button id="theme" title="Switch theme" aria-label="Switch theme">${sun}${moon}</button>
  <button id="expand" title="Toggle fullscreen" aria-label="Toggle fullscreen">${expand}</button>
</header>
<section>
  <div class="toolbar">
    <label id="asset"><b id="coin"></b><strong id="symbol"></strong><span>/ USD</span>${down}
      <select aria-label="Demo symbol"><option>BTC</option><option>ETH</option><option>SOL</option></select>
    </label>
    <details><summary>${layers}<span id="count"></span>${down}</summary><div id="options"></div></details>
    <div class="range" role="group" aria-label="Depth in basis points">
      <button>50</button><button>100</button><button>200</button><span>bps</span>
    </div>
    <label id="threshold">Walls <strong></strong>${down}
      <select aria-label="Wall multiplier"><option value="2">2× median</option><option value="3">3× median</option><option value="4">4× median</option><option value="5">5× median</option><option value="6">6× median</option></select>
    </label>
  </div>
  <div id="stats"></div>
  <div class="plot">
    <div id="venues"></div>
    <canvas tabindex="0" aria-label="Venue depth in price buckets. Use arrow keys for details."></canvas>
    <div id="totals"></div>
    <div id="tip" role="tooltip" hidden></div>
  </div>
  <div class="legend">
    <span>Bid depth <i></i></span><span>Ask depth <i></i></span>
    <span><b>◇</b> <span id="walls"></span></span><span id="resolution"></span>
  </div>
</section>
<section class="summary">
  <h2>Cumulative depth</h2>
  <div id="ranges"></div>
</section>
`;
