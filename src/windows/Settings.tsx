import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  AppWindow, Archive, Check, Columns3, CornerDownLeft, Gauge, House, Image as ImageIcon, Info, Keyboard, Layers, LayoutGrid, Monitor, PanelLeft, PanelTop, Palette, Redo2, Search as SearchIcon,
  Undo2, Volume2, X, type LucideIcon,
} from "lucide-react";
import { call, on } from "../lib/tauri";
import HomePage from "./settings/HomePage";
import WallpaperPage from "./settings/WallpaperPage";
import AppearancePage from "./settings/AppearancePage";
import TopBarPage from "./settings/TopBarPage";
import DockPage from "./settings/DockPage";
import WidgetsPage from "./settings/WidgetsPage";
import SearchPage from "./settings/SearchPage";
import TilingPage from "./settings/TilingPage";
import SpacesPage from "./settings/SpacesPage";
import RulesPage from "./settings/RulesPage";
import ShortcutsPage from "./settings/ShortcutsPage";
import SoundPage from "./settings/SoundPage";
import SystemPage from "./settings/SystemPage";
import BackupPage from "./settings/BackupPage";
import AboutPage from "./settings/AboutPage";
import MotionPage from "./settings/MotionPage";
import { useMotion } from "../lib/motion";
import { ActiveContext } from "../lib/active";
import { NavContext } from "../lib/nav";
import { enableHistory, isModified, redo, undo, useHistory, useSettings, type Settings as Cfg } from "../lib/settings";
import { BUILD } from "../lib/about";

interface PageDef { id: string; label: string; icon: LucideIcon; tint: string; keys?: (keyof Cfg)[]; more?: string }
const GROUPS: { title: string; pages: PageDef[] }[] = [
  { title: "", pages: [
    { id: "home", label: "Accueil", icon: House, tint: "#6d7278", more: "ambiances presets profils" },
  ] },
  { title: "Style", pages: [
    { id: "appearance", label: "Apparence", icon: Palette, tint: "#c2478b", keys: ["theme", "scheme", "accent", "glass", "blur", "radius", "glassFx", "font", "a11y"] },
    { id: "wallpaper", label: "Fond d'écran", icon: ImageIcon, tint: "#2f8fd8", keys: ["wallpaper"] },
    { id: "widgets", label: "Widgets", icon: LayoutGrid, tint: "#e08a1e", keys: ["widgets", "desktop"] },
  ] },
  { title: "Bureau", pages: [
    { id: "topbar", label: "Barre du haut", icon: PanelTop, tint: "#4a63d8", keys: ["topbar", "clock"] },
    { id: "dock", label: "Dock", icon: PanelLeft, tint: "#0f9c8f", keys: ["dock"] },
    { id: "search", label: "Recherche", icon: SearchIcon, tint: "#7a8089", keys: ["search"] },
  ] },
  { title: "Fenêtres", pages: [
    { id: "tiling", label: "Pavage", icon: Columns3, tint: "#e95420", keys: ["tiling"], more: "niri colonnes tiling" },
    { id: "spaces", label: "Espaces de travail", icon: Layers, tint: "#7a52c7", keys: ["overview"], more: "vue d'ensemble activites workspaces bureaux virtuels" },
    { id: "rules", label: "Règles d'applications", icon: AppWindow, tint: "#3f8f4f", more: "exceptions flottante ignorer" },
  ] },
  { title: "Contrôle", pages: [
    { id: "shortcuts", label: "Raccourcis", icon: Keyboard, tint: "#565d66", keys: ["shortcuts", "keys"] },
    { id: "motion", label: "Animations", icon: Gauge, tint: "#d04545", keys: ["motion"] },
    { id: "sound", label: "Son", icon: Volume2, tint: "#c8507a", keys: ["audio"] },
  ] },
  { title: "Halo", pages: [
    { id: "system", label: "Système", icon: Monitor, tint: "#3b7fa8", keys: ["hideTaskbar", "autoHideFullscreen", "autoHideMaximized", "refresh"] },
    { id: "backup", label: "Sauvegarde", icon: Archive, tint: "#8a6a3a" },
    { id: "about", label: "À propos", icon: Info, tint: "#6d7278" },
  ] },
];
const PAGES = GROUPS.flatMap((g) => g.pages);
const pageLabel = (id: string) => PAGES.find((p) => p.id === id)?.label ?? id;

