import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { readableOn } from "./color";
import { schemeVars } from "./schemes";
import { useSettings, type FontChoice, type PerfMode, type Settings } from "./settings";

export const FONT_STACKS: Record<FontChoice, string> = {
  inter: `"Inter Variable", system-ui, sans-serif`,
  ubuntu: `"Ubuntu Sans Variable", "Ubuntu", "Segoe UI", system-ui, sans-serif`,
  system: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif`,
  serif: `Georgia, "Times New Roman", serif`,
  mono: `"Cascadia Code", "JetBrains Mono", Consolas, "DejaVu Sans Mono", monospace`,
};

// ───────────── Batterie (Battery Status API : WebView2 / Chromium ; absente sous WebKitGTK) ─────────────
interface BatteryLike { charging: boolean; level: number; addEventListener(t: string, cb: () => void): void }
let bat: { charging: boolean; level: number } | null = null;
const batSubs = new Set<() => void>();
let batStarted = false;
function startBattery() {
  if (batStarted) return;
  batStarted = true;
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
  nav.getBattery?.().then((b) => {
    const upd = () => { bat = { charging: b.charging, level: b.level }; batSubs.forEach((f) => f()); };
    b.addEventListener("chargingchange", upd);
    b.addEventListener("levelchange", upd);
    upd();
  }).catch(() => {});
}
const subBat = (cb: () => void) => { batSubs.add(cb); return () => { batSubs.delete(cb); }; };

/** Mode de performance réellement appliqué : celui des Réglages, ou « économie » quand l'économie automatique se déclenche (sur batterie / batterie faible) */
export function usePerf(): PerfMode {
  const perf = useSettings((s) => s.motion.perf);
  const auto = useSettings((s) => s.motion.autoEco);
  const b = useSyncExternalStore(subBat, () => bat);
  useEffect(() => { if (auto !== "off") startBattery(); }, [auto]);
  if (perf === "economy") return perf;
  const eco = !!b && !b.charging && (auto === "battery" || (auto === "low" && b.level <= 0.2));
  return eco ? "economy" : perf;
}

type ThemeSrc = Pick<Settings, "scheme" | "accent" | "glass" | "blur" | "radius" | "glassFx" | "a11y" | "font">;

/** Toutes les variables CSS d'une allure : posées sur <html> par useApplyTheme, ou sur un aperçu (classe « halo-theme ») */
export function themeVars(s: ThemeSrc, dark: boolean, perf: PerfMode = "balanced"): Record<string, string> {
  const solid = s.a11y.solid, eco = perf === "economy"; // économie : flou plafonné et sans saturation (le plus gros coût en GPU)
  return {
    ...schemeVars(s.scheme, dark, s.a11y.contrast),
    "--accent": s.accent, "--accent-fg": readableOn(s.accent),
    // « Réduire la transparence » : verre quasi opaque et sans flou
    "--glass-a": String(solid ? 0.94 : s.glass), "--glass-strong-a": String(solid ? 0.98 : Math.min(0.97, s.glass + 0.26)),
    "--blur": (solid ? 0 : eco ? Math.min(s.blur, 10) : s.blur) + "px", "--glass-sat": (eco || solid ? 100 : s.glassFx.saturate) + "%",
    "--border-k": String(s.glassFx.border), "--shadow-k": String(s.glassFx.shadow),
    "--radius": s.radius + "px", "--font": FONT_STACKS[s.font],
  };
}

/** Applique thème, accent, transparence, flou, police et accessibilité sur <html> (utilisé par les 5 fenêtres) */
export function useApplyTheme() {
  const theme = useSettings((s) => s.theme);
  const scheme = useSettings((s) => s.scheme);
  const accent = useSettings((s) => s.accent);
  const glass = useSettings((s) => s.glass);
  const blur = useSettings((s) => s.blur);
  const radius = useSettings((s) => s.radius);
  const fx = useSettings((s) => s.glassFx);
  const motion = useSettings((s) => s.motion);
  const font = useSettings((s) => s.font);
  const a11y = useSettings((s) => s.a11y);
  const perf = usePerf();
  const [sysDark, setSysDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setSysDark(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);

  const dark = theme === "auto" ? sysDark : theme === "dark";

  useLayoutEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = dark ? "dark" : "light";
    r.style.colorScheme = dark ? "dark" : "light";
    for (const [k, v] of Object.entries(themeVars({ scheme, accent, glass, blur, radius, glassFx: fx, a11y, font }, dark, perf))) r.style.setProperty(k, v);
    r.style.setProperty("--speed", String(motion.level === "off" ? 1 : motion.speed));
    r.dataset.motion = motion.level;
    r.dataset.perf = perf;
    r.dataset.contrast = a11y.contrast ? "1" : "0";
  }, [dark, scheme, accent, glass, blur, radius, fx, motion.level, motion.speed, perf, font, a11y]);

  return dark;
}
