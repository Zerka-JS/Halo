// Bande de colonnes défilante, en miniature : mêmes calculs que le moteur Rust (src-tauri/src/wm/layout.rs), pour les aperçus des Réglages.
import type { TilingCfg } from "./settings";

export interface StripCol { id: number; w: number; full?: boolean }
export interface StripBox { id: number; x: number; w: number }

type Cfg = Pick<TilingCfg, "gap" | "peek" | "center" | "centerSingle">;

const colW = (c: StripCol, vw: number, g: number) => Math.max(40, Math.floor((vw - g) * (c.full ? 1 : c.w) - g));

/** Position (sur la bande) et largeur de chaque colonne */
function lay(cols: StripCol[], vw: number, g: number): StripBox[] {
  let x = 0;
  return cols.map((c) => { const w = colW(c, vw, g), b = { id: c.id, x, w }; x += w + g; return b; });
}

const fit = (cur: number, vw: number, x: number, w: number, g: number) => {
  if (vw <= w) return x;
  const pad = Math.min(g, Math.max(0, (vw - w) / 2)), left = x - pad, right = x + w + pad - vw;
  if (Number.isNaN(cur)) return right <= -g ? -g : Math.max(right, -g);
  if (right <= cur && cur <= left) return cur;
  return Math.abs(cur - left) <= Math.abs(cur - right) ? left : right;
};

/** Défilement qui montre la colonne active (`view` : défilement actuel, NaN au départ) */
export function scrollTo(cols: StripCol[], active: number, view: number, from: number | null, width: number, c: Cfg): number {
  if (!cols.length) return NaN;
  const g = c.gap, vw = width - 2 * c.peek, b = lay(cols, vw, g), i = Math.min(active, cols.length - 1), { x, w } = b[i];
  const mid = vw <= w ? x : x - (vw - w) / 2;
  if (cols.length === 1 && c.centerSingle) return mid;
  if (c.center === "always") return mid;
  if (c.center === "overflow" && from !== null && from !== i) {
    const s = b[Math.max(0, Math.min(cols.length - 1, from > i ? i + 1 : i - 1))];
    if ((s.x < x ? x - s.x + w : s.x - x + s.w) + 2 * g > vw) return mid;
  }
  return fit(view, vw, x, w, g);
}

/** Rectangles à l'écran */
export function stripBoxes(cols: StripCol[], view: number, width: number, c: Cfg): StripBox[] {
  const v = Number.isNaN(view) ? -c.gap : view;
  return lay(cols, width - 2 * c.peek, c.gap).map((b) => ({ ...b, x: b.x - v + c.peek }));
}
