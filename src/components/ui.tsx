import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, Info, RotateCcw, TriangleAlert, X } from "lucide-react";
import { call, on } from "../lib/tauri";
import { MOD_LABEL } from "../lib/actions";
import type { ModKey } from "../lib/settings";

/** Section d'une page de Réglages. Les sections hors écran ne sont pas calculées tant qu'on n'y défile pas (pages longues plus fluides). */
export function Section({ title, desc, children, action, plain }: { title: string; desc?: ReactNode; children: ReactNode; action?: ReactNode; plain?: boolean }) {
  return (
    <section className="halo-sec st-sec" data-section={title}>
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          {desc && <p className="mt-0.5 text-[12px] leading-snug mono-dim">{desc}</p>}
        </div>
        {action}
      </div>
      <div className={plain ? "mt-3" : "st-card mt-2.5"}>{children}</div>
    </section>
  );
}

/** Ligne de réglage. `data-setting` / `data-hint` alimentent la recherche dans les Réglages. Cliquer le libellé d'un interrupteur l'actionne. */
export function Row({ label, hint, children, stack, off }: { label: string; hint?: ReactNode; children?: ReactNode; stack?: boolean; off?: boolean }) {
  // `off` : réglage sans effet pour l'instant (grisé, non utilisable) mais toujours visible et retrouvable par la recherche
  const mark = (el: HTMLDivElement | null) => { if (el) { if (off) el.setAttribute("inert", ""); else el.removeAttribute("inert"); } };
  return (
    <div ref={mark} data-setting={label} aria-disabled={off || undefined} className={`st-row ${stack ? "flex-col" : "items-center justify-between"}`} style={{ opacity: off ? 0.42 : 1 }}>
      <div className={`st-row-label min-w-0 ${stack ? "w-full" : "flex-1"}`} onClick={(e) => e.currentTarget.parentElement?.querySelector<HTMLElement>('.st-row-ctl > [role="switch"]')?.click()}>
        <div className="text-[13.5px] font-medium">{label}</div>
        {hint && <div data-hint className="mt-0.5 text-[12px] leading-snug mono-dim">{hint}</div>}
      </div>
      {children !== undefined && <div className={`st-row-ctl ${stack ? "w-full" : "shrink-0"}`}>{children}</div>}
    </div>
  );
}

/** Titre de page avec, en option, un bouton « Rétablir » (deux clics pour confirmer), actif seulement si quelque chose a changé */
export function PageHeader({ title, desc, onReset, resetLabel = "Rétablir", modified = true }: { title: string; desc?: ReactNode; onReset?: () => void; resetLabel?: string; modified?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <div className="mb-6 flex items-start justify-between gap-6 px-1">
      <div className="min-w-0">
        <h1 className="text-[24px] font-bold leading-tight tracking-[-0.01em]">{title}</h1>
        {desc && <p className="mt-1.5 max-w-[56ch] text-[13px] leading-relaxed mono-dim">{desc}</p>}
      </div>
      {onReset && (
        <Btn variant={armed ? "accent" : "default"} disabled={!modified} onClick={() => { if (armed) { setArmed(false); onReset(); } else setArmed(true); }}>
          <RotateCcw size={13} />{armed ? "Confirmer ?" : resetLabel}
        </Btn>
      )}
    </div>
  );
}

/** Encadré d'information ou d'avertissement */
export function Notice({ children, tone = "info", action }: { children: ReactNode; tone?: "info" | "warn"; action?: ReactNode }) {
  const I = tone === "warn" ? TriangleAlert : Info;
  return (
    <div role="note" className="mb-6 flex items-center gap-3 rounded-[14px] border px-4 py-3 text-[12.5px] leading-relaxed"
      style={{ borderColor: tone === "warn" ? "color-mix(in srgb, var(--accent) 55%, transparent)" : "var(--stroke)", background: tone === "warn" ? "color-mix(in srgb, var(--accent) 9%, transparent)" : "var(--surface-2)" }}>
      <I size={16} className="shrink-0 self-start mt-0.5" style={{ color: tone === "warn" ? "var(--accent)" : "var(--text-dim)" }} />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={value} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(!value); }}
      className="st-switch relative h-[26px] w-[46px] rounded-full transition-colors duration-200" style={{ background: value ? "var(--accent)" : "var(--stroke-strong)" }}>
      <span className="halo-switch-knob absolute top-[3px] h-5 w-5 rounded-full bg-white" style={{ left: value ? 23 : 3 }} />
    </button>
  );
}

/** Ligne avec interrupteur */
export function SwitchRow({ label, hint, value, onChange, off }: { label: string; hint?: ReactNode; value: boolean; onChange: (v: boolean) => void; off?: boolean }) {
  return <Row label={label} hint={hint} off={off}><Toggle label={label} value={value} onChange={onChange} /></Row>;
}

