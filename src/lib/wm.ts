import { useEffect, useState } from "react";
import { call, inTauri, on } from "./tauri";
import { resolveBindings } from "./actions";
import { useSettings } from "./settings";
import { useMotion } from "./motion";

// ───────────── État du gestionnaire de fenêtres (Rust, src-tauri/src/wm) ─────────────
export interface WmWin { id: number; title: string; exe: string; path: string; float: boolean; x: number; y: number; w: number; h: number; min: boolean }
export interface WmSpace { key: number; n: number; active: boolean; wins: WmWin[]; focus: number }
export interface WmOut { name: string; w: number; h: number; x: number; y: number; active: boolean; spaces: WmSpace[] }
export interface WmState {
  /** Le système sait ranger les fenêtres (Windows) */
  supported: boolean;
  on: boolean;
  outs: WmOut[];
  focus: { id: number; title: string; exe: string } | null;
  /** Programmes en administrateur que Halo ne peut pas déplacer */
  elevated: string[];
}

let state: WmState | null = null;
const subs = new Set<() => void>();
let started = false;
function start() {
  if (started || !inTauri) return;
  started = true;
  const put = (s: WmState | undefined) => { if (s) { state = s; subs.forEach((f) => f()); } };
  on<WmState>("halo-wm", put);
  call<WmState>("wm_state").then((s) => { if (!state) put(s); });
}

/** Écrans, espaces et fenêtres vus par le moteur ; null hors de l'application ou avant la première réponse */
export function useWm(): WmState | null {
  const [s, setS] = useState(state);
  useEffect(() => {
    start();
    const f = () => setS(state);
    subs.add(f); f();
    return () => { subs.delete(f); };
  }, []);
  return s;
}

export const wmAction = (action: string) => { call("wm_action", { action }); };

/** À appeler dans UNE seule fenêtre (barre du haut principale) : transmet au moteur les réglages et les combinaisons de touches */
export function useWmConfig() {
  const t = useSettings((s) => s.tiling);
  const k = useSettings((s) => s.keys);
  const accent = useSettings((s) => s.accent);
  const mo = useMotion();
  const ms = !t.anim || mo.off ? 0 : Math.round((mo.reduced ? 90 : 190) / mo.speed);
  useEffect(() => {
    call("wm_config", { cfg: {
      on: t.on, gap: t.gap, peek: t.peek, width: t.width, presets: t.presets, center: t.center, centerSingle: t.centerSingle, verticalWs: t.verticalWs,
      ring: t.ring ? t.ringColor || accent : "", corners: t.corners, anim: ms, followMouse: t.followMouse, cursor: t.cursor,
      rules: t.rules.map(({ exe, title, mode, width, ws }) => ({ exe, title, mode, width, ws })),
      modKey: k.mod, tap: k.tap, wheel: k.wheel, binds: resolveBindings(k).map((b) => [b.keys, b.action]),
    } });
  }, [t, k, accent, ms]);
}
