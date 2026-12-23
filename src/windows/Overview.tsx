import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AppWindow, Columns3, Globe, Grip, Keyboard, Layers, Search as SearchIcon, X } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Kbd, KeyCombo } from "../components/ui";
import { useExeIcons, useRunningApps } from "../hooks/useRunningApps";
import { useStartApps, type StartApp } from "../hooks/useStartApps";
import { useThumbs } from "../hooks/useThumbs";
import { keysOf, WM_GROUPS } from "../lib/actions";
import { expose } from "../lib/expose";
import { bumpUsage, norm, readUsage, score } from "../lib/search";
import { getSettings, useSettings, webSearchUrl } from "../lib/settings";
import { SHORTCUTS } from "../lib/shortcuts";
import { call, on } from "../lib/tauri";
import { WallpaperArt } from "../lib/wallpapers";
import { toggleTiling, useWm, wmAction, type WmSpace } from "../lib/wm";

type Mode = "overview" | "apps" | "keys";
/** Envoyé par Rust à l'ouverture ; null à la fermeture */
interface Open { mode: Mode; /** place d'un dock flottant posé sur la vue : gauche, droite, bas */ pad: [number, number, number] }
interface Win { id: number; title: string; exe: string; path: string }

const HEAD = 26; // bandeau de titre au-dessus de chaque miniature
const hide = () => call("hide_overview");
/** Ferme la vue, puis agit : le moteur rend alors le focus à la bonne fenêtre */
const leave = (action: string) => { hide(); wmAction(action); };
const run = (target: string) => { bumpUsage(target); hide(); call("launch", { target }); };

export default function Overview() {
  const [o, setO] = useState<(Open & { at: number }) | null>(null);
  const [mode, setMode] = useState<Mode>("overview");
  const start = useStartApps();
  const { reload } = start;
  useEffect(() => on<Open | null>("halo-overview", (p) => {
    setO(p ? { ...p, at: Date.now() } : null);
    if (p) { setMode(p.mode); reload(); }
  }), [reload]);
  if (!o) return null;
  return <View key={o.at} pad={o.pad} mode={mode} setMode={setMode} start={start} />;
}

/** Fond d'écran en miniature, immobile. Une vidéo ou un fond sonore n'est pas rejoué dans chaque carte. */
function Paper({ still = true }: { still?: boolean }) {
  const wp = useSettings((s) => s.wallpaper);
  const accent = useSettings((s) => s.accent);
  return <WallpaperArt id={still && /^(vid|aud):/.test(wp.id) ? "graphite" : wp.id} accent={accent} color={wp.color} seed={wp.seed} animated={false} preview />;
}

/** Fond d'écran flouté, immobile : la vue d'ensemble recouvre tout ce qu'il y a derrière */
function Backdrop() {
  const dim = useSettings((s) => s.overview.dim);
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden" style={{ background: "#0b0c0d" }}>
      <div className="absolute" style={{ inset: -60, filter: "blur(28px) saturate(1.15)" }}><Paper still={false} /></div>
      <div className="absolute inset-0" style={{ background: `rgb(0 0 0 / ${0.18 + dim * 0.8})` }} />
    </div>
  );
}

