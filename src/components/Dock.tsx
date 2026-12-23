import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, Reorder, motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import { AppWindow, Columns3, File, Folder, FolderDown, FolderOpen, Grip, Minus, Pin as PinIcon, PinOff, Plus, Power, Search, SlidersHorizontal, SquareDashed, Trash2, X,
         type LucideIcon } from "lucide-react";
import { useExeIcons, useRunningApps, type AppWin } from "../hooks/useRunningApps";
import { newId, updateSettings, useSettings, type DockPos, type IndicatorStyle, type Pin } from "../lib/settings";
import { dockIconSize, dockMetrics } from "../lib/dock";
import { panelStyle } from "../lib/panel";
import { PIN_ICONS as ICONS } from "../lib/icons";
import { call } from "../lib/tauri";
import { useWm, wmAction } from "../lib/wm";
import { dockSpring, useMotion } from "../lib/motion";

const OPEN = 440;          // place d'un menu ouvert (hauteur en bas, largeur sur les côtés)
const TIP = 220;           // place d'une étiquette, à côté d'un dock latéral

interface Entry {
  id: string; label: string; icon: LucideIcon; img?: string;
  exe: string; wins: AppWin[]; pin?: Pin; cand?: Pin; target?: string;
}
interface FileItem { name: string; path: string; dir: boolean }
type Panel = null | { kind: "menu"; id: string; at: number } | { kind: "stack"; at: number };

const tool = (id: string, label: string, icon: LucideIcon, target?: string): Entry => ({ id, label, icon, wins: [], exe: "", target });

/** Points des fenêtres ouvertes : un par fenêtre (quatre au plus), ou un seul */
function Dots({ n, style, vertical, focused, own }: { n: number; style: IndicatorStyle; vertical: boolean; focused: boolean; own: boolean }) {
  const color = focused || own || style === "glow" ? "var(--accent)" : "var(--text)";
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className="block rounded-full" style={{
          [vertical ? "height" : "width"]: style === "bar" ? (n > 1 ? 8 : 14) : 4, [vertical ? "width" : "height"]: 4, transition: "background .15s",
          background: color, boxShadow: style === "glow" ? "0 0 8px 2px var(--accent)" : undefined,
        }} />
      ))}
    </>
  );
}

interface IconLook {
  pos: DockPos; panel: boolean; base: number; peak: number; dots: boolean; indicator: IndicatorStyle; perWin: boolean;
  range: number; spring: { mass: number; stiffness: number; damping: number }; radius: number;
}

