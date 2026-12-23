import type { Settings } from "./settings";

export type DockCfg = Settings["dock"];

/** Encombrement du dock. `base` : taille réelle des icônes (réduite quand il y en a trop pour l'écran) */
export function dockMetrics(d: DockCfg, tiling: boolean, base = d.size) {
  const side = d.pos !== "bottom", panel = d.mode === "panel";
  /** Épaisseur de la barre : marges, icône et points */
  const thick = base + (panel ? 20 : side ? 24 : 30);
  const margin = panel ? 0 : 8;
  return {
    side, panel, thick, margin,
    /** Bord laissé libre par les fenêtres. Le pavage ajoute déjà son propre espacement. */
    reserve: d.on && !d.autohide ? thick + margin + (panel || tiling ? 0 : 6) : 0,
  };
}

/** Taille des icônes pour que `n` éléments tiennent dans `room` pixels */
export const dockIconSize = (d: DockCfg, n: number, room: number) =>
  Math.max(22, Math.min(d.size, Math.floor(room / Math.max(1, n)) - d.gap));