function View({ pad, mode, setMode, start }: { pad: Open["pad"]; mode: Mode; setMode: (m: Mode) => void; start: ReturnType<typeof useStartApps> }) {
  const wm = useWm();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const keys = useRef<(e: React.KeyboardEvent) => boolean>(() => false);
  useEffect(() => {
    const f = () => input.current?.focus();
    f();
    const a = setTimeout(f, 60), b = setTimeout(f, 220);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [mode]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); if (q) setQ(""); else hide(); return; }
    if (keys.current(e)) e.preventDefault();
  };
  const searching = norm(q) !== "";
  const tab = (m: Mode, icon: ReactNode, label: string) => (
    <button type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setQ(""); }} className="ov-tab" data-on={mode === m || undefined}>{icon}{label}</button>
  );

  return (
    <main className="ov halo-theme relative flex h-full w-full flex-col overflow-hidden" style={{ paddingLeft: pad[0], paddingRight: pad[1], paddingBottom: pad[2] }} onKeyDown={onKey} onMouseDown={(e) => { if ((e.target as HTMLElement).dataset.bg !== undefined) hide(); }}>
      <Backdrop />
      <header className="relative z-20 flex shrink-0 items-center px-5 pb-3 pt-5" data-bg="">
        <div role="tablist" aria-label="Affichage" className="flex flex-1 gap-1" data-bg="">
          {tab("overview", <Layers size={14} />, wm?.on ? "Espaces" : "Fenêtres")}{tab("apps", <Grip size={14} />, "Applications")}{tab("keys", <Keyboard size={14} />, "Raccourcis")}
        </div>
        <label className="ov-search">
          <SearchIcon size={16} className="shrink-0 opacity-60" aria-hidden />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} autoComplete="off" aria-label="Rechercher" placeholder={mode === "keys" ? "Chercher un raccourci" : "Tape pour rechercher"}
            className="min-w-0 flex-1 select-text bg-transparent text-[14px] outline-none placeholder:text-white/55" />
          {q && <button type="button" aria-label="Effacer" onClick={() => setQ("")} className="rounded-full p-0.5 hover:bg-white/15"><X size={14} /></button>}
        </label>
        <div className="flex flex-1 justify-end" data-bg=""><button type="button" aria-label="Fermer la vue d'ensemble" title="Fermer (Échap)" onClick={hide} className="ov-tab"><X size={15} /></button></div>
      </header>
      <section className="ov-in relative z-10 min-h-0 flex-1" key={mode + searching}>
        {mode === "keys" ? <Keys q={norm(q)} />
          : searching ? <Results q={q} start={start} bind={keys} />
          : mode === "apps" ? <Apps start={start} bind={keys} />
          : wm?.on && wm.outs.length ? <Spaces bind={keys} /> : <Windows bind={keys} />}
      </section>
    </main>
  );
}

type Bind = React.MutableRefObject<(e: React.KeyboardEvent) => boolean>;

/** Élément voisin dans la direction d'une flèche, d'après la position réelle à l'écran */
function neighbour(root: HTMLElement | null, attr: string, from: string, key: string): string | null {
  if (!root) return null;
  const all = [...root.querySelectorAll<HTMLElement>(`[${attr}]`)].map((n) => ({ id: n.getAttribute(attr)!, r: n.getBoundingClientRect() }));
  const cur = all.find((a) => a.id === from);
  if (!cur) return all[0]?.id ?? null;
  const c = { x: cur.r.x + cur.r.width / 2, y: cur.r.y + cur.r.height / 2 };
  let best: string | null = null, min = Infinity;
  for (const a of all) {
    if (a.id === from) continue;
    const dx = a.r.x + a.r.width / 2 - c.x, dy = a.r.y + a.r.height / 2 - c.y;
    const [main, cross] = key === "ArrowLeft" ? [-dx, dy] : key === "ArrowRight" ? [dx, dy] : key === "ArrowUp" ? [-dy, dx] : [dy, dx];
    if (main < 6) continue;
    // Gauche / droite : rester sur la même rangée si possible
    const d = main + Math.abs(cross) * (key === "ArrowLeft" || key === "ArrowRight" ? 3 : 1.4);
    if (d < min) { min = d; best = a.id; }
  }
  return best;
}
const isArrow = (k: string) => k.startsWith("Arrow");