function DockIcon({ item, mouse, bouncing, showTip, keep, focused = false, onClick, onDown, onMiddle, onMenu, pos, panel, base, peak, dots, indicator, perWin, range, spring, radius }: IconLook & {
  item: Entry; mouse: MotionValue<number>; bouncing?: boolean; showTip: boolean; keep?: boolean; focused?: boolean;
  onClick: (e: React.MouseEvent) => void; onDown?: () => void; onMiddle?: () => void; onMenu?: (at: number) => void;
}) {
  const side = pos !== "bottom";
  const ref = useRef<HTMLButtonElement>(null);
  const distance = useTransform(mouse, (m) => {
    const r = ref.current?.getBoundingClientRect();
    return m - (r ? (side ? r.y + r.height / 2 : r.x + r.width / 2) : 0);
  });
  const size = useSpring(useTransform(distance, [-range, 0, range], [base, peak, base]), spring);
  const glyph = useTransform(size, (s) => s * 0.5);
  const img = useTransform(size, (s) => s * (panel ? 0.8 : 0.68));
  const Icon = item.icon;
  const n = dots && item.wins.length ? (perWin ? Math.min(4, item.wins.length) : 1) : 0;
  const flow = pos === "bottom" && !panel; // dock flottant du bas : les points prennent leur place sous l'icône
  const jump = pos === "left" ? { x: [0, 22, 0] } : pos === "right" ? { x: [0, -22, 0] } : { y: [0, -26, 0] };
  const ring = <Dots n={n} style={indicator} vertical={side} focused={focused} own={panel} />;
  const tip: CSSProperties = side ? { [pos]: "calc(100% + 14px)", top: "50%", transform: "translateY(-50%)" } : { top: -40 };

  return (
    // Le dock garde son épaisseur : une icône grossie dépasse vers l'intérieur de l'écran
    <div className={`group relative flex ${side ? "items-center" : "flex-col items-center"}`}
      style={side ? { width: base, justifyContent: pos === "left" ? "flex-start" : "flex-end" } : panel ? { height: base, justifyContent: "flex-end" } : undefined}>
      <span className={`glass dock-tip pointer-events-none absolute z-20 max-w-52 truncate whitespace-nowrap rounded-lg px-2.5 py-1 text-xs ${showTip ? "" : "hidden"}`} style={tip}>
        {item.label}
      </span>
      <motion.div animate={bouncing ? jump : { x: 0, y: 0 }}
        transition={bouncing ? { duration: 0.55, repeat: Infinity, ease: "easeOut" } : { type: "spring", stiffness: 300, damping: 24 }}>
        <motion.button ref={ref} onClick={onClick} onPointerDown={onDown} aria-label={item.label} whileTap={{ scale: 0.9 }} {...(keep ? { "data-keep": true } : {})}
          onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onMiddle?.(); } }}
          onContextMenu={(e) => { e.preventDefault(); onMenu?.(side ? e.clientY : e.clientX); }}
          style={{ width: size, height: size, borderRadius: `${radius}%`, ...(panel ? {} : { background: "var(--glass-strong)", border: "1px solid var(--stroke)" }) }}
          className={`flex items-center justify-center ${panel ? `dock-flat ${focused ? "is-on" : ""}` : "shadow-lg"}`}>
          {item.img
            ? <motion.img src={item.img} alt="" draggable={false} style={{ width: img, height: img }} />
            : <motion.span style={{ width: glyph, height: glyph }}><Icon strokeWidth={1.6} className="h-full w-full" /></motion.span>}
        </motion.button>
      </motion.div>
      {flow
        ? <span className="mt-1 flex h-1 items-center gap-[3px]" aria-hidden>{ring}</span>
        : <span aria-hidden className={`absolute flex items-center gap-[3px] ${side ? "flex-col" : ""}`}
            style={side ? { [pos]: -8, top: "50%", transform: "translateY(-50%)" } : { bottom: -8, left: "50%", transform: "translateX(-50%)" }}>{ring}</span>}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-white/10"
      style={danger ? { color: "var(--accent)" } : undefined}>{icon}{label}</button>
  );
}
const Line = () => <div className="my-1 h-px" style={{ background: "var(--stroke)" }} />;

