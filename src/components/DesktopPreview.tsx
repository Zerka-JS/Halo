import { memo, type CSSProperties, type ReactNode } from "react";
import { stripBoxes, scrollTo, type StripCol } from "../lib/strip";
import { themeVars } from "../lib/theme";
import { panelStyle } from "../lib/panel";
import { WallpaperArt } from "../lib/wallpapers";
import type { Settings } from "../lib/settings";

const W = 1600;
/** Pixels d'un écran de 1600 de large → unité relative au conteneur : l'aperçu garde ses proportions à toute taille */
const u = (px: number) => `${(px / 16).toFixed(3)}cqw`;

/** Fenêtre factice */
export function FakeWindow({ x, y, w, h, tint, ring, radius, children }: { x: number; y: number; w: number; h: number; tint: number; ring?: string; radius: number; children?: ReactNode }) {
  return (
    <div className="absolute overflow-hidden transition-[left,top,width,height] duration-300 ease-out"
      style={{ left: u(x), top: u(y), width: u(w), height: u(h), borderRadius: u(radius), background: "var(--surface)", boxShadow: ring ? `0 0 0 ${u(5)} ${ring}` : "0 0 0 1px var(--stroke)" }}>
      <div className="flex items-center" style={{ height: u(46), gap: u(10), padding: `0 ${u(16)}`, background: "var(--surface-2)" }}>
        <span style={{ width: u(110 + tint * 26), height: u(11), borderRadius: 99, background: "var(--text)", opacity: 0.4 }} />
        <span className="ml-auto" style={{ width: u(17), height: u(17), borderRadius: 99, background: "var(--text)", opacity: 0.22 }} />
      </div>
      {children ?? (
        <div style={{ padding: u(22), display: "grid", gap: u(15) }}>
          {[82, 64, 74, 40, 58, 70].slice(0, 3 + (tint % 4)).map((p, i) => (
            <span key={i} style={{ width: `${(p + tint * 7) % 60 + 34}%`, height: u(12), borderRadius: 99, background: i === 0 ? "var(--accent)" : "var(--text)", opacity: i === 0 ? 0.75 : 0.16 }} />
          ))}
        </div>
      )}
    </div>
  );
}

const COLS: StripCol[] = [{ id: 1, w: 0.5 }, { id: 2, w: 0.5 }, { id: 3, w: 1 / 3 }];