// ───────────── Une fenêtre ─────────────
function Card({ w, icon, box, selected, moving, crop = 0, onOpen, onHover, onDown }: {
  w: Win; icon?: string; box: CSSProperties; selected: boolean; moving?: boolean; /** part de la hauteur couverte par le bandeau */ crop?: number;
  onOpen: () => void; onHover: () => void; onDown?: (e: React.PointerEvent) => void;
}) {
  return (
    <div data-win={w.id} className="ov-win group" data-on={selected || undefined} data-moving={moving || undefined} style={box}
      onMouseMove={onHover} onPointerDown={onDown} onClick={onOpen} onAuxClick={(e) => { if (e.button === 1) wmAction("close:" + w.id); }}>
      <div className="ov-head" style={{ height: HEAD }}>
        <AppIcon name={w.exe || w.title} src={icon} size={16} />
        <span className="min-w-0 flex-1 truncate">{w.title}</span>
        <button type="button" aria-label={`Fermer ${w.title}`} title="Fermer" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); wmAction("close:" + w.id); }} className="ov-close"><X size={12} /></button>
      </div>
      <div data-thumb={w.id} data-crop={crop} className="ov-body"><AppIcon name={w.exe || w.title} src={icon} size={44} /></div>
    </div>
  );
}

/** Fenêtres réduites, en bas : un clic les rappelle */
function Minimised({ wins, icons }: { wins: Win[]; icons: Record<string, string> }) {
  if (!wins.length) return null;
  return (
    <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center gap-2 px-6" data-bg="">
      {wins.slice(0, 8).map((w) => (
        <button key={w.id} type="button" onClick={() => leave("focus:" + w.id)} title={w.title} data-over className="ov-chip"><AppIcon name={w.exe} src={icons[w.path]} size={18} /><span className="max-w-40 truncate">{w.title}</span></button>
      ))}
    </div>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [s, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const f = () => set({ w: el.clientWidth, h: el.clientHeight });
    f();
    const ro = new ResizeObserver(f);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, s] as const;
}

// ───────────── Espaces de travail (pavage actif) ─────────────
interface Drag { id: number; dx: number; dy: number; /** point de la fenêtre tenu par la souris */ ox: number; oy: number; /** où elle tomberait */ to: { n: number; at: number; x: number } | null }

function Spaces({ bind }: { bind: Bind }) {
  const wm = useWm()!;
  const thumbs = useSettings((s) => s.overview.thumbs);
  const [root, size] = useSize();
  const [outI, setOut] = useState(() => Math.max(0, wm.outs.findIndex((x) => x.active)));
  const out = wm.outs[Math.min(outI, wm.outs.length - 1)];
  const oi = wm.outs.indexOf(out);
  const [viewKey, setView] = useState(() => out.spaces.find((s) => s.active)?.key ?? 0);
  const found = out.spaces.findIndex((s) => s.key === viewKey);
  const view = found >= 0 ? found : Math.max(0, out.spaces.findIndex((s) => s.active));
  const space = out.spaces[view];
  const [sel, setSel] = useState(() => wm.focus?.id ?? 0);
  const [pan, setPan] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const moved = useRef(false), wheel = useRef({ at: 0, sum: 0 });
  const icons = useExeIcons(useMemo(() => [...new Set([...out.spaces.flatMap((s) => s.wins.map((w) => w.path)), ...wm.mins.map((w) => w.path)])], [out, wm.mins]));

  // Une carte par espace, à l'échelle de l'écran ; les colonnes hors champ dépassent sur les côtés
  const k = Math.min((size.h * 0.6) / out.h, (size.w * 0.62) / out.w) || 0.1;
  const cw = out.w * k, ch = out.h * k, gap = Math.max(22, ch * 0.09);
  const left = (size.w - cw) / 2;
  const top = (i: number) => (size.h - ch) / 2 + (i - view) * (ch + gap) - (wm.mins.length ? 14 : 0);
  const current = space.wins.some((w) => w.id === sel) ? sel : space.focus;

  const go = useCallback((n: number) => {
    const s = out.spaces[n];
    if (!s) return;
    setView(s.key); setSel(s.focus); setPan(0);
  }, [out]);
  // La fenêtre choisie reste entière à l'écran quand la bande est longue
  useEffect(() => {
    const w = space.wins.find((x) => x.id === current);
    if (!w || !size.w) return;
    setPan((p) => {
      const l = left + w.x * k + p, r = l + w.w * k;
      return l < 24 ? p + 24 - l : r > size.w - 24 ? p - (r - size.w + 24) : p;
    });
  }, [current, space, k, left, size.w]);

  bind.current = (e) => {
    if (e.key === "Enter") { leave(current ? "focus:" + current : `goto:${oi}:${view}`); return true; }
    if (e.key === "Delete" && current) { wmAction("close:" + current); return true; }
    if (e.key === "PageDown" || e.key === "PageUp") { go(view + (e.key === "PageDown" ? 1 : -1)); return true; }
    if (!isArrow(e.key)) return false;
    const scope = root.current?.querySelector<HTMLElement>(`[data-space="${space.key}"]`) ?? null;
    const id = current ? neighbour(scope, "data-win", String(current), e.key) : null;
    if (id) setSel(Number(id));
    else if (e.key === "ArrowDown") go(view + 1);
    else if (e.key === "ArrowUp") go(view - 1);
    return true;
  };
  const onWheel = (e: React.WheelEvent) => {
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { setPan((p) => p - (e.deltaX || e.deltaY)); return; }
    const now = Date.now(), w = wheel.current;
    w.sum = now - w.at > 300 ? e.deltaY : w.sum + e.deltaY; // pavé tactile : beaucoup de petits crans
    const step = Math.abs(w.sum) >= 60 && now - w.at > 60;
    w.at = now;
    if (step) { w.sum = 0; go(view + Math.sign(e.deltaY)); }
  };

  /** Espace et rang de colonne sous la souris */
  const drop = (x: number, y: number, id: number): Drag["to"] => {
    const r = root.current!.getBoundingClientRect(), px = x - r.left, py = y - r.top;
    const n = out.spaces.findIndex((_, i) => py >= top(i) - gap / 2 && py < top(i) + ch + gap / 2);
    if (n < 0) return null;
    const p = n === view ? pan : 0;
    const cols = [...new Map(out.spaces[n].wins.filter((w) => !w.float && w.id !== id).map((w) => [w.x, w])).values()].sort((a, b) => a.x - b.x);
    const at = cols.filter((c) => left + p + (c.x + c.w / 2) * k < px).length;
    const half = Math.max(3, (getSettings().tiling.gap * k) / 2); // milieu de l'espacement
    const edge = !cols.length ? cw / 2 : at === 0 ? cols[0].x * k - half : (cols[at - 1].x + cols[at - 1].w) * k + half;
    return { n, at, x: edge + p };
  };
  const down = (id: number) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY, r0 = e.currentTarget.getBoundingClientRect(), ox = x0 - r0.left, oy = y0 - r0.top;
    moved.current = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved.current && Math.hypot(dx, dy) < 7) return;
      moved.current = true;
      setDrag({ id, dx, dy, ox, oy, to: drop(ev.clientX, ev.clientY, id) });
    };
    const up = (ev: PointerEvent) => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      setDrag(null);
      if (!moved.current || ev.type === "pointercancel") return;
      const t = drop(ev.clientX, ev.clientY, id);
      if (t) { setSel(id); wmAction(`send:${id}:${oi}:${t.n}:${t.at}`); }
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };

  const sig = JSON.stringify([view, pan, size, oi, drag && [drag.id, drag.dx, drag.dy], out.spaces.map((s) => s.wins.map((w) => [w.id, w.x, w.y, w.w, w.h]))]);
  useThumbs(root, thumbs, sig);

  const card = (s: WmSpace, i: number) => (
    <div key={s.key} data-space={s.key} className="ov-space" data-on={i === view || undefined} data-drop={drag?.to?.n === i || undefined}
      style={{ left, width: cw, height: ch, transform: `translateY(${top(i)}px)` }} onClick={() => { if (!moved.current) leave(`goto:${oi}:${i}`); }}>
      <div className="ov-paper"><Paper /></div>
      <span data-over className="ov-num">{s.n}{!s.wins.length && <small>vide</small>}</span>
      {s.wins.map((w) => {
        const d = drag?.id === w.id ? drag : null;
        const h = Math.max(HEAD + 8, w.h * k), p = i === view ? pan : 0;
        return (
          <Card key={w.id} w={w} icon={icons[w.path]} selected={i === view && w.id === current} moving={!!d} crop={HEAD / h}
            box={{ left: w.x * k + p, top: w.y * k, width: w.w * k, height: h, zIndex: d ? 40 : w.float ? 3 : 1, transform: d ? `translate(${d.dx}px, ${d.dy}px) scale(.5)` : undefined, transformOrigin: d ? `${d.ox}px ${d.oy}px` : undefined }}
            onDown={down(w.id)} onHover={() => { if (i === view && !drag) setSel(w.id); }} onOpen={() => { if (!moved.current) leave("focus:" + w.id); }} />
        );
      })}
      {drag?.to?.n === i && <i aria-hidden data-over className="ov-mark" style={{ left: drag.to.x }} />}
    </div>
  );

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden" onWheel={onWheel} data-bg="" onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); moved.current = false; } }}>
      {size.h > 0 && out.spaces.map(card)}
      <Minimised wins={wm.mins} icons={icons} />
      {wm.outs.length > 1 && (
        <div role="tablist" aria-label="Écran" className="absolute bottom-3 right-5 z-20 flex gap-1">
          {wm.outs.map((x, i) => <button key={x.name} type="button" role="tab" aria-selected={i === oi} data-over className="ov-tab" data-on={i === oi || undefined} onClick={() => { setOut(i); setView(x.spaces.find((s) => s.active)?.key ?? 0); setPan(0); }}>Écran {i + 1}</button>)}
        </div>
      )}
    </div>
  );
}

