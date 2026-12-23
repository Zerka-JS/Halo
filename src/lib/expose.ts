/** Dispose des fenêtres côte à côte, en rangées, aussi grandes que possible sans dépasser la zone (vue d'ensemble sans pavage) */
export interface Box { x: number; y: number; w: number; h: number }

export function expose(sizes: { w: number; h: number }[], W: number, H: number, gap: number, head: number): Box[] {
  const n = sizes.length;
  if (!n || W <= 0 || H <= 0) return [];
  const ratio = sizes.map((s) => Math.min(3, Math.max(0.45, s.w / Math.max(1, s.h))));
  let best = { score: -1, rows: [] as number[][], h: 0 };
  for (let r = 1; r <= Math.min(n, 6); r++) {
    // Rangées de largeur voisine : on coupe quand la somme des proportions dépasse la moyenne
    const mean = ratio.reduce((a, b) => a + b, 0) / r;
    const rows: number[][] = [[]];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (sum + ratio[i] / 2 > mean && rows[rows.length - 1].length && rows.length < r) { rows.push([]); sum = 0; }
      rows[rows.length - 1].push(i); sum += ratio[i];
    }
    const h = Math.min((H - gap * (rows.length - 1)) / rows.length - head,
      ...rows.map((row) => (W - gap * (row.length - 1)) / row.reduce((a, i) => a + ratio[i], 0)), H * 0.62);
    if (h > best.score) best = { score: h, rows, h };
  }
  const out: Box[] = new Array(n);
  const h = Math.max(40, best.h), total = best.rows.length * (h + head) + gap * (best.rows.length - 1);
  let y = Math.max(0, (H - total) / 2);
  for (const row of best.rows) {
    const w = row.reduce((a, i) => a + ratio[i] * h, 0) + gap * (row.length - 1);
    let x = (W - w) / 2;
    for (const i of row) { out[i] = { x, y, w: ratio[i] * h, h: h + head }; x += ratio[i] * h + gap; }
    y += h + head + gap;
  }
  return out;
}

export interface Rect { l: number; t: number; r: number; b: number }

/** Ce qui reste d'un rectangle une fois les autres retirés, en morceaux qui ne se chevauchent pas */
export function cutOut(a: Rect, holes: Rect[]): Rect[] {
  let parts = [a];
  for (const h of holes) {
    parts = parts.flatMap((p) => {
      if (h.l >= p.r || h.r <= p.l || h.t >= p.b || h.b <= p.t) return [p];
      const t = Math.max(p.t, h.t), b = Math.min(p.b, h.b);
      return [
        { l: p.l, t: p.t, r: p.r, b: t }, { l: p.l, t: b, r: p.r, b: p.b },
        { l: p.l, t, r: Math.max(p.l, h.l), b }, { l: Math.min(p.r, h.r), t, r: p.r, b },
      ].filter((x) => x.r - x.l >= 2 && x.b - x.t >= 2);
    });
  }
  return parts;
}