/** Carte à choisir (image, titre, description) ; à placer dans un `role="radiogroup"` */
export function Choice({ on, onClick, title, desc, children, footer, label }: { on: boolean; onClick: () => void; title: ReactNode; desc?: ReactNode; children?: ReactNode; footer?: ReactNode; label?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} onClick={onClick} className="st-choice halo-press">
      {children && <div className="st-choice-art">{children}</div>}
      <span className="flex items-start gap-2 px-3 pb-3 pt-2.5">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold leading-tight">{title}</span>
          {desc && <span className="mt-1 block text-[11.5px] leading-snug mono-dim">{desc}</span>}
          {footer}
        </span>
        <span className="mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors"
          style={on ? { background: "var(--accent)", borderColor: "var(--accent)", color: "var(--accent-fg)" } : { borderColor: "var(--stroke-strong)" }}>{on && <Check size={11} strokeWidth={3} />}</span>
      </span>
    </button>
  );
}

/** Curseur fluide : la valeur affichée suit la souris à chaque image, les réglages sont appliqués une fois par image (pas à chaque pixel).
 *  `def` : valeur d'origine ; si elle est donnée, un bouton ↺ (ou un double-clic sur le curseur) la rétablit. */
export function Slider({ value, min, max, step = 1, onChange, label, format, width = 180, def }: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; format?: (v: number) => string; width?: number; def?: number;
}) {
  const [draft, setDraft] = useState(value);
  const held = useRef(false), raf = useRef(0), last = useRef(value), cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => { if (!held.current) { setDraft(value); last.current = value; } }, [value]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const push = (v: number) => {
    last.current = v;
    setDraft(v);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => cb.current(last.current));
  };
  const release = () => {
    if (!held.current) return;
    held.current = false;
    cancelAnimationFrame(raf.current);
    cb.current(last.current); // dernière valeur garantie
  };
  const p = ((draft - min) / (max - min)) * 100;
  const dirty = def !== undefined && Math.abs(value - def) > step / 2;
  return (
    <div className="flex items-center gap-3">
      <input type="range" aria-label={label} min={min} max={max} step={step} value={draft}
        onChange={(e) => push(+e.target.value)}
        onPointerDown={() => { held.current = true; }} onPointerUp={release} onPointerCancel={release} onBlur={release}
        onDoubleClick={def !== undefined ? () => push(def) : undefined}
        className="halo-range" style={{ width, ["--p" as string]: `${p}%` }} />
      <span className="w-14 text-right text-[12.5px] tabular-nums mono-dim">{format ? format(draft) : draft}</span>
      {def !== undefined && (
        <button type="button" aria-label={`Rétablir ${label}`} title="Rétablir la valeur d'origine" disabled={!dirty} onClick={() => push(def)}
          className="st-ghost -mr-1.5 flex h-6 w-6 items-center justify-center rounded-md transition-opacity disabled:opacity-0"><RotateCcw size={12} /></button>
      )}
    </div>
  );
}

/** Choix parmi quelques options ; la pastille de sélection glisse d'une option à l'autre */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false); // pas d'animation au tout premier affichage
  const measure = useCallback(() => {
    const el = wrap.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (el && el.offsetWidth) setPill((p) => (p && p.x === el.offsetLeft && p.w === el.offsetWidth ? p : { x: el.offsetLeft, w: el.offsetWidth }));
  }, []);
  useLayoutEffect(measure, [measure, value, options.length]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const t = requestAnimationFrame(() => setReady(true));
    return () => { ro.disconnect(); cancelAnimationFrame(t); };
  }, [measure]);
  return (
    <div ref={wrap} role="radiogroup" aria-label={label} className="relative flex w-fit rounded-[10px] p-[3px]" style={{ background: "var(--surface-3)" }}>
      {pill && (
        <span aria-hidden className="pointer-events-none absolute bottom-[3px] left-0 top-[3px] rounded-[8px]"
          style={{
            width: pill.w, transform: `translateX(${pill.x}px)`, background: "var(--accent)", boxShadow: "0 1px 3px rgb(0 0 0 / .25)",
            transition: ready ? "transform calc(.28s / var(--speed)) cubic-bezier(.3, 1.2, .5, 1), width calc(.28s / var(--speed)) cubic-bezier(.3, 1.2, .5, 1)" : "none",
          }} />
      )}
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}
          className="relative z-10 flex items-center gap-1.5 whitespace-nowrap rounded-[8px] px-3 py-1.5 text-[12.5px] font-medium transition-colors"
          style={{ color: o.value === value ? "var(--accent-fg)" : "var(--text-dim)" }}>{o.label}</button>
      ))}
    </div>
  );
}

