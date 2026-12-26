import {
  analyze,
  exchanges,
  normalizeBook,
  parseExchanges,
  parseSymbol,
  type Snapshot,
  type Exchange,
  venues,
} from './analytics.js';
import { demoSnapshot } from './demo.js';
import { paint, details, hitTest, rowHeight } from './chart.js';
import { template, logo } from './markup.js';
import styles from './widget.css';

const money = (n: number | null) =>
  n === null
    ? '—'
    : n.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.abs(n) < 1 ? 8 : 2,
      });
const short = (n: number) =>
  n.toLocaleString('en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
    style: 'currency',
    currency: 'USD',
  });
const metric = (name: string, value: string, color = '') =>
  `<div>${name}<strong class="${color}">${value}</strong></div>`;
const rail = (share: number) => `<div class="rail"><i style="width:${share}%"></i></div>`;

class Heatmap extends HTMLElement {
  static observedAttributes = [
    'theme',
    'symbol',
    'exchanges',
    'depth-bps',
    'wall-multiplier',
    'refresh-ms',
    'src',
    'snapshot',
  ];
  private root = this.attachShadow({ mode: 'open' });
  private active = false;
  private timer?: number;
  private ageTimer?: number;
  private request?: AbortController;
  private input?: Snapshot;
  private remote?: Snapshot;
  private data?: Snapshot;
  private failed = false;
  private column = 19;
  private resize = new ResizeObserver(() => this.draw());

  private find<T extends HTMLElement = HTMLElement>(selector: string) {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error('Missing widget element');
    return el;
  }

