import { hexToRgb } from "./color";

/** Palettes de surfaces : fonds des panneaux, cartes, verre et texte. L'accent reste réglable à part. */
export const SCHEME_IDS = ["halo", "yaru", "adwaita", "catppuccin", "nord", "gruvbox", "tokyo", "rose", "black"] as const;
export type SchemeId = (typeof SCHEME_IDS)[number];

interface Tones { bg: string; card: string; raised: string; glass: string; strong: string; text: string; ink: string }
export interface Scheme { id: SchemeId; name: string; desc: string; accent: string; dark: Tones; light: Tones }

const LIGHT: Tones = { bg: "#f2f2f4", card: "#ffffff", raised: "#e8e8ec", glass: "#ffffff", strong: "#fafafc", text: "#1d1d1f", ink: "#ffffff" };

export const SCHEMES: Scheme[] = [
  { id: "halo", name: "Halo", desc: "Graphite et crème", accent: "#e5484d", light: LIGHT,
    dark: { bg: "#131517", card: "#1b1e21", raised: "#25292d", glass: "#3a4044", strong: "#2c3135", text: "#f1e6d2", ink: "#0e0f10" } },
  { id: "yaru", name: "Yaru", desc: "Le gris d'Ubuntu", accent: "#e95420",
    dark: { bg: "#1d1d1d", card: "#292929", raised: "#383838", glass: "#303030", strong: "#262626", text: "#f7f7f7", ink: "#111111" },
    light: { bg: "#fafafa", card: "#ffffff", raised: "#ebebeb", glass: "#ffffff", strong: "#fafafa", text: "#1d1d1d", ink: "#ffffff" } },
  { id: "adwaita", name: "Adwaita", desc: "GNOME d'origine", accent: "#3584e4",
    dark: { bg: "#222226", card: "#2e2e32", raised: "#3d3d42", glass: "#36363a", strong: "#2e2e32", text: "#ffffff", ink: "#1a1a1e" },
    light: { bg: "#fafafb", card: "#ffffff", raised: "#e6e6ea", glass: "#ffffff", strong: "#fafafb", text: "#323236", ink: "#ffffff" } },
  { id: "catppuccin", name: "Catppuccin", desc: "Mocha · Latte", accent: "#cba6f7",
    dark: { bg: "#1e1e2e", card: "#28283d", raised: "#363850", glass: "#313244", strong: "#24243a", text: "#cdd6f4", ink: "#11111b" },
    light: { bg: "#eff1f5", card: "#ffffff", raised: "#dce0e8", glass: "#ffffff", strong: "#f4f5f8", text: "#4c4f69", ink: "#ffffff" } },
  { id: "nord", name: "Nord", desc: "Bleu arctique", accent: "#88c0d0",
    dark: { bg: "#2e3440", card: "#373e4c", raised: "#465064", glass: "#434c5e", strong: "#333a47", text: "#eceff4", ink: "#242933" },
    light: { bg: "#eceff4", card: "#ffffff", raised: "#dbe1ec", glass: "#ffffff", strong: "#f3f5f9", text: "#2e3440", ink: "#ffffff" } },
  { id: "gruvbox", name: "Gruvbox", desc: "Rétro et chaleureux", accent: "#fe8019",
    dark: { bg: "#242424", card: "#302e2c", raised: "#423d39", glass: "#3c3836", strong: "#2d2b29", text: "#ebdbb2", ink: "#1d2021" },
    light: { bg: "#f9f0cf", card: "#fdf6dd", raised: "#ebdbb2", glass: "#fdf6dd", strong: "#f9f0cf", text: "#3c3836", ink: "#fbf1c7" } },
  { id: "tokyo", name: "Tokyo Night", desc: "Néon et encre", accent: "#7aa2f7",
    dark: { bg: "#1a1b26", card: "#222433", raised: "#313650", glass: "#2b2f45", strong: "#1f2130", text: "#c0caf5", ink: "#13141c" },
    light: { bg: "#e6e7ed", card: "#f7f7fa", raised: "#d5d8e4", glass: "#f7f7fa", strong: "#eeeff4", text: "#343b58", ink: "#ffffff" } },
  { id: "rose", name: "Rosé Pine", desc: "Pin et rose fané", accent: "#ebbcba",
    dark: { bg: "#191724", card: "#211f30", raised: "#312d47", glass: "#2a273f", strong: "#1f1d2e", text: "#e0def4", ink: "#12101b" },
    light: { bg: "#faf4ed", card: "#fffaf3", raised: "#f0e6de", glass: "#fffaf3", strong: "#faf4ed", text: "#575279", ink: "#ffffff" } },
  { id: "black", name: "Noir", desc: "Noir pur (OLED)", accent: "#8d8d8d", light: LIGHT,
    dark: { bg: "#000000", card: "#0e0e0e", raised: "#1f1f1f", glass: "#161616", strong: "#050505", text: "#f5f5f5", ink: "#000000" } },
];
export const schemeOf = (id: string): Scheme => SCHEMES.find((s) => s.id === id) ?? SCHEMES[0];

const trip = (h: string) => hexToRgb(h).join(" ");

/** Variables CSS d'une palette, pour <html> ou pour un aperçu (classe « halo-theme ») */
export function schemeVars(id: string, dark: boolean, contrast = false): Record<string, string> {
  const t = dark ? schemeOf(id).dark : schemeOf(id).light;
  return {
    "--ink": t.ink, "--glass-rgb": trip(t.glass), "--glass-strong-rgb": trip(t.strong),
    "--text": t.text, "--text-dim": `color-mix(in srgb, ${t.text} ${contrast ? 90 : 64}%, transparent)`,
    "--surface": t.bg, "--surface-2": t.card, "--surface-3": t.raised,
    "--stroke-rgb": dark ? "255 255 255" : "0 0 0",
    "--stroke-a": contrast ? "0.38" : dark ? "0.10" : "0.08", "--stroke-strong-a": contrast ? "0.62" : dark ? "0.18" : "0.16",
    "--shadow-a": dark ? "0.35" : "0.15", "--shadow-hl": dark ? "0.06" : "0.7",
  };
}
