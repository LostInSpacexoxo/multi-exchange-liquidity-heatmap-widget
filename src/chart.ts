import { type Snapshot, venues, type Exchange } from './analytics.js';

export const rowHeight = 32;
const top = 76;
const bid = [13, 218, 162],
  ask = [255, 79, 107];

export function heatColor(value: number, side: 'bid' | 'ask', light: boolean) {
  const color = side === 'bid' ? bid : ask;
  const background = light ? [237, 241, 245] : [23, 29, 38];
  const opacity = Math.min(1, value);
  return `rgb(${color.map((c, i) => Math.round(c * opacity + background[i] * (1 - opacity))).join(',')})`;
}

export function paint(canvas: HTMLCanvasElement, data: Snapshot, light: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { books, buckets, medianBucketNotional, depthBps, walls } = data;
  const width = canvas.clientWidth;
  const height = top + books.length * rowHeight + 30;
  const pixel = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixel);
  canvas.height = Math.round(height * pixel);
  canvas.style.height = `${height}px`;
  ctx.scale(pixel, pixel);
  const step = width / buckets.length;
  const gap = step < 10 ? 1 : 2;
  const baseline = top - 7;
  const peak = Math.max(1, ...buckets.map((b) => b.bid + b.ask));
  const edge = light ? '#364154' : '#e6edf7';
  const dim = light ? '#576375' : '#94a0b2';
  const wallKeys = new Set(walls.map((w) => [w.exchange, w.side, w.offsetBps].join('/')));
  ctx.fillStyle = light ? '#dce3ed' : '#2b323e';
  ctx.fillRect(0, baseline, width, 1);
  const rect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  for (const [i, bucket] of buckets.entries()) {
    const x = i * step + gap / 2;
    const w = step - gap;
    if (w <= 0) continue;
    let base = baseline - 1;
    for (const side of ['bid', 'ask'] as const) {
      const size = (bucket[side] / peak) * (baseline - 7);
      if (!size) continue;
      base -= size;
      const gradient = ctx.createLinearGradient(0, base, 0, baseline);
      gradient.addColorStop(0, heatColor(0.94, side, light));
      gradient.addColorStop(1, heatColor(0.36, side, light));
      ctx.fillStyle = gradient;
      rect(x, base, w, size, size < 4 ? 0 : 2);
    }
    for (const [j, { exchange }] of books.entries()) {
      const y = top + j * rowHeight + 1.5;
      const h = rowHeight - 3;
      const b = bucket.bids[exchange] ?? 0,
        a = bucket.asks[exchange] ?? 0;
      ctx.fillStyle = heatColor(0, 'bid', light);
      rect(x, y, w, h, 2);
      for (const side of ['bid', 'ask'] as const) {
        const value = side === 'bid' ? b : a;
        if (!value) continue;
        const split = b && a ? h / 2 : h;
        const start = side === 'bid' ? y : y + h - split;
        const wall = wallKeys.has([exchange, side, bucket.offsetBps].join('/'));
        ctx.fillStyle = heatColor(
          wall ? 1 : Math.min(0.87, 0.03 + value / (medianBucketNotional * 2.7)),
          side,
          light,
        );
        rect(x, start, w, split, 2);
        if (wall) {
          ctx.strokeStyle = light ? '#232c3a' : '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (w >= 9) {
            ctx.save();
            ctx.translate(x + w / 2, start + split / 2);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#fff';
            ctx.fillRect(-2.5, -2.5, 5, 5);
            ctx.restore();
          }
        }
      }
    }
  }
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height - 26);
  ctx.stroke();
  ctx.font = '11px ui-monospace, monospace';
  const ticks = width < 300 ? 2 : width < 580 ? 4 : 8;
  for (let i = 0; i <= ticks; i++) {
    const offset = depthBps * ((2 * i) / ticks - 1);
    ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center';
    ctx.fillStyle = offset === 0 ? edge : dim;
    const label = offset === 0 ? 'Mid' : (offset > 0 ? '+' : '') + offset;
    ctx.fillText(label, (width * i) / ticks, height - 8);
  }
}

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
export function details(data: Snapshot, column: number, selected?: Exchange) {
  const bucket = data.buckets[column];
  const offset = bucket.offsetBps;
  const inner = offset - (Math.sign(offset) * data.depthBps) / 20;
  const bounds = [offset, inner].sort((a, b) => a - b).map((n) => Number(n.toFixed(3)));
  const lines = [
    `${bounds[0]} to ${bounds[1]} bps`,
    `Total  ${dollars.format(bucket.bid + bucket.ask)}`,
  ];
  for (const { exchange } of data.books) {
    const amounts = [];
    for (const side of ['bid', 'ask'] as const) {
      const value = (side === 'bid' ? bucket.bids : bucket.asks)[exchange];
      if (!value) continue;
      const wall = data.walls.some(
        (w) => w.offsetBps === offset && w.exchange === exchange && w.side === side,
      );
      amounts.push(`${side} ${dollars.format(value)}${wall ? ' ◆' : ''}`);
    }
    if (amounts.length || exchange === selected)
      lines.push(
        `${exchange === selected ? '› ' : '  '}${venues[exchange]}  ${amounts.join('  ') || '—'}`,
      );
  }
  return lines.join('\n');
}

export function hitTest(data: Snapshot, x: number, y: number) {
  const column = Math.floor(x * data.buckets.length);
  if (column < 0 || column >= data.buckets.length || y >= top + rowHeight * data.books.length)
    return;
  return { column, exchange: data.books[Math.floor((y - top) / rowHeight)]?.exchange };
}
