// Ambiances prêtes à l'emploi : une allure complète en un clic. Les épingles, les widgets posés et les fonds importés ne sont jamais touchés.
import { DEFAULTS, type Look, type Settings } from "./settings";

export interface Ambiance { id: string; name: string; desc: string; tags: string[]; look: (s: Settings) => Look }

const D = DEFAULTS;
const glassFlat = { saturate: 100, border: 1, shadow: 0.6 };
/** Garde l'heure 12/24 h, la langue, le son du fond… : ce sont des préférences, pas une allure */
const wall = (s: Settings, p: Partial<Settings["wallpaper"]>): Settings["wallpaper"] => ({ ...D.wallpaper, sound: s.wallpaper.sound, volume: s.wallpaper.volume, ...p });
const tile = (s: Settings, p: Partial<Settings["tiling"]>): Settings["tiling"] => ({ ...D.tiling, rules: s.tiling.rules, ...p });

export const AMBIANCES: Ambiance[] = [
  {
    id: "ubuntu-niri", name: "Ubuntu + niri", desc: "Panneau d'Ubuntu à gauche, barre noire, fenêtres en colonnes défilantes et touche Super.", tags: ["Pavage", "Espaces", "Yaru"],
    look: (s) => ({
      theme: "dark", scheme: "yaru", accent: "#e95420", font: "ubuntu", glass: 0.88, blur: 12, radius: 14, glassFx: glassFlat,
      clock: { ...s.clock, date: true, dateStyle: "short", weekday: true },
      topbar: { ...D.topbar, bg: "solid", menu: false, activities: true, workspaces: "dots", title: true, clockPos: "center", search: false, background: false },
      dock: { ...D.dock, pos: "left", mode: "panel", bg: "glass", size: 48, gap: 6, magnify: false, iconRadius: 24, separator: true, search: false, settings: false, apps: true, indicator: "dot" },
      tiling: tile(s, { on: true, gap: 10, ring: true, corners: "round" }),
      keys: { ...s.keys, mod: "win", tap: "overview", wheel: true },
      overview: { ...D.overview, hotCorner: true },
      wallpaper: wall(s, { id: "aubergine", dim: 0.12, animated: true }),
    }),
  },
  {
    id: "niri", name: "niri épuré", desc: "Aucun dock visible, grands espacements, liseré coloré : tout au clavier.", tags: ["Pavage", "Clavier"],
    look: (s) => ({
      theme: "dark", scheme: "tokyo", accent: "#7aa2f7", font: "inter", glass: 0.7, blur: 20, radius: 12, glassFx: { saturate: 120, border: 1, shadow: 0.8 },
      topbar: { ...D.topbar, bg: "none", menu: false, activities: false, workspaces: "numbers", title: true, clockPos: "center", search: false, background: false, power: false, label: false },
      dock: { ...D.dock, autohide: true, apps: true, size: 46, settings: false },
      tiling: tile(s, { on: true, gap: 16, peek: 24, center: "overflow", centerSingle: true, ring: true, corners: "round" }),
      keys: { ...s.keys, mod: "win", tap: "overview", wheel: true },
      overview: { ...D.overview, hotCorner: true },
      wallpaper: wall(s, { id: "strips", dim: 0.2 }),
    }),
  },
  {
    id: "ubuntu", name: "Ubuntu classique", desc: "Le même habillage, avec des fenêtres libres comme sous Windows.", tags: ["Yaru", "Panneau"],
    look: (s) => ({
      theme: "dark", scheme: "yaru", accent: "#e95420", font: "ubuntu", glass: 0.88, blur: 12, radius: 14, glassFx: glassFlat,
      topbar: { ...D.topbar, bg: "solid", menu: false, activities: true, workspaces: "none", title: true, clockPos: "center", search: false, background: true },
      dock: { ...D.dock, pos: "left", mode: "panel", size: 48, gap: 6, magnify: false, iconRadius: 24, search: false, settings: false, apps: true },
      tiling: { ...s.tiling, on: false },
      keys: { ...s.keys, tap: "overview" },
      overview: { ...D.overview, hotCorner: true },
      wallpaper: wall(s, { id: "aubergine", dim: 0.12 }),
    }),
  },
  {
    id: "gnome", name: "GNOME clair", desc: "Adwaita clair, dock en bas qui s'efface, coins ronds.", tags: ["Clair", "Adwaita"],
    look: (s) => ({
      theme: "light", scheme: "adwaita", accent: "#3584e4", font: "inter", glass: 0.82, blur: 24, radius: 20, glassFx: { saturate: 120, border: 0.8, shadow: 0.8 },
      topbar: { ...D.topbar, bg: "glass", menu: false, activities: true, workspaces: "dots", title: false, clockPos: "center", search: false, background: false },
      dock: { ...D.dock, autohide: true, apps: true, magnify: false, search: false, settings: false },
      tiling: { ...s.tiling, on: false },
      keys: { ...s.keys, tap: "overview" },
      overview: { ...D.overview, hotCorner: true },
      wallpaper: wall(s, { id: "paper", dim: 0 }),
    }),
  },
  {
    id: "catppuccin", name: "Catppuccin", desc: "Pastels sur nuit douce, colonnes centrées.", tags: ["Pavage", "Pastel"],
    look: (s) => ({
      theme: "dark", scheme: "catppuccin", accent: "#cba6f7", font: "inter", glass: 0.66, blur: 26, radius: 18, glassFx: { saturate: 130, border: 1, shadow: 0.9 },
      topbar: { ...D.topbar, workspaces: "numbers", clockPos: "center", title: false, activities: false },
      dock: { ...D.dock, magnify: true, zoom: 1.35, apps: true },
      tiling: tile(s, { on: true, gap: 14, center: "always", ring: true, corners: "round" }),
      keys: { ...s.keys, mod: "win", tap: "overview" },
      wallpaper: wall(s, { id: "strips", dim: 0.18, seed: 21 }),
    }),
  },
  {
    id: "halo", name: "Halo d'origine", desc: "Verre graphite, dock à loupe, fenêtres libres.", tags: ["Verre", "Loupe"],
    look: (s) => ({
      theme: D.theme, scheme: D.scheme, accent: D.accent, font: D.font, glass: D.glass, blur: D.blur, radius: D.radius, glassFx: D.glassFx,
      topbar: D.topbar, dock: D.dock, tiling: { ...s.tiling, on: false }, keys: { ...s.keys, tap: D.keys.tap }, overview: D.overview,
      wallpaper: wall(s, {}),
    }),
  },
];

/** Ambiance fournie qui correspond aux réglages actuels (l'essentiel : palette, dock, pavage, fond) */
export function currentAmbiance(s: Settings): string | null {
  for (const a of AMBIANCES) {
    const l = a.look(s);
    if (l.scheme === s.scheme && l.theme === s.theme && l.accent === s.accent && l.font === s.font && l.tiling?.on === s.tiling.on
      && l.dock?.pos === s.dock.pos && l.dock?.mode === s.dock.mode && l.dock?.autohide === s.dock.autohide && l.wallpaper?.id === s.wallpaper.id) return a.id;
  }
  return null;
}
