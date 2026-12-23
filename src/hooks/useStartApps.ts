import { useCallback, useEffect, useState } from "react";
import { call, on } from "../lib/tauri";

export interface StartApp { name: string; target: string }

/** Applications installées (menu Démarrer) et leurs icônes (cible → PNG en base64). `apps` vaut null tant que la liste n'est pas arrivée. */
export function useStartApps() {
  const [apps, setApps] = useState<StartApp[] | null>(null);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const loadIcons = useCallback(() => {
    call<Record<string, string>>("get_app_icons").then((m) => { if (m) setIcons((p) => (Object.keys(p).length === Object.keys(m).length ? p : m)); });
  }, []);
  const reload = useCallback(() => {
    call<StartApp[]>("list_start_apps").then((a) => setApps((p) => (a ? (p && JSON.stringify(p) === JSON.stringify(a) ? p : a) : p ?? [])));
    loadIcons();
  }, [loadIcons]);
  useEffect(() => {
    reload();
    return on<boolean>("halo-icons", loadIcons); // de nouvelles icônes sont prêtes (première extraction, application installée depuis)
  }, [reload, loadIcons]);
  return { apps, icons, reload };
}