  constructor() {
    super();
    this.root.innerHTML = `<style>${styles}</style>${template}`;
    const canvas = this.find<HTMLCanvasElement>('canvas');
    this.find('#theme').onclick = () => this.setAttribute('theme', this.light ? 'dark' : 'light');
    this.find('#expand').onclick = async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.requestFullscreen();
    };
    this.find('#expand').hidden = !document.fullscreenEnabled;
    for (const [selector, attr] of [
      ['#asset', 'symbol'],
      ['#threshold', 'wall-multiplier'],
    ]) {
      const select = this.find<HTMLSelectElement>(`${selector} select`);
      select.onchange = () => this.setAttribute(attr, select.value);
    }
    for (const button of this.root.querySelectorAll('.range button')) {
      button.addEventListener('click', () =>
        this.setAttribute('depth-bps', button.textContent ?? '100'),
      );
    }
    this.find('#options').onchange = () => {
      const checked = [...this.root.querySelectorAll<HTMLInputElement>('input:checked')];
      if (checked.length) this.setAttribute('exchanges', checked.map((i) => i.value).join(','));
      else this.render();
    };
    const close = () => (this.find<HTMLDetailsElement>('details').open = false);
    this.root.addEventListener('click', (e) => {
      if (!(e.target as Element).closest('details')) close();
    });
    this.find('details').onkeydown = (e) => {
      if (e.key === 'Escape') close();
    };
    canvas.onpointermove = canvas.onpointerdown = (e) => {
      if (!this.data) return;
      const hit = hitTest(this.data, e.offsetX / canvas.clientWidth, e.offsetY);
      if (!hit) return this.hide();
      this.column = hit.column;
      this.show(e.offsetX, e.offsetY, hit.exchange);
    };
    canvas.onpointerleave = canvas.onblur = () => this.hide();
    canvas.onkeydown = (e) => {
      if (e.key === 'Escape') this.hide();
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.column = Math.max(0, Math.min(39, this.column + (e.key === 'ArrowRight' ? 1 : -1)));
        this.show(((this.column + 0.5) * canvas.clientWidth) / 40, 80);
      }
    };
  }

  private show(x: number, y: number, exchange?: Exchange) {
    if (!this.data) return;
    const canvas = this.find('canvas'),
      tip = this.find('#tip');
    tip.textContent = details(this.data, this.column, exchange);
    tip.hidden = false;
    const width = this.find('.plot').clientWidth;
    const at = x + canvas.offsetLeft;
    tip.style.left = `${Math.max(0, at + tip.offsetWidth + 15 > width ? at - tip.offsetWidth - 12 : at + 12)}px`;
    tip.style.top = `${Math.max(0, Math.min(y, canvas.clientHeight - tip.offsetHeight))}px`;
  }
  private hide() {
    this.find('#tip').hidden = true;
  }
  private get light() {
    return this.getAttribute('theme') === 'light';
  }
  set snapshot(value: Snapshot | undefined) {
    this.input = value;
    this.start();
  }
  get snapshot() {
    return this.data;
  }
  connectedCallback() {
    if (Object.hasOwn(this, 'snapshot')) {
      const initial = Reflect.get(this, 'snapshot');
      Reflect.deleteProperty(this, 'snapshot');
      this.input = initial;
    }
    this.active = true;
    this.resize.observe(this);
    this.start();
  }
  disconnectedCallback() {
    this.active = false;
    this.resize.disconnect();
    this.stop();
  }
  attributeChangedCallback(name: string) {
    if (!this.active) return;
    if (['src', 'refresh-ms', 'snapshot'].includes(name)) this.start();
    else this.render();
  }
  private stop() {
    this.request?.abort();
    window.clearTimeout(this.timer);
    window.clearTimeout(this.ageTimer);
  }
  private start() {
    if (!this.active) return;
    this.stop();
    this.remote = undefined;
    this.failed = false;
    this.render();
    const src = this.getAttribute('src');
    if (
      src &&
      !this.input &&
      !this.hasAttribute('snapshot') &&
      !this.querySelector('script[type="application/json"]')
    )
      void this.load(src);
  }
  private async load(src: string) {
    const controller = new AbortController();
    this.request = controller;
    try {
      const response = await fetch(src, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error();
      const value = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(value.books)) throw new Error();
      this.remote = value;
      this.failed = false;
    } catch {
      if (controller.signal.aborted) return;
      this.failed = true;
    }
    this.render();
    const interval = Number(this.getAttribute('refresh-ms'));
    if (interval > 0 && interval <= 2147483647)
      this.timer = window.setTimeout(() => this.load(src), Math.max(1000, interval));
  }
  private draw() {
    if (this.data) paint(this.find('canvas'), this.data, this.light);
  }

  private render() {
    this.hide();
    const status = this.find('#source');
    const sections = this.root.querySelectorAll('section');
    try {
      const inline =
        this.getAttribute('snapshot') ??
        this.querySelector('script[type="application/json"]')?.textContent;
      const supplied: Snapshot | undefined =
        this.input ?? (inline != null ? JSON.parse(inline) : this.remote);
      const waiting = !supplied && this.getAttribute('src');
      if (waiting) throw new Error();
      const symbol = parseSymbol(this.getAttribute('symbol') ?? supplied?.symbol);
      if (supplied && parseSymbol(supplied.symbol) !== symbol) throw new Error();
      const available = supplied
        ? parseExchanges(supplied.books.map((b) => b.exchange).join(','))
        : exchanges;
      const selected = this.hasAttribute('exchanges')
        ? parseExchanges(this.getAttribute('exchanges') ?? '')
        : available;
      const settings = {
        depthBps: Number(this.getAttribute('depth-bps') ?? supplied?.depthBps ?? 100),
        wallMultiplier: Number(
          this.getAttribute('wall-multiplier') ?? supplied?.wallMultiplier ?? 3,
        ),
      };
      const raw = supplied ?? demoSnapshot(symbol, selected, settings);
      const maxAge = Math.max(30000, 2 * (Number(this.getAttribute('refresh-ms')) || 0));
      const now = Date.now();
      const books = selected.map((exchange) => {
        const item = raw.books.find((b) => b.exchange === exchange);
        const book = normalizeBook(
          exchange,
          item?.bids,
          item?.asks,
          Number(item?.timestamp ?? raw.timestamp),
        );
        if (item?.status === 'unavailable') book.status = 'unavailable';
        const age = now - book.timestamp;
        if (
          book.status === 'ok' &&
          (item?.status === 'stale' || this.failed || (book.timestamp > 0 && age > maxAge))
        )
          book.status = 'stale';
        return book;
      });
      const data = { symbol, books, timestamp: Number(raw.timestamp), ...analyze(books, settings) };
      this.data = data;
      window.clearTimeout(this.ageTimer);
      const nextExpiry = Math.min(
        ...books
          .filter((b) => b.status === 'ok' && b.timestamp > 0)
          .map((b) => b.timestamp + maxAge + 1 - now),
      );
      if (nextExpiry > 0 && nextExpiry <= 2147483647)
        this.ageTimer = window.setTimeout(() => this.render(), nextExpiry);
      for (const section of sections) section.hidden = false;
      status.textContent = this.failed
        ? 'Stale snapshot'
        : !data.timestamp
          ? 'Demo data'
          : this.remote
            ? 'API snapshot'
            : 'Snapshot';
      status.title = data.timestamp
        ? new Date(data.timestamp).toLocaleString()
        : 'Deterministic offline preview';
      this.controls(data, available, !supplied);
      this.summary(data);
      this.draw();
    } catch {
      this.data = undefined;
      status.textContent =
        this.getAttribute('src') && !this.remote && !this.failed
          ? 'Loading…'
          : 'Snapshot unavailable';
      for (const section of sections) section.hidden = true;
    }
  }

  private controls(data: Snapshot, available: Exchange[], demo: boolean) {
    const { symbol, books, depthBps, wallMultiplier } = data;
    this.find('#symbol').textContent = symbol;
    this.find('#coin').textContent = symbol === 'BTC' ? '₿' : symbol === 'ETH' ? '♦' : symbol[0];
    const asset = this.find<HTMLSelectElement>('#asset select');
    asset.disabled = !demo;
    asset.value = symbol;
    this.find('#asset svg').toggleAttribute('hidden', !demo);
    this.find('#count').textContent =
      books.length + (books.length === 1 ? ' exchange' : ' exchanges');
    this.find('#options').innerHTML = available
      .map(
        (key) =>
          `<label><input type="checkbox" value="${key}" ${books.some((b) => b.exchange === key) ? 'checked' : ''}>${logo(key)}${venues[key]}</label>`,
      )
      .join('');
    for (const button of this.root.querySelectorAll('.range button')) {
      button.setAttribute('aria-pressed', String(Number(button.textContent) === depthBps));
    }
    this.find('#threshold strong').textContent = `${wallMultiplier}×`;
    this.find<HTMLSelectElement>('#threshold select').value = String(wallMultiplier);
  }

  private summary(data: Snapshot) {
    const { depth, mid, bestBid, bestAsk, spread, books, walls, cumulative } = data;
    const share = (1 + depth.imbalance) * 50;
    this.find('#stats').innerHTML = [
      metric('Mid-price', money(mid)),
      metric('Best bid', money(bestBid?.price ?? null), 'bid'),
      metric('Best ask', money(bestAsk?.price ?? null), 'ask'),
      metric('Spread', money(spread)),
      `<div class="balance">Depth balance<strong><span class="bid">${share.toFixed(1)}%</span><span class="ask">${(100 - share).toFixed(1)}%</span></strong>${rail(share)}</div>`,
    ].join('');
    for (const [index, quote] of [
      [1, bestBid],
      [2, bestAsk],
    ] as const) {
      if (quote) this.find('#stats').children[index].setAttribute('title', venues[quote.exchange]);
    }
    this.find('#venues').innerHTML = `<small>Exchange</small>${books
      .map(
        ({ exchange, status }) =>
          `<div>${logo(exchange)}${venues[exchange]}${status === 'ok' ? '' : `<em>${status}</em>`}</div>`,
      )
      .join('')}`;
    this.find('#totals').innerHTML = `<small>Total depth</small>${books
      .map(({ exchange, status }) => {
        const amount = data.buckets.reduce(
          (sum, b) => sum + (b.bids[exchange] ?? 0) + (b.asks[exchange] ?? 0),
          0,
        );
        return `<div>${status === 'unavailable' ? '—' : short(amount)}</div>`;
      })
      .join('')}`;
    this.find('.plot').style.setProperty('--row', `${rowHeight}px`);
    this.find('#walls').textContent = `${walls.length} liquidity walls`;
    this.find('#resolution').textContent = `${data.depthBps / 20} bps / bucket`;
    this.find('#ranges').innerHTML = cumulative
      .map(
        ({ bid, ask, bps, imbalance }) =>
          `<div>±${bps} bps<strong><span class="bid">${short(bid)}</span><span class="ask">${short(ask)}</span></strong>${rail((imbalance + 1) * 50)}</div>`,
      )
      .join('');
  }
}
declare global {
  interface HTMLElementTagNameMap {
    'liquidity-heatmap-widget': Heatmap;
  }
}
if (!customElements.get('liquidity-heatmap-widget'))
  customElements.define('liquidity-heatmap-widget', Heatmap);
