import { useEffect, useReducer, useRef } from "react";
import { Maximize2, Plus, X } from "lucide-react";
import { scrollTo, stripBoxes, type StripCol } from "../lib/strip";
import { useSettings, type Settings } from "../lib/settings";
import { WallpaperArt } from "../lib/wallpapers";
import { FakeWindow } from "./DesktopPreview";

const W = 1600, H = 620;
interface St { cols: StripCol[]; active: number; view: number; next: number }
type Act = { t: "focus" | "move"; d: number } | { t: "pick"; i: number } | { t: "add"; w: number } | { t: "close" } | { t: "full" } | { t: "width"; presets: number[] } | { t: "fit" };

/** Bande de colonnes jouable : reproduit le défilement du vrai pavage avec les réglages en cours */
function reducer(cfg: Settings["tiling"]) {
  return (s: St, a: Act): St => {
    const go = (cols: StripCol[], active: number, from: number | null, view = s.view, next = s.next): St =>
      ({ cols, active, next, view: scrollTo(cols, active, view, from, W, cfg) });
    const n = s.cols.length, i = s.active;
    switch (a.t) {
      case "focus": { const j = Math.max(0, Math.min(n - 1, i + a.d)); return j === i ? s : go(s.cols, j, i); }
      case "pick": return a.i === i ? s : go(s.cols, a.i, i);
      case "move": { const j = i + a.d; if (j < 0 || j >= n) return s; const c = [...s.cols]; [c[i], c[j]] = [c[j], c[i]]; return go(c, j, i); }
      case "add": { if (n >= 9) return s; const at = n ? i + 1 : 0; return go([...s.cols.slice(0, at), { id: s.next, w: a.w }, ...s.cols.slice(at)], at, i, s.view, s.next + 1); }
      case "close": { if (!n) return s; const c = s.cols.filter((_, k) => k !== i); return go(c, Math.max(0, Math.min(i, c.length - 1)), null); }
      case "full": return go(s.cols.map((c, k) => (k === i ? { ...c, full: !c.full } : c)), i, null);
      case "width": {
        const p = a.presets;
        return go(s.cols.map((c, k) => (k === i ? { ...c, full: false, w: p.find((v) => v > (c.full ? 1 : c.w) + 0.005) ?? p[0] } : c)), i, null);
      }
      case "fit": return go(s.cols, i, null);
    }
  };
}

const NAMES = ["Terminal", "Navigateur", "Éditeur", "Fichiers", "Musique", "Notes", "Messages"];

export default function TilingDemo() {
  const cfg = useSettings((s) => s.tiling);
  const accent = useSettings((s) => s.accent);
  const wp = useSettings((s) => s.wallpaper);
  const [st, act] = useReducer(reducer(cfg), null, () => {
    const cols: StripCol[] = [{ id: 1, w: cfg.width }, { id: 2, w: cfg.width }, { id: 3, w: cfg.width }];
    return { cols, active: 1, next: 4, view: scrollTo(cols, 1, scrollTo(cols, 0, NaN, null, W, cfg), 0, W, cfg) };
  });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { act({ t: "fit" }); }, [cfg.gap, cfg.peek, cfg.center, cfg.centerSingle]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const k = e.key.toLowerCase();
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") act({ t: e.ctrlKey ? "move" : "focus", d: e.key === "ArrowLeft" ? -1 : 1 });
    else if (k === "r" && !e.ctrlKey) act({ t: "width", presets: cfg.presets });
    else if (k === "f" && !e.ctrlKey) act({ t: "full" });
    else if (k === "n" || k === "t" || e.key === "+") act({ t: "add", w: cfg.width });
    else if (k === "q" || e.key === "Delete") act({ t: "close" });
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  const boxes = stripBoxes(st.cols, st.view, W, cfg);
  const rad = cfg.corners === "square" ? 0 : cfg.corners === "small" ? 9 : 18;
  const btn = "halo-press flex items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[12px] font-medium";

  return (
    <div className="st-card mb-7">
      <div ref={box} tabIndex={0} role="application" aria-label="Essai du pavage : flèches pour changer de colonne, Ctrl et flèches pour déplacer, R largeur, F pleine largeur, N nouvelle fenêtre, Q fermer"
        onKeyDown={onKey} onClick={() => box.current?.focus({ preventScroll: true })}
        onWheel={(e) => { if (e.shiftKey || Math.abs(e.deltaX) > 20) act({ t: "focus", d: (e.deltaX || e.deltaY) > 0 ? 1 : -1 }); }}
        className="relative overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]" style={{ containerType: "inline-size", aspectRatio: `${W} / ${H}` }}>
        <WallpaperArt id={wp.id} accent={accent} color={wp.color} seed={wp.seed} animated={false} preview />
        <div className="absolute inset-0" style={{ background: `rgb(0 0 0 / ${wp.dim})` }} />
        {boxes.map((b, i) => (
          <div key={b.id} onMouseDown={() => act({ t: "pick", i })}>
            <FakeWindow x={b.x} y={cfg.gap} w={b.w} h={H - 2 * cfg.gap} tint={b.id % 6} radius={rad} ring={i === st.active && cfg.ring ? cfg.ringColor || "var(--accent)" : undefined}>
              <div className="flex h-[80%] flex-col items-center justify-center gap-1 text-center">
                <span className="font-semibold" style={{ fontSize: "2.1cqw" }}>{NAMES[(b.id - 1) % NAMES.length]}</span>
                <span className="tabular-nums mono-dim" style={{ fontSize: "1.35cqw" }}>{st.cols[i].full ? "Pleine largeur" : `${Math.round(st.cols[i].w * 100)} %`}</span>
              </div>
            </FakeWindow>
          </div>
        ))}
        {!st.cols.length && <div className="absolute inset-0 flex items-center justify-center text-[13px] font-medium text-white/80">Espace vide : ajoute une fenêtre</div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <span className="px-1 text-[12px] mono-dim">Essaie : clique ici, puis ← → · Ctrl + ← → · R · F · N · Q</span>
        <span className="flex gap-1.5">
          <button type="button" className={btn} style={{ background: "var(--surface-3)" }} onClick={() => act({ t: "add", w: cfg.width })}><Plus size={13} />Fenêtre</button>
          <button type="button" className={btn} style={{ background: "var(--surface-3)" }} onClick={() => act({ t: "width", presets: cfg.presets })}><Maximize2 size={12} />Largeur</button>
          <button type="button" className={btn} style={{ background: "var(--surface-3)" }} onClick={() => act({ t: "close" })}><X size={13} />Fermer</button>
        </span>
      </div>
    </div>
  );
}