export default function Dock() {
  const dock = useSettings((s) => s.dock);
  const pins = useSettings((s) => s.pins);
  const rules = useSettings((s) => s.tiling.rules);
  const tiling = useSettings((s) => s.tiling.on);
  const appsEvery = useSettings((s) => s.refresh.apps);
  const motionCfg = useSettings((s) => s.motion);
  const searchKey = useSettings((s) => s.shortcuts.search);
  const mo = useMotion();
  const wm = useWm();
  const apps = useRunningApps(Math.round(appsEvery * 1000));
  // Icônes des programmes ouverts, et de ceux épinglés par leur chemin
  const icons = useExeIcons(useMemo(() => [...new Set([...apps.map((a) => a.path), ...pins.map((p) => (/^[a-z]:\\.+\.exe$/i.test(p.target) ? p.target : ""))])].filter(Boolean).sort(), [apps, pins]));
  const mouse = useMotionValue(Infinity);
  const setPins = (v: Pin[] | ((p: Pin[]) => Pin[])) =>
    updateSettings((s) => ({ ...s, pins: typeof v === "function" ? v(s.pins) : v }));
  const [panel, setPanel] = useState<Panel>(null);
  const [launching, setLaunching] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<FileItem[]>([]);
  const dragging = useRef(false);
  const focusAtDown = useRef(0);

  // Entrées : épinglées (réordonnables) puis applications ouvertes non épinglées. Une entrée porte toutes les fenêtres de son application.
  const { byPin, extras } = useMemo(() => {
    const used = new Set<string>();
    const byPin = new Map<string, Entry>();
    for (const p of pins) {
      const wins = apps.filter((a) => p.exe.includes(a.name.toLowerCase()));
      wins.forEach((a) => used.add(a.name.toLowerCase()));
      byPin.set(p.id, { id: p.id, label: p.label, icon: ICONS[p.iconKey ?? ""] ?? AppWindow, wins,
        img: icons[p.target] ?? p.img ?? (wins[0] ? icons[wins[0].path] : undefined), exe: p.exe[0], pin: p, target: p.target });
    }
    const map = new Map<string, Entry>();
    for (const a of dock.showRunning ? apps : []) {
      const k = a.name.toLowerCase();
      if (used.has(k)) continue;
      const had = map.get(k);
      if (had) { had.wins.push(a); had.label = had.cand?.label ?? had.label; continue; }
      const label = a.name.charAt(0).toUpperCase() + a.name.slice(1);
      map.set(k, { id: "app-" + k, label: a.title || label, icon: AppWindow, img: icons[a.path], exe: k, wins: [a], target: a.path || undefined,
        cand: a.path ? { id: "p-" + k, label, exe: [k], target: a.path, img: icons[a.path] } : undefined });
    }
    return { byPin, extras: [...map.values()] };
  }, [apps, icons, pins, dock.showRunning]);
  const all = useMemo(() => [...byPin.values(), ...extras], [byPin, extras]);

  // ───── Géométrie ─────
  const count = pins.length + extras.length + [dock.search, dock.settings, dock.downloads, dock.trash, dock.apps].filter(Boolean).length;
  const side = dock.pos !== "bottom", flat = dock.mode === "panel";
  const room = (side ? window.screen.height - 32 : window.screen.width) - (flat ? 40 : 110);
  const BASE = dockIconSize(dock, count, room), PEAK = dock.magnify ? Math.round(BASE * dock.zoom) : BASE;
  const GAP = dock.gap;
  const { thick, margin, reserve } = dockMetrics(dock, tiling, BASE);
  const length = count * (BASE + GAP) + PEAK + 120;
  const depth = Math.max(PEAK + 70, thick + margin + 44);
  const open = panel !== null;
  const W = side ? (open ? OPEN + thick : depth + TIP) : Math.max(520, length);
  const H = side ? Math.max(OPEN + 40, length) : open ? OPEN : depth;
  const prevOpen = useRef(open), mounted = useRef(false);
  useEffect(() => {
    // Ouverture / fermeture d'un menu, changement de bord : immédiat. Changement de taille ou d'espacement (curseurs des Réglages) :
    // regroupé, pour ne pas redimensionner la fenêtre du dock à chaque pixel (saccades).
    const instant = !mounted.current || prevOpen.current !== open;
    mounted.current = true; prevOpen.current = open;
    const t = window.setTimeout(() => {
      // « bar » : hauteur occupée en bas de l'écran ; la recherche se pose juste au-dessus
      invoke("fit_dock", { width: W, height: H, bar: thick + margin, edge: dock.pos, full: flat, reserve, on: dock.on }).catch(() => {});
    }, instant ? 0 : 90);
    return () => clearTimeout(t);
  }, [W, H, thick, margin, dock.pos, flat, reserve, dock.on, open]);

  // ───── Zone active : hors du survol, la fenêtre du dock se réduit à la barre et laisse passer les clics autour ─────
  const nav = useRef<HTMLElement>(null);
  const [inside, setInside] = useState(false);
  const [held, setHeld] = useState(false);           // glisser-déposer en cours
  const [awake, setAwake] = useState(true);          // reste vrai un court instant après le départ de la souris
  const busy = inside || open || held;
  useEffect(() => {
    if (busy) { setAwake(true); return; }
    const t = window.setTimeout(() => setAwake(false), dock.autohide ? 450 : 260);
    return () => clearTimeout(t);
  }, [busy, dock.autohide]);
  const hidden = dock.autohide && !awake;
  useLayoutEffect(() => {
    let t = 0;
    if (awake) { call("dock_zone", {}); return; }
    const put = () => {
      const r = nav.current;
      if (!r) return;
      const long = flat ? 9000 : (side ? r.offsetHeight : r.offsetWidth) + 12;
      call("dock_zone", { long, thick: hidden ? 3 : thick + margin + (flat ? 0 : 6) });
    };
    // Masquage : on laisse finir le glissement avant de réduire la zone
    t = window.setTimeout(put, hidden ? 260 : 0);
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(put, 60); });
    if (nav.current && !hidden) ro.observe(nav.current);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [awake, hidden, flat, side, thick, margin]);

  const track = (e: React.MouseEvent) => {
    const el = nav.current;
    if (!el) return;
    if ((e.target as HTMLElement).closest("nav,[data-panel]")) { setInside(true); return; }
    const r = el.getBoundingClientRect();
    const deep = dock.pos === "left" ? e.clientX : dock.pos === "right" ? innerWidth - e.clientX : innerHeight - e.clientY;
    const along = side ? e.clientY >= r.top - 14 && e.clientY <= r.bottom + 14 : e.clientX >= r.left - 14 && e.clientX <= r.right + 14;
    setInside(along && deep <= thick + margin + 8);
  };

  useEffect(() => {
    const down = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest("[data-panel],[data-keep]")) setPanel(null); };
    const close = () => setPanel(null);
    const noCtx = (e: Event) => e.preventDefault();
    window.addEventListener("mousedown", down);
    window.addEventListener("blur", close);
    window.addEventListener("contextmenu", noCtx);
    return () => { window.removeEventListener("mousedown", down); window.removeEventListener("blur", close); window.removeEventListener("contextmenu", noCtx); };
  }, []);

  // ───── Actions ─────
  const focusId = wm?.focus?.id ?? 0;
  const isFocused = (e: Entry) => focusId !== 0 && e.wins.some((w) => w.id === focusId);
  const press = () => { focusAtDown.current = focusId; }; // le clic donne le focus au dock : on retient la fenêtre qui l'avait
  const start = useCallback((e: Entry) => {
    if (!e.target) return;
    invoke("launch", { target: e.target }).catch(() => {});
    if (e.wins.length) return;
    setLaunching((s) => new Set(s).add(e.id)); // rebond jusqu'à l'apparition de la fenêtre
    setTimeout(() => setLaunching((s) => { const n = new Set(s); n.delete(e.id); return n; }), 12000);
  }, []);
  const activate = (e: Entry) => {
    if (dragging.current) return;
    setPanel(null);
    if (e.target === "halo:search") { call("open_search"); return; }
    if (e.target === "halo:settings") { call("open_settings", { page: "home" }); return; }
    if (e.target === "halo:apps") { call("open_overview", { mode: "apps" }); return; }
    if (!e.wins.length) { start(e); return; }
    // Une fenêtre : l'afficher, ou la réduire si elle était déjà devant (pas quand elle est rangée en colonne). Plusieurs : passer à la suivante.
    const i = e.wins.findIndex((w) => w.id === focusAtDown.current);
    if (i >= 0 && e.wins.length === 1) { wmAction((tiling ? "focus:" : "min:") + e.wins[0].id); return; }
    wmAction("focus:" + e.wins[(i + 1) % e.wins.length].id);
  };
  const cycle = (e: Entry, dir: number) => {
    if (e.wins.length < 2) return;
    const i = e.wins.findIndex((w) => w.id === focusId);
    wmAction("focus:" + e.wins[(i + dir + e.wins.length) % e.wins.length].id);
  };
  const togglePin = (e: Entry) => {
    setPanel(null);
    if (e.pin) setPins((p) => p.filter((x) => x.id !== e.pin!.id));
    else if (e.cand) setPins((p) => [...p, e.cand!]);
  };
  const floats = (exe: string) => rules.some((r) => r.exe.toLowerCase() === exe && !r.title && r.mode !== "tile");
  const toggleFloat = (exe: string) => {
    setPanel(null);
    updateSettings((s) => {
      const rest = s.tiling.rules.filter((r) => !(r.exe.toLowerCase() === exe && !r.title));
      return { ...s, tiling: { ...s.tiling, rules: floats(exe) ? rest : [...rest, { id: newId("r"), exe, title: "", mode: "float", width: 0, ws: 0 }] } };
    });
  };
  const openStack = async (at: number) => {
    if (panel?.kind === "stack") { setPanel(null); return; }
    const list = await invoke<FileItem[]>("list_downloads").catch(() => [] as FileItem[]);
    setDownloads(list.slice(0, dock.dlCount));
    setPanel({ kind: "stack", at });
  };

  // ───── Rendu ─────
  const menu = panel?.kind === "menu" ? all.find((e) => e.id === panel.id) : undefined;
  const span = side ? window.innerHeight : window.innerWidth;
  const at = panel ? Math.min(Math.max(panel.at, side ? 210 : 150), Math.max(side ? 210 : 150, span - (side ? 210 : 150))) : 0;
  const away = thick + margin + 14;
  const panelAt: CSSProperties = side ? { top: at, [dock.pos]: away, transformOrigin: dock.pos } : { left: at, bottom: away, transformOrigin: "bottom" };
  const showTip = panel === null && dock.labels;
  const spring = useMemo(() => dockSpring(dock.spring, motionCfg.level, motionCfg.speed), [dock.spring, motionCfg.level, motionCfg.speed]);
  const look: IconLook = { pos: dock.pos, panel: flat, base: BASE, peak: PEAK, dots: dock.indicators, indicator: dock.indicator, perWin: dock.tiles, range: dock.range, spring, radius: dock.iconRadius };
  const bounce = (e: Entry) => dock.bounce && mo.level === "full" && launching.has(e.id) && !e.wins.length;
  const slide = thick + margin + 12;
  const gone = dock.pos === "left" ? { x: -slide } : dock.pos === "right" ? { x: slide } : { y: slide };

  const icon = (e: Entry) => (
    <div onWheel={(ev) => cycle(e, Math.sign(ev.deltaY))}>
      <DockIcon {...look} item={e} mouse={mouse} showTip={showTip} bouncing={bounce(e)} focused={isFocused(e)}
        onDown={press} onClick={() => activate(e)} onMiddle={() => start(e)} onMenu={(p) => setPanel({ kind: "menu", id: e.id, at: p })} />
    </div>
  );
  const extra = (e: Entry) => <DockIcon {...look} item={e} mouse={mouse} showTip={showTip} onClick={() => activate(e)} />;
  const appsBtn = dock.apps && extra(tool("halo-apps", "Applications", Grip, "halo:apps"));
  const lay = side ? "flex-col items-center" : flat ? "items-center" : "items-end";

  const navStyle: CSSProperties = {
    gap: GAP, ["--tip-delay" as string]: `${dock.tipDelay}ms`,
    ...(flat
      ? { borderRadius: 0, borderWidth: 0, [side ? "width" : "height"]: thick, [side ? "height" : "width"]: "100%", padding: side ? "10px 0" : "0 10px" }
      : { borderRadius: dock.barRadius, ...(side ? { width: thick, padding: "14px 0" } : {}) }),
    ...panelStyle(dock.bg),
  };

  return (
    <div className="relative h-full w-full" onMouseMove={track} onMouseEnter={track} onMouseLeave={() => { setInside(false); mouse.set(Infinity); }}>
      <AnimatePresence>
        {panel && (
          <motion.div key={panel.kind} data-panel style={panelAt}
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
            transition={mo.spring(380, 28)} transformTemplate={(_, t) => `${side ? "translateY(-50%)" : "translateX(-50%)"} ${t}`}
            className="glass glass-strong absolute z-10 rounded-[var(--radius)] p-1.5">
            {menu && (
              <div className="w-60">
                <div className="truncate px-2.5 py-1.5 text-xs font-semibold mono-dim">{menu.pin?.label ?? menu.cand?.label ?? menu.label}</div>
                {menu.wins.length > 0 && (
                  <>
                    <div className="scroll-y max-h-[190px]">
                      {menu.wins.map((w) => (
                        <div key={w.id} className="group flex items-center rounded-lg transition-colors hover:bg-white/10">
                          <button type="button" onClick={() => { setPanel(null); wmAction("focus:" + w.id); }} title={w.title} className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px]">
                            <i className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: w.id === focusId ? "var(--accent)" : "var(--stroke-strong)" }} />
                            <span className="truncate" style={w.min ? { opacity: 0.6 } : undefined}>{w.title}</span>
                          </button>
                          <button type="button" aria-label={`Fermer ${w.title}`} title="Fermer" onClick={() => wmAction("close:" + w.id)} className="mr-1 rounded-md p-1 opacity-0 hover:bg-white/15 focus-visible:opacity-100 group-hover:opacity-100"><X size={13} /></button>
                        </div>
                      ))}
                    </div>
                    <Line />
                  </>
                )}
                {menu.target && <MenuItem icon={menu.wins.length ? <Plus size={15} /> : <AppWindow size={15} />} label={menu.wins.length ? "Nouvelle fenêtre" : "Ouvrir"} onClick={() => { setPanel(null); start(menu); }} />}
                {menu.wins.length > 0 && !tiling && <MenuItem icon={<Minus size={15} />} label="Réduire" onClick={() => { setPanel(null); menu.wins.forEach((w) => wmAction("min:" + w.id)); }} />}
                {menu.wins.length > 0 && tiling && (
                  <MenuItem icon={floats(menu.wins[0].name.toLowerCase()) ? <Columns3 size={15} /> : <SquareDashed size={15} />}
                    label={floats(menu.wins[0].name.toLowerCase()) ? "Ranger en colonnes" : "Toujours flottante"} onClick={() => toggleFloat(menu.wins[0].name.toLowerCase())} />
                )}
                {(menu.pin || menu.cand) && (
                  <MenuItem icon={menu.pin ? <PinOff size={15} /> : <PinIcon size={15} />}
                    label={menu.pin ? "Retirer du dock" : "Garder dans le dock"} onClick={() => togglePin(menu)} />
                )}
                {menu.wins.length > 0 && (
                  <MenuItem icon={<Power size={15} />} label={menu.wins.length > 1 ? `Fermer les ${menu.wins.length} fenêtres` : "Fermer"} danger
                    onClick={() => { setPanel(null); menu.wins.forEach((w) => wmAction("close:" + w.id)); }} />
                )}
              </div>
            )}
            {panel.kind === "stack" && (
              <div className="w-[330px]">
                <div className="grid grid-cols-3 gap-1">
                  {downloads.length === 0 && <p className="col-span-3 p-4 text-center text-xs mono-dim">Aucun fichier récent</p>}
                  {downloads.map((f) => (
                    <button key={f.path} onClick={() => { setPanel(null); invoke("launch", { target: f.path }); }} title={f.name}
                      className="flex flex-col items-center gap-1.5 rounded-lg p-2 transition-colors hover:bg-white/10">
                      {f.dir ? <Folder size={30} strokeWidth={1.5} /> : <File size={30} strokeWidth={1.5} />}
                      <span className="line-clamp-2 w-full break-all text-center text-[11px] leading-tight">{f.name}</span>
                    </button>
                  ))}
                </div>
                <MenuItem icon={<FolderOpen size={15} />} label="Ouvrir le dossier" onClick={() => { setPanel(null); invoke("launch", { target: "shell:Downloads" }); }} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute flex items-center justify-center" style={side ? { top: 0, bottom: 0, [dock.pos]: margin } : { left: 0, right: 0, bottom: margin }}>
        <motion.nav key={dock.pos + dock.mode} ref={nav} aria-label="Dock" onMouseMove={(e) => mouse.set(side ? e.clientY : e.clientX)} onMouseLeave={() => mouse.set(Infinity)}
          initial={mo.off ? false : { ...gone, opacity: 0 }} animate={hidden ? { ...gone, opacity: 0 } : { x: 0, y: 0, opacity: 1 }} transition={hidden ? { duration: mo.dur(0.2) } : mo.spring(flat ? 260 : 160, flat ? 30 : 19)}
          style={navStyle} className={`glass pointer-events-auto flex ${lay} ${flat || side ? "" : "px-3 pb-1.5 pt-3"}`}>
          {dock.appsFirst && appsBtn}
          <Reorder.Group key={side ? "y" : "x"} as="div" axis={side ? "y" : "x"} values={pins} onReorder={setPins} className={`flex ${lay}`} style={{ gap: GAP }}>
            <AnimatePresence initial={false}>
              {pins.map((p) => (
                <Reorder.Item key={p.id} as="div" value={p} drag={dock.reorder ? (side ? "y" : "x") : false} dragElastic={0.1} whileDrag={{ scale: 1.05, zIndex: 20 }}
                  onDragStart={() => { dragging.current = true; setHeld(true); setPanel(null); }}
                  onDragEnd={() => { setHeld(false); setTimeout(() => { dragging.current = false; }, 60); }}
                  initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.4, [side ? "height" : "width"]: 0 }} transition={mo.spring(300, 26)}>
                  {icon(byPin.get(p.id)!)}
                </Reorder.Item>
              ))}
            </AnimatePresence>
          </Reorder.Group>

          <AnimatePresence initial={false}>
            {extras.map((e) => (
              <motion.div key={e.id} initial={{ opacity: 0, scale: 0.4, [side ? "height" : "width"]: 0 }} animate={{ opacity: 1, scale: 1, [side ? "height" : "width"]: "auto" }}
                exit={{ opacity: 0, scale: 0.4, [side ? "height" : "width"]: 0 }} transition={mo.spring(300, 26)}>{icon(e)}</motion.div>
            ))}
          </AnimatePresence>

          {dock.separator && <span aria-hidden className="shrink-0" style={{ background: "var(--stroke-strong)", ...(side ? { width: BASE * 0.7, height: 1 } : { width: 1, height: BASE * 0.76, marginBottom: flat ? 0 : 10 }) }} />}
          {dock.search && extra(tool("halo-search", searchKey ? `Rechercher (${searchKey.replace("Space", "Espace").replace(/\+/g, " + ")})` : "Rechercher", Search, "halo:search"))}
          {dock.settings && extra(tool("halo-settings", "Réglages de Halo", SlidersHorizontal, "halo:settings"))}
          {dock.downloads && <DockIcon {...look} item={tool("downloads", "Téléchargements", FolderDown)} mouse={mouse} showTip={showTip} keep onClick={(ev) => openStack(side ? ev.clientY : ev.clientX)} />}
          {dock.trash && extra(tool("trash", "Corbeille", Trash2, "shell:RecycleBinFolder"))}
          {!dock.appsFirst && appsBtn && <div style={flat ? { [side ? "marginTop" : "marginLeft"]: "auto" } : undefined}>{appsBtn}</div>}
        </motion.nav>
      </div>
    </div>
  );
}