/** Mini-bureau fidèle aux réglages donnés : fond, barre, dock, fenêtres pavées ou libres. Sert à l'accueil et aux cartes d'ambiance. */
export default memo(function DesktopPreview({ s, h: H = 900, windows = true, animated = false, className = "", style }: { s: Settings; /** Hauteur du bureau figuré, pour une largeur de 1600 */ h?: number; windows?: boolean; animated?: boolean; className?: string; style?: CSSProperties }) {
  const dark = s.theme !== "light"; // « auto » : l'aperçu montre la version sombre
  const t = s.topbar, d = s.dock, tl = s.tiling;
  const bar = 44, side = d.pos !== "bottom", panel = d.mode === "panel", icon = Math.round(d.size * 1.15);
  const thick = icon + 26, shown = d.on && !d.autohide;
  const inset = shown ? thick + (panel ? 0 : 14) : 0;
  const area = { x: d.pos === "left" ? inset : 0, y: bar, w: W - (side ? inset : 0), h: H - bar - (d.pos === "bottom" ? inset : 0) };
  const rad = tl.corners === "square" ? 0 : tl.corners === "small" ? 8 : 16;
  const ring = tl.ring ? tl.ringColor || "var(--accent)" : undefined;
  const cfg = { ...tl, gap: tl.gap * 1.3 };
  const cols = COLS.map((c) => (c.id === 3 ? c : { ...c, w: tl.width }));
  const view = scrollTo(cols, 1, scrollTo(cols, 0, NaN, null, area.w, cfg), 0, area.w, cfg);
  const pill = (w: number, o = 0.85) => <span style={{ width: u(w), height: u(11), borderRadius: 99, background: "currentColor", opacity: o }} />;
  const dots = Array.from({ length: d.apps ? 7 : 6 }, (_, i) => i);

  return (
    <div aria-hidden className={`halo-theme relative overflow-hidden ${className}`}
      style={{ ...themeVars(s, dark), containerType: "inline-size", aspectRatio: `${W} / ${H}`, color: "var(--text)", background: "#0b0c0d", fontFamily: "var(--font)", ...style } as CSSProperties}>
      <WallpaperArt id={s.wallpaper.id} accent={s.accent} color={s.wallpaper.color} seed={s.wallpaper.seed} animated={animated} preview />
      <div className="absolute inset-0" style={{ background: `rgb(0 0 0 / ${s.wallpaper.dim})` }} />

      {windows && tl.on && stripBoxes(cols, view, area.w, cfg).map((b, i) => (
        <FakeWindow key={b.id} x={area.x + b.x} y={area.y + cfg.gap} w={b.w} h={area.h - 2 * cfg.gap} tint={i + 1} radius={rad} ring={i === 1 ? ring : undefined} />
      ))}
      {windows && !tl.on && <>
        <FakeWindow x={area.x + 170} y={H * 0.15} w={720} h={H * 0.5} tint={1} radius={14} />
        <FakeWindow x={area.x + 560} y={H * 0.27} w={760} h={H * 0.5} tint={3} radius={14} />
      </>}

      <div className="glass absolute inset-x-0 top-0 flex items-center justify-between rounded-none border-x-0 border-t-0" style={{ height: u(bar), padding: `0 ${u(18)}`, backdropFilter: "none", ...panelStyle(t.bg) }}>
        <span className="flex items-center" style={{ gap: u(14) }}>
          {t.menu && <span style={{ width: u(18), height: u(18), borderRadius: u(5), background: "currentColor", opacity: 0.85 }} />}
          {t.activities && pill(82)}
          {t.workspaces !== "none" && tl.on && [0, 1, 2].map((i) => <span key={i} style={{ width: u(i ? 11 : 34), height: u(11), borderRadius: 99, background: i ? "currentColor" : "var(--accent)", opacity: i ? 0.45 : 1 }} />)}
          {t.title && pill(120, 0.5)}
        </span>
        {t.clock && t.clockPos === "center" && <span className="absolute left-1/2 -translate-x-1/2">{pill(120)}</span>}
        <span className="flex items-center" style={{ gap: u(14) }}>
          {[t.network, t.volume, t.battery, t.control].filter(Boolean).map((_, i) => <span key={i} style={{ width: u(14), height: u(14), borderRadius: 99, background: "currentColor", opacity: 0.75 }} />)}
          {t.clock && t.clockPos === "right" && pill(96)}
        </span>
      </div>

      {shown && (
        <div className="glass absolute flex items-center justify-center" style={{
          flexDirection: side ? "column" : "row", gap: u(Math.max(8, d.gap)), backdropFilter: "none",
          ...(side
            ? { [d.pos]: panel ? 0 : u(14), width: u(thick), ...(panel ? { top: u(bar), bottom: 0, justifyContent: "flex-start", paddingTop: u(16), borderRadius: 0, borderWidth: 0 } : { top: "50%", transform: "translateY(-44%)", padding: `${u(14)} 0`, borderRadius: u(d.barRadius) }) }
            : { bottom: panel ? 0 : u(14), height: u(thick), ...(panel ? { left: 0, right: 0, borderRadius: 0, borderWidth: 0 } : { left: "50%", transform: "translateX(-50%)", padding: `0 ${u(16)}`, borderRadius: u(d.barRadius) }) }),
          ...panelStyle(d.bg),
        }}>
          {dots.map((i) => (
            <span key={i} className="relative shrink-0" style={{ width: u(icon), height: u(icon), borderRadius: `${d.iconRadius}%`, marginTop: side && panel && d.apps && !d.appsFirst && i === 6 ? "auto" : undefined, marginBottom: side && panel && i === 6 ? u(16) : undefined,
              background: `linear-gradient(145deg, hsl(${(i * 53 + 18) % 360} 62% 60%), hsl(${(i * 53 + 48) % 360} 58% 42%))` }}>
              {i < 2 && d.indicators && <span className="absolute" style={{ width: u(7), height: u(7), borderRadius: 99, background: d.indicator === "glow" || panel ? "var(--accent)" : "var(--text)", ...(side ? { left: u(-10), top: "50%", transform: "translateY(-50%)" } : { bottom: u(-10), left: "50%", transform: "translateX(-50%)" }) }} />}
            </span>
          ))}
        </div>
      )}
    </div>
  );
});