// ───────────── Toutes les fenêtres (sans pavage) ─────────────
function Windows({ bind }: { bind: Bind }) {
  const wm = useWm();
  const thumbs = useSettings((s) => s.overview.thumbs);
  const all = useRunningApps(1500);
  const icons = useExeIcons(useMemo(() => [...new Set(all.map((a) => a.path))], [all]));
  const [root, size] = useSize();
  const wins = useMemo(() => all.filter((a) => !a.min).map((a) => ({ ...a, exe: a.name })), [all]);
  const mins = useMemo(() => all.filter((a) => a.min).map((a) => ({ ...a, exe: a.name })), [all]);
  const [sel, setSel] = useState(() => wm?.focus?.id ?? 0);
  const current = wins.some((w) => w.id === sel) ? sel : wins[0]?.id ?? 0;
  const boxes = useMemo(() => expose(wins, size.w - 80, size.h - (mins.length ? 96 : 60), 26, HEAD), [wins, mins.length, size]);
  useThumbs(root, thumbs, JSON.stringify(boxes.map((b, i) => [wins[i].id, b])));
  bind.current = (e) => {
    if (e.key === "Enter") { if (current) leave("focus:" + current); return true; }
    if (e.key === "Delete" && current) { wmAction("close:" + current); return true; }
    if (!isArrow(e.key)) return false;
    const id = neighbour(root.current, "data-win", String(current), e.key);
    if (id) setSel(Number(id));
    return true;
  };
  return (
    <div ref={root} className="absolute inset-0 overflow-hidden" data-bg="">
      {!wins.length && <Empty icon={<AppWindow size={30} />} text="Aucune fenêtre ouverte" hint="Tape le nom d'une application pour la lancer." />}
      {boxes.map((b, i) => <Card key={wins[i].id} w={wins[i]} icon={icons[wins[i].path]} selected={wins[i].id === current}
        box={{ left: 40 + b.x, top: 8 + b.y, width: b.w, height: b.h }} onHover={() => setSel(wins[i].id)} onOpen={() => leave("focus:" + wins[i].id)} />)}
      <Minimised wins={mins} icons={icons} />
      {wm?.supported && !mins.length && (
        <div className="absolute inset-x-0 bottom-4 z-20 flex justify-center" data-bg="">
          <button type="button" onClick={toggleTiling} data-over className="ov-chip"><Columns3 size={15} />Activer le pavage pour avoir des colonnes et des espaces de travail</button>
        </div>
      )}
    </div>
  );
}