export function Select<T extends string = string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <span className="relative inline-flex max-w-full">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className="st-select">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 mono-dim" />
    </span>
  );
}

export function TextInput({ value, onChange, placeholder, label, width = 260 }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label: string; width?: number | string;
}) {
  return (
    <input type="text" aria-label={label} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => onChange(e.target.value)}
      style={{ width }} className="st-input select-text" />
  );
}

export function Btn({ children, onClick, variant = "default", disabled, label }: {
  children: ReactNode; onClick: () => void; variant?: "default" | "accent" | "danger"; disabled?: boolean; label?: string;
}) {
  const st = variant === "accent" ? { background: "var(--accent)", color: "var(--accent-fg)" }
    : variant === "danger" ? { background: "transparent", color: "var(--accent)", border: "1px solid var(--stroke-strong)" }
    : { background: "var(--surface-3)", color: "var(--text)" };
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="halo-press flex items-center gap-1.5 whitespace-nowrap rounded-[9px] px-3 py-[7px] text-[12.5px] font-semibold hover:brightness-110 disabled:opacity-40" style={st}>{children}</button>
  );
}

// ───────────── Raccourcis clavier ─────────────
const KEY_LABEL: Record<string, string> = { Shift: "Maj", Tab: "Tab", Backspace: "Retour", Minus: "−", Equal: "=", BracketLeft: "[", BracketRight: "]", Comma: ",", Period: ".", Slash: "/", Print: "Impr. écran", Space: "Espace", Up: "↑", Down: "↓", Left: "←", Right: "→", Enter: "Entrée", Delete: "Suppr", Insert: "Inser", PageUp: "Page ↑", PageDown: "Page ↓", Home: "Début", End: "Fin" };

/** Une touche sous forme de pastille */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="st-kbd">{children}</kbd>
  );
}

// Ce qui est réellement imprimé sur les touches de ponctuation (« ) » et non « - » sur un clavier AZERTY)
let printed: Record<string, string> | null = null;
export function usePrintedKeys(): Record<string, string> {
  const [m, setM] = useState(printed);
  useEffect(() => {
    if (printed) return;
    const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    kb?.getLayoutMap?.().then((map) => {
      printed = {};
      for (const c of ["Minus", "Equal", "BracketLeft", "BracketRight", "Comma", "Period", "Slash"]) { const v = map.get(c); if (v) printed[c] = v.toUpperCase(); }
      setM(printed);
    }).catch(() => {});
  }, []);
  return m ?? {};
}

/** « Ctrl+Alt+K » → pastilles ; `mod` : touche représentée par « Mod » */
export function KeyCombo({ accel, mod = "win" }: { accel: string; mod?: ModKey }) {
  const keys = usePrintedKeys();
  if (!accel) return <span className="text-xs mono-dim">Désactivé</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {accel.split("+").flatMap((k) => (k === "Mod" ? MOD_LABEL[mod].split("+") : [mod === "ctrlalt" && k === "Ctrl" ? "Win" : k])).map((k, i) => <Kbd key={i}>{keys[k] ?? KEY_LABEL[k] ?? k}</Kbd>)}
    </span>
  );
}

const NAMED_KEYS: Record<string, string> = {
  Space: "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Enter: "Enter", Tab: "Tab",
  Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert", Delete: "Delete",
};

/** Touche principale d'un événement clavier, ou null (touche de modification seule, touche non gérée).
 *  Les lettres suivent la touche réellement imprimée (AZERTY compris), comme le fait l'enregistrement du raccourci global. */
export function keyFromEvent(e: KeyboardEvent): string | null {
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.code)) return e.code;
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  if (/^Numpad\d$/.test(e.code)) return null;
  if (NAMED_KEYS[e.code]) return NAMED_KEYS[e.code];
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  return null;
}

/** Accélérateur (« Ctrl+Alt+K ») pour un événement clavier ; une touche de fonction peut être seule, les autres exigent Ctrl, Alt ou Maj */
export function accelFromEvent(e: KeyboardEvent): string | null {
  const key = keyFromEvent(e);
  if (!key) return null;
  const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean) as string[];
  if (!mods.length && !/^F\d+$/.test(key)) return null;
  return [...mods, key].join("+");
}