function renderPage(id: string, active: boolean, focus: string | null): ReactNode {
  switch (id) {
    case "home": return <HomePage />;
    case "wallpaper": return <WallpaperPage />;
    case "appearance": return <AppearancePage />;
    case "topbar": return <TopBarPage />;
    case "dock": return <DockPage active={active} />;
    case "widgets": return <WidgetsPage focusId={focus} />;
    case "search": return <SearchPage />;
    case "tiling": return <TilingPage />;
    case "spaces": return <SpacesPage />;
    case "rules": return <RulesPage active={active} />;
    case "shortcuts": return <ShortcutsPage />;
    case "motion": return <MotionPage />;
    case "sound": return <SoundPage />;
    case "system": return <SystemPage />;
    case "backup": return <BackupPage />;
    case "about": return <AboutPage />;
    default: return null;
  }
}

// ───────────── Recherche dans les réglages ─────────────
interface Entry { page: string; label: string; hint: string; section: string; hay: string }
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function searchEntries(index: Entry[], q: string): Entry[] {
  const toks = fold(q).split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const scored: [number, Entry][] = [];
  for (const e of index) {
    if (!toks.every((t) => e.hay.includes(t))) continue;
    const l = fold(e.label);
    // Le libellé d'abord (début de mot > contient), puis le texte d'aide
    const s = toks.reduce((n, t) => n + (l.startsWith(t) ? 3 : l.includes(t) ? 2 : 0), 0);
    scored.push([s, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, 40).map((x) => x[1]);
}

/** « Enregistré » : petit retour discret après chaque modification (composant à part : seul lui suit les changements de réglages) */
function SavedBadge() {
  const rev = useSettings((s) => s.rev);
  const first = useRef(rev);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (rev === first.current) return;
    setOn(true);
    const t = window.setTimeout(() => setOn(false), 1600);
    return () => clearTimeout(t);
  }, [rev]);
  return (
    <span aria-live="polite" className="pointer-events-none flex items-center gap-1 pr-2 text-[12px] mono-dim transition-opacity duration-300" style={{ opacity: on ? 1 : 0 }}>
      <Check size={13} />Enregistré
    </span>
  );
}

function HistoryButtons() {
  const h = useHistory();
  const cls = "st-ghost flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-30";
  return (
    <>
      <button type="button" aria-label="Annuler la dernière modification" title="Annuler (Ctrl Z)" disabled={!h.undo} onClick={() => undo()} className={cls}><Undo2 size={16} /></button>
      <button type="button" aria-label="Rétablir la modification annulée" title="Rétablir (Ctrl Maj Z)" disabled={!h.redo} onClick={() => redo()} className={cls}><Redo2 size={16} /></button>
    </>
  );
}

/** Pastille discrète : cette page contient des réglages différents de ceux d'origine */
function ModifiedDot({ keys }: { keys: (keyof Cfg)[] }) {
  const m = useSettings((s) => isModified(s, keys));
  return m ? <span title="Réglages modifiés sur cette page" className="block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--accent)" }} /> : null;
}

const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type === "text"); };

