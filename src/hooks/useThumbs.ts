import { useEffect, type RefObject } from "react";
import { call } from "../lib/tauri";
import { cutOut, type Rect } from "../lib/expose";

/** Images en direct des fenêtres, posées par Windows sur les éléments « data-thumb="id" » de la zone. `sig` change avec la disposition :
 *  on suit alors le mouvement jusqu'à ce qu'il s'arrête.
 *  Windows les dessine toujours par-dessus la page : on y découpe la place de ce qui est devant (fenêtre au-dessus, étiquette « data-over »).
 *  `data-crop` : part de la hauteur de la fenêtre cachée par le bandeau de titre. */
export function useThumbs(root: RefObject<HTMLElement>, on: boolean, sig: string) {
  useEffect(() => {
    const el = root.current;
    if (!el || !on) { call("overview_thumbs", { items: [] }); return; }
    const speed = Number(getComputedStyle(document.documentElement).getPropertyValue("--speed")) || 1;
    const until = performance.now() + 360 / Math.min(1, speed) + 200;
    let last = "", raf = 0, busy = false;
    const box = (n: Element, grow = 0): Rect => { const r = n.getBoundingClientRect(); return { l: r.left - grow, t: r.top - grow, r: r.right + grow, b: r.bottom + grow }; };
    const step = () => {
      raf = 0;
      const clip = box(el), k = devicePixelRatio;
      const over = [...el.querySelectorAll("[data-over]")].map((n) => box(n, 2));
      // Du fond vers le devant : chaque fenêtre cède la place à celles qui la recouvrent
      const cards = [...el.querySelectorAll<HTMLElement>("[data-win]")].map((n, i) => ({ n, i, z: Number(n.style.zIndex) || 0 })).sort((a, b) => a.z - b.z || a.i - b.i);
      const front = cards.map((c) => box(c.n, 3));
      const items: { id: number; x: number; y: number; w: number; h: number; crop: number[] }[] = [];
      cards.forEach(({ n }, i) => {
        const th = n.querySelector<HTMLElement>("[data-thumb]");
        if (!th) return;
        const r = box(th), w = r.r - r.l, h = r.b - r.t, top = Number(th.dataset.crop || 0);
        const seen: Rect = { l: Math.max(r.l, clip.l), t: Math.max(r.t, clip.t), r: Math.min(r.r, clip.r), b: Math.min(r.b, clip.b) };
        if (w < 6 || h < 6 || seen.r - seen.l < 6 || seen.b - seen.t < 6) return;
        for (const p of cutOut(seen, [...front.slice(i + 1), ...over])) {
          const x = Math.round(p.l * k), y = Math.round(p.t * k);
          items.push({ id: Number(th.dataset.thumb), x, y, w: Math.round(p.r * k) - x, h: Math.round(p.b * k) - y,
            crop: [(p.l - r.l) / w, top + ((p.t - r.t) / h) * (1 - top), (p.r - r.l) / w, top + ((p.b - r.t) / h) * (1 - top)].map((v) => Math.round(v * 1e4) / 1e4) });
        }
      });
      const s = JSON.stringify(items);
      if (s !== last && !busy) { last = s; busy = true; call<boolean>("overview_thumbs", { items }).then((ok) => { busy = false; if (ok === false) last = ""; }); }
      const now = performance.now();
      if (now < until || (s !== last && now < until + 1500)) raf = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [root, on, sig]);
  // En quittant la vue : plus aucune image à l'écran
  useEffect(() => () => { call("overview_thumbs", { items: [] }); }, []);
}