function Empty({ icon, text, hint }: { icon: ReactNode; text: string; hint?: string }) {
  return <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80"><span className="opacity-60">{icon}</span><p className="text-[15px] font-semibold">{text}</p>{hint && <p className="text-[13px] opacity-70">{hint}</p>}</div>;
}

// ───────────── Applications ─────────────
function AppTile({ a, id = a.target, icon, on: sel, onHover }: { a: StartApp; id?: string; icon?: string; on: boolean; onHover: () => void }) {
  return (
    <button type="button" data-app={id} data-on={sel || undefined} onMouseMove={onHover} onClick={() => run(a.target)} title={a.name} className="ov-app">
      <AppIcon name={a.name} src={icon} size={60} /><span className="line-clamp-2">{a.name}</span>
    </button>
  );
}

/** Choix au clavier dans une grille d'applications */
function useGrid(bind: Bind, first: string | undefined, open: (id: string) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const cur = sel ?? first ?? "";
  useEffect(() => { setSel(null); }, [first]);
  bind.current = (e) => {
    if (e.key === "Enter") { if (cur) open(cur); return true; }
    const key = e.key === "Tab" ? (e.shiftKey ? "ArrowLeft" : "ArrowRight") : e.key;
    if (!isArrow(key)) return false;
    // Dans le texte tapé, gauche et droite restent au curseur tant que rien n'a été choisi au clavier
    const id = neighbour(root.current, "data-app", cur, key);
    if (id) { setSel(id); requestAnimationFrame(() => root.current?.querySelector(`[data-app="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" })); }
    return true;
  };
  return { root, cur, setSel };
}

function Apps({ start, bind }: { start: ReturnType<typeof useStartApps>; bind: Bind }) {
  const { apps, icons } = start;
  const remember = useSettings((s) => s.search.remember);
  const often = useMemo(() => {
    const u = remember ? readUsage() : {};
    return (apps ?? []).filter((a) => u[a.target]).sort((a, b) => u[b.target] - u[a.target]).slice(0, 8);
  }, [apps, remember]);
  // « Fréquentes » reprend des applications de la liste : leur identifiant est préfixé pour rester unique
  const { root, cur, setSel } = useGrid(bind, often.length ? "*" + often[0].target : apps?.[0]?.target, (id) => run(id.replace(/^\*/, "")));
  const tile = (a: StartApp, id: string) => <AppTile key={id} a={a} id={id} icon={icons[a.target]} on={id === cur} onHover={() => setSel(id)} />;
  if (apps && !apps.length) return <Empty icon={<Grip size={30} />} text="Aucune application trouvée" hint="La liste vient du menu Démarrer de Windows." />;
  return (
    <div ref={root} className="scroll-y absolute inset-0 px-[6vw] pb-10" data-bg="">
      {!apps && <Empty icon={<Grip size={30} />} text="Chargement des applications…" />}
      {often.length > 0 && <><h2 className="ov-title">Fréquentes</h2><div className="ov-grid">{often.map((a) => tile(a, "*" + a.target))}</div><h2 className="ov-title">Toutes les applications</h2></>}
      <div className="ov-grid">{apps?.map((a) => tile(a, a.target))}</div>
    </div>
  );
}

// ───────────── Recherche ─────────────
function Results({ q, start, bind }: { q: string; start: ReturnType<typeof useStartApps>; bind: Bind }) {
  const nq = norm(q);
  const all = useRunningApps(3000);
  const exe = useExeIcons(useMemo(() => [...new Set(all.map((a) => a.path))], [all]));
  const wins = useMemo(() => all.map((w) => ({ w, s: Math.max(score(norm(w.title), nq), score(norm(w.name), nq)) })).filter((x) => x.s >= 30).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => x.w), [all, nq]);
  const apps = useMemo(() => {
    const u = readUsage();
    return (start.apps ?? []).map((a) => ({ a, s: score(norm(a.name), nq) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s + Math.min(u[b.a.target] ?? 0, 10) * 1.5 - (a.s + Math.min(u[a.a.target] ?? 0, 10) * 1.5)).slice(0, 24).map((x) => x.a);
  }, [start.apps, nq]);
  const open = (id: string) => {
    if (id.startsWith("win:")) leave("focus:" + id.slice(4));
    else if (id === "web") { hide(); call("launch", { target: webSearchUrl(getSettings().search, q.trim()) }); }
    else run(id);
  };
  const { root, cur, setSel } = useGrid(bind, apps[0]?.target ?? (wins[0] ? "win:" + wins[0].id : "web"), open);
  return (
    <div ref={root} className="scroll-y absolute inset-0 px-[6vw] pb-10" data-bg="">
      {apps.length > 0 && <><h2 className="ov-title">Applications</h2><div className="ov-grid">{apps.map((a) => <AppTile key={a.target} a={a} icon={start.icons[a.target]} on={a.target === cur} onHover={() => setSel(a.target)} />)}</div></>}
      {wins.length > 0 && <><h2 className="ov-title">Fenêtres ouvertes</h2><div className="flex flex-wrap gap-2">{wins.map((w) => (
        <button key={w.id} type="button" data-app={"win:" + w.id} data-on={cur === "win:" + w.id || undefined} onMouseMove={() => setSel("win:" + w.id)} onClick={() => open("win:" + w.id)} className="ov-chip"><AppIcon name={w.name} src={exe[w.path]} size={20} /><span className="max-w-72 truncate">{w.title}</span></button>
      ))}</div></>}
      <h2 className="ov-title">Web</h2>
      <button type="button" data-app="web" data-on={cur === "web" || undefined} onMouseMove={() => setSel("web")} onClick={() => open("web")} className="ov-chip"><Globe size={16} />Rechercher « {q.trim()} »</button>
    </div>
  );
}

// ───────────── Aide-mémoire des raccourcis ─────────────
function Keys({ q }: { q: string }) {
  const k = useSettings((s) => s.keys);
  const sc = useSettings((s) => s.shortcuts);
  const on = useSettings((s) => s.tiling.on);
  const has = (label: string) => !q || norm(label).includes(q);
  const groups = [
    ...WM_GROUPS.map((g) => ({ title: g.title, off: !on && g.id !== "apps", rows: g.actions.filter((a) => has(a.label)).map((a) => ({ label: a.label, combos: keysOf(k, a).slice(0, 2) })).filter((r) => r.combos.length) })),
    { title: "Mes lancements", off: false, rows: k.launch.filter((l) => l.keys && l.target && has(l.target)).map((l) => ({ label: l.target, combos: [l.keys] })) },
    { title: "Halo", off: false, rows: SHORTCUTS.filter((s) => sc[s.key] && has(s.label)).map((s) => ({ label: s.label, combos: [sc[s.key]] })) },
  ].filter((g) => g.rows.length);
  return (
    <div className="scroll-y absolute inset-0 px-[4vw] pb-10" data-bg="">
      {!on && <p className="mb-4 flex items-center justify-center gap-3 text-[13px] text-white/80">Les raccourcis en gris demandent le pavage.<button type="button" onClick={toggleTiling} className="ov-chip"><Columns3 size={14} />Activer</button></p>}
      <div className="ov-keys">
        {groups.map((g) => (
          <section key={g.title} style={g.off ? { opacity: 0.45 } : undefined}>
            <h2>{g.title}</h2>
            {g.rows.map((r) => <div key={r.label}><span>{r.label}</span><span className="flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">{r.combos.map((c) => <KeyCombo key={c} accel={c} mod={k.mod} />)}</span></div>)}
          </section>
        ))}
        {k.wheel && on && has("molette espace") && <section><h2>Souris</h2>
          <div><span>Changer d'espace</span><span className="flex gap-1"><KeyCombo accel="Mod" mod={k.mod} /><Kbd>Molette</Kbd></span></div>
          <div><span>Changer de colonne</span><span className="flex gap-1"><KeyCombo accel="Mod+Shift" mod={k.mod} /><Kbd>Molette</Kbd></span></div></section>}
      </div>
      {!groups.length && <Empty icon={<Keyboard size={30} />} text="Aucun raccourci ne correspond" />}
    </div>
  );
}