/** Champ d'enregistrement d'un raccourci : clic, puis on appuie sur la combinaison voulue (Échap : annuler · Retour arrière : désactiver) */
export function ShortcutInput({ value, onChange, label, def }: { value: string; onChange: (v: string) => void; label: string; def: string }) {
  const [rec, setRec] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!rec) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation(); // Échap ne doit pas fermer la fenêtre Réglages pendant l'enregistrement
      if (e.key === "Escape") { setRec(false); return; }
      if (e.key === "Backspace") { onChange(""); setRec(false); return; }
      const acc = accelFromEvent(e);
      if (acc) { onChange(acc); setRec(false); }
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [rec, onChange]);
  return (
    <div className="flex items-center gap-1.5">
      <button ref={btn} type="button" aria-label={label} onClick={() => setRec((r) => !r)} onBlur={() => setRec(false)}
        className="halo-press flex h-8 min-w-36 items-center justify-center rounded-lg border px-3 text-xs"
        style={{ background: "var(--surface-3)", borderColor: rec ? "var(--accent)" : "var(--stroke)", boxShadow: rec ? "0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent)" : "none" }}>
        {rec ? <span className="mono-dim">Appuie sur les touches…</span> : <KeyCombo accel={value} />}
      </button>
      <button type="button" aria-label={`Désactiver ${label}`} title="Désactiver ce raccourci" disabled={!value} onClick={() => onChange("")}
        className="st-ghost flex h-7 w-7 items-center justify-center rounded-md transition-opacity disabled:opacity-0"><X size={13} /></button>
      <button type="button" aria-label={`Rétablir ${label}`} title="Rétablir le raccourci d'origine" disabled={value === def} onClick={() => onChange(def)}
        className="st-ghost flex h-7 w-7 items-center justify-center rounded-md transition-opacity disabled:opacity-0"><RotateCcw size={12} /></button>
    </div>
  );
}

// ───────────── Combinaisons avec la touche Mod (fenêtres) ─────────────
const PUNCT = new Set(["Minus", "Equal", "BracketLeft", "BracketRight", "Comma", "Period", "Slash", "Backspace"]);
/** « Mod+Shift+K » pour un événement clavier, si la touche Mod choisie est enfoncée */
function comboFromEvent(e: KeyboardEvent, mod: ModKey): string | null {
  const key = PUNCT.has(e.code) ? e.code : keyFromEvent(e);
  const held = mod === "win" ? e.metaKey : mod === "alt" ? e.altKey : e.ctrlKey && e.altKey;
  if (!key || !held) return null;
  return ["Mod", mod !== "ctrlalt" && e.ctrlKey && "Ctrl", mod === "win" && e.altKey && "Alt", e.shiftKey && "Shift", key].filter(Boolean).join("+");
}

/** Enregistre une combinaison avec la touche Mod. Le moteur (Rust) suspend les raccourcis et renvoie lui-même la combinaison :
 *  sinon Windows ou Halo réagirait avant cette fenêtre. */
export function useComboRecorder(mod: ModKey, onCombo: (c: string) => void) {
  const [rec, setRec] = useState(false);
  const cb = useRef(onCombo);
  cb.current = onCombo;
  useEffect(() => {
    if (!rec) return;
    const done = (c: string | null) => { if (c) cb.current(c); setRec(false); };
    call("wm_record", { on: true });
    const off = on<string>("halo-combo", (c) => done(c || null));
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { done(null); return; }
      const c = comboFromEvent(e, mod);
      if (c) done(c);
    };
    const blur = () => done(null);
    addEventListener("keydown", onKey, true);
    addEventListener("blur", blur);
    return () => { off(); call("wm_record", { on: false }); removeEventListener("keydown", onKey, true); removeEventListener("blur", blur); };
  }, [rec, mod]);
  return { rec, start: () => setRec(true), stop: () => setRec(false) };
}

/** Pastilles de couleur + choix libre */
export function Swatches({ value, colors, onChange, label }: { value: string; colors: readonly string[]; onChange: (c: string) => void; label: string }) {
  const cur = value.toLowerCase(), own = !colors.some((c) => c.toLowerCase() === cur);
  const ring = (on: boolean): CSSProperties => ({ boxShadow: on ? "0 0 0 2px var(--surface-2), 0 0 0 4px var(--text)" : "inset 0 0 0 1px rgb(128 128 128 / .35)" });
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2.5">
      {colors.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c.toLowerCase() === cur} aria-label={c} onClick={() => onChange(c)}
          className="h-[26px] w-[26px] rounded-full transition-transform hover:scale-110" style={{ background: c, ...ring(c.toLowerCase() === cur) }} />
      ))}
      <label title="Autre couleur" className="relative h-[26px] w-[26px] cursor-pointer overflow-hidden rounded-full transition-transform hover:scale-110"
        style={{ background: own ? value : "conic-gradient(#f43f5e,#f59e0b,#22c55e,#06b6d4,#6366f1,#d946ef,#f43f5e)", ...ring(own) }}>
        <input type="color" aria-label={`${label} : autre couleur`} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
