import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { on } from "../lib/tauri";

/** Une fenêtre ouverte (plusieurs par application) */
export interface AppWin { id: number; pid: number; name: string; title: string; path: string; min: boolean; x: number; y: number; w: number; h: number }

/** Icônes de programmes (chemin → image), demandées une seule fois chacune */
export function useExeIcons(paths: string[]): Record<string, string> {
  const [icons, setIcons] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const key = paths.join("|");
  useEffect(() => {
    for (const path of key.split("|")) {
      if (!path || asked.current.has(path)) continue;
      asked.current.add(path);
      invoke<string | null>("app_icon", { path })
        .then((b) => { if (b && alive.current) setIcons((p) => ({ ...p, [path]: `data:image/png;base64,${b}` })); })
        .catch(() => {});
    }
  }, [key]);
  return icons;
}

/** Fenêtres ouvertes. Relues à intervalle régulier, et aussitôt que le moteur signale un changement. */
export function useRunningApps(intervalMs = 2500, active = true): AppWin[] {
  const [apps, setApps] = useState<AppWin[]>([]);
  useEffect(() => {
    if (!active) return;
    let alive = true, timer = 0, soon = 0, busy = false;
    const loop = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      try {
        const list = await invoke<AppWin[]>("list_windows");
        if (alive) setApps((p) => (JSON.stringify(p) === JSON.stringify(list) ? p : list));
      } catch { /* réessaie au prochain tour */ }
      busy = false;
      if (alive) timer = window.setTimeout(loop, intervalMs); // pas de requêtes qui se chevauchent
    };
    loop();
    const off = on("halo-wm", () => { clearTimeout(soon); soon = window.setTimeout(loop, 120); });
    return () => { alive = false; clearTimeout(timer); clearTimeout(soon); off(); };
  }, [intervalMs, active]);
  return apps;
}