export default memo(function Settings() {
  const [page, setPage] = useState(() => { const p = new URLSearchParams(location.search).get("page") ?? ""; return PAGES.some((x) => x.id === p) ? p : "home"; });
  const [focusWidget, setFocusWidget] = useState<string | null>(null);
  const [visible, setVisible] = useState(true);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<Entry[] | null>(null);
  const [sel, setSel] = useState(0);
  const [jump, setJump] = useState<{ page: string; label: string } | null>(null);
  const mo = useMotion();
  const mainRef = useRef<HTMLElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const go = useCallback((target: string) => {
    const [pg, arg] = target.split(":");
    if (PAGES.some((x) => x.id === pg)) { setPage(pg); setQuery(""); }
    setFocusWidget(arg || null);
  }, []);
  useEffect(() => { mainRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); }, [page]); // chaque page repart du haut

  useEffect(() => {
    enableHistory();
    const offNav = on<string>("halo-nav", (p) => go(String(p)));
    const offVis = on<boolean>("halo-visible", (v) => setVisible(!!v));
    const k = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if (e.key === "Escape") call("hide_settings");
      else if (ctrl && key === "k") { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (ctrl && key === "z" && !typing(e)) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (ctrl && key === "y" && !typing(e)) { e.preventDefault(); redo(); }
      else if (e.ctrlKey && (e.key === "PageDown" || e.key === "PageUp")) {
        e.preventDefault();
        setPage((cur) => { const i = PAGES.findIndex((p) => p.id === cur); return PAGES[(i + (e.key === "PageDown" ? 1 : -1) + PAGES.length) % PAGES.length].id; });
        setQuery("");
      }
    };
    addEventListener("keydown", k);
    return () => { offNav(); offVis(); removeEventListener("keydown", k); };
  }, [go]);

  // ── Index de recherche : les pages sont montées une seule fois, hors écran, et leurs lignes de réglage sont lues ──
  const needIndex = query.trim() !== "" && index === null;
  useLayoutEffect(() => {
    if (!needIndex) return;
    const root = probe.current;
    if (!root) return;
    const out: Entry[] = PAGES.map((p) => ({ page: p.id, label: p.label, hint: "", section: "Page", hay: fold(`${p.label} ${p.more ?? ""} page section`) }));
    root.querySelectorAll<HTMLElement>("[data-page]").forEach((pg) => {
      const id = pg.dataset.page!;
      pg.querySelectorAll<HTMLElement>("[data-setting]").forEach((el) => {
        const label = el.dataset.setting ?? "", hint = el.querySelector("[data-hint]")?.textContent ?? "";
        const section = el.closest<HTMLElement>("[data-section]")?.dataset.section ?? "";
        out.push({ page: id, label, hint, section, hay: fold(`${label} ${hint} ${section} ${pageLabel(id)}`) });
      });
    });
    setIndex(out);
  }, [needIndex]);

  const results = useMemo(() => (index ? searchEntries(index, query) : []), [index, query]);
  useEffect(() => { setSel(0); }, [query]);

  const open = (e: Entry) => {
    setPage(e.page); setFocusWidget(null); setQuery("");
    if (e.section !== "Page") setJump({ page: e.page, label: e.label });
  };

  // Après un saut depuis la recherche : on défile jusqu'à la ligne et on la fait clignoter
  useEffect(() => {
    if (!jump || jump.page !== page) return;
    let tries = 0;
    const find = () => {
      const el = [...(mainRef.current?.querySelectorAll<HTMLElement>("[data-setting]") ?? [])].find((x) => x.dataset.setting === jump.label);
      if (!el) { if (++tries < 12) t = window.setTimeout(find, 60); else setJump(null); return; }
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 260); // les sections hors écran viennent d'être calculées
      el.classList.remove("halo-flash"); void el.offsetWidth; el.classList.add("halo-flash");
      window.setTimeout(() => el.classList.remove("halo-flash"), 1800);
      setJump(null);
    };
    let t = window.setTimeout(find, 120);
    return () => clearTimeout(t);
  }, [jump, page]);

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { if (query) { e.stopPropagation(); setQuery(""); } else (e.target as HTMLElement).blur(); return; }
    if (!query.trim()) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && results[sel]) { e.preventDefault(); open(results[sel]); }
  };
  useEffect(() => { // le résultat sélectionné reste visible
    if (query) mainRef.current?.querySelector<HTMLElement>(`[data-result="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel, query]);

  const searching = query.trim() !== "";

  return (
    <ActiveContext.Provider value={visible}>
      <NavContext.Provider value={go}>
        <div className="flex h-full w-full border" style={{ background: "var(--surface)", borderColor: "var(--stroke-strong)" }}>
          <nav aria-label="Pages" className="st-side flex shrink-0 flex-col border-r" style={{ borderColor: "var(--stroke)" }}>
            <div data-tauri-drag-region className="flex h-12 shrink-0 items-center gap-2.5 px-4">
              <svg viewBox="0 0 24 24" className="pointer-events-none h-[18px] w-[18px] shrink-0" aria-hidden><path d="M12 2.6 20.2 7.3v9.4L12 21.4 3.8 16.7V7.3z" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinejoin="round" /></svg>
              <span className="st-wide pointer-events-none text-[13.5px] font-semibold">Réglages</span>
            </div>
            <div className="px-3 pb-2">
              <label className="st-wide relative block">
                <SearchIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 mono-dim" />
                <input ref={searchRef} type="text" aria-label="Rechercher dans les réglages" placeholder="Rechercher  (Ctrl K)" value={query} spellCheck={false}
                  onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} className="st-input w-full select-text" style={{ paddingLeft: 31, paddingRight: 26 }} />
                {query && (
                  <button type="button" aria-label="Effacer la recherche" onClick={() => { setQuery(""); searchRef.current?.focus(); }}
                    className="st-ghost absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md"><X size={12} /></button>
                )}
              </label>
            </div>
            <div className="scroll-y min-h-0 flex-1 px-3 pb-3 pt-1">
              {GROUPS.map((g) => (
                <div key={g.title} className="mb-2.5">
                  {g.title && <div className="st-wide px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold mono-dim">{g.title}</div>}
                  {g.pages.map((p) => {
                    const I = p.icon;
                    return (
                      <button key={p.id} type="button" title={p.label} aria-current={p.id === page && !searching ? "page" : undefined} onClick={() => go(p.id)} className="st-nav">
                        <span className="st-nav-ico" style={{ background: p.tint }}><I size={14.5} strokeWidth={2.1} /></span>
                        <span className="st-wide min-w-0 truncate">{p.label}</span>
                        {p.keys && <span className="st-wide ml-auto"><ModifiedDot keys={p.keys} /></span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <header data-tauri-drag-region className="flex h-12 shrink-0 items-center justify-between pl-7 pr-2">
              <span data-tauri-drag-region className="pointer-events-none text-[12px] mono-dim">Halo {BUILD}</span>
              <div className="flex items-center gap-0.5">
                <SavedBadge />
                <HistoryButtons />
                <button type="button" aria-label="Fermer" title="Fermer (Échap)" onClick={() => call("hide_settings")}
                  className="st-ghost ml-1.5 flex h-7 w-7 items-center justify-center rounded-full transition-colors" style={{ background: "var(--surface-3)" }}><X size={14} strokeWidth={2.4} /></button>
              </div>
            </header>
            <main ref={mainRef} className="scroll-y min-w-0 flex-1 px-7 pb-10 pt-2">
              <div className="st-page">
                {searching ? (
                  <div>
                    <h1 className="mb-1 px-1 text-[24px] font-bold tracking-[-0.01em]">Recherche</h1>
                    <p className="mb-4 px-1 text-[12.5px] mono-dim">{index === null ? "Préparation de l'index…" : results.length ? `${results.length} réglage${results.length > 1 ? "s" : ""} trouvé${results.length > 1 ? "s" : ""}. ↑ ↓ pour choisir, Entrée pour ouvrir.` : `Aucun réglage ne correspond à « ${query.trim()} ». Essaie un mot plus court.`}</p>
                    {results.length > 0 && (
                      <div className="st-card">
                        {results.map((r, i) => {
                          const P = PAGES.find((p) => p.id === r.page)!, I = P.icon;
                          return (
                            <button key={r.page + r.label + i} type="button" data-result={i} onClick={() => open(r)} onMouseMove={() => setSel(i)}
                              className="flex w-full items-center gap-3 px-4 py-2.5 text-left" style={{ background: i === sel ? "color-mix(in srgb, var(--accent) 16%, transparent)" : "transparent" }}>
                              <span className="st-nav-ico" style={{ background: P.tint }}><I size={14.5} strokeWidth={2.1} /></span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13.5px] font-medium">{r.label}</span>
                                <span className="block truncate text-[12px] mono-dim">{r.section === "Page" ? "Page" : `${P.label} › ${r.section}`}{r.hint ? ` · ${r.hint}` : ""}</span>
                              </span>
                              {i === sel && <CornerDownLeft size={14} className="shrink-0 mono-dim" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <motion.div key={page} initial={mo.off ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: mo.dur(0.2), ease: [0.2, 0.8, 0.2, 1] }}>
                    {renderPage(page, visible, focusWidget)}
                  </motion.div>
                )}
              </div>
            </main>
          </div>
          {/* Montage unique, hors écran, de toutes les pages pour construire l'index de recherche */}
          {needIndex && (
            <ActiveContext.Provider value={false}>
              <div ref={probe} aria-hidden className="hidden">
                {PAGES.map((p) => <div key={p.id} data-page={p.id}>{renderPage(p.id, false, null)}</div>)}
              </div>
            </ActiveContext.Provider>
          )}
        </div>
      </NavContext.Provider>
    </ActiveContext.Provider>
  );
});
