// Actions de fenêtres pilotées par la touche Mod (Windows par défaut), avec les combinaisons d'origine de niri.
// La liste sert à trois endroits : le moteur Rust (combinaisons résolues), la page Raccourcis et l'aide-mémoire à l'écran.
import type { KeysCfg } from "./settings";

export interface WmAction { id: string; label: string; hint?: string; keys: string[] }
export interface WmGroup { id: string; title: string; actions: WmAction[] }

export const WM_GROUPS: WmGroup[] = [
  { id: "apps", title: "Ouvrir", actions: [
    { id: "overview", label: "Vue d'ensemble", hint: "Tous les espaces de travail et leurs fenêtres.", keys: ["Mod+O", "Mod+Tab"] },
    { id: "apps", label: "Grille d'applications", keys: ["Mod+A"] },
    { id: "search", label: "Recherche", keys: ["Mod+D"] },
    { id: "terminal", label: "Terminal", keys: ["Mod+T", "Mod+Enter"] },
    { id: "cheatsheet", label: "Aide-mémoire des raccourcis", keys: ["Mod+Shift+Slash", "Mod+F1"] },
  ] },
  { id: "focus", title: "Se déplacer", actions: [
    { id: "focus-left", label: "Colonne de gauche", keys: ["Mod+Left", "Mod+H"] },
    { id: "focus-right", label: "Colonne de droite", keys: ["Mod+Right"] },
    { id: "focus-up", label: "Fenêtre du dessus, ou espace précédent", keys: ["Mod+Up", "Mod+K"] },
    { id: "focus-down", label: "Fenêtre du dessous, ou espace suivant", keys: ["Mod+Down", "Mod+J"] },
    { id: "focus-first", label: "Première colonne", keys: ["Mod+Home"] },
    { id: "focus-last", label: "Dernière colonne", keys: ["Mod+End"] },
    { id: "out-left", label: "Écran de gauche", keys: ["Mod+Shift+Left"] },
    { id: "out-right", label: "Écran de droite", keys: ["Mod+Shift+Right"] },
    { id: "out-up", label: "Écran du dessus", keys: ["Mod+Shift+Up"] },
    { id: "out-down", label: "Écran du dessous", keys: ["Mod+Shift+Down"] },
  ] },
  { id: "move", title: "Déplacer la fenêtre", actions: [
    { id: "move-left", label: "Colonne vers la gauche", keys: ["Mod+Ctrl+Left", "Mod+Ctrl+H"] },
    { id: "move-right", label: "Colonne vers la droite", keys: ["Mod+Ctrl+Right", "Mod+Ctrl+L"] },
    { id: "move-up", label: "Vers le haut, ou espace précédent", keys: ["Mod+Ctrl+Up", "Mod+Ctrl+K"] },
    { id: "move-down", label: "Vers le bas, ou espace suivant", keys: ["Mod+Ctrl+Down", "Mod+Ctrl+J"] },
    { id: "move-first", label: "Colonne tout à gauche", keys: ["Mod+Ctrl+Home"] },
    { id: "move-last", label: "Colonne tout à droite", keys: ["Mod+Ctrl+End"] },
    { id: "move-out-left", label: "Vers l'écran de gauche", keys: ["Mod+Ctrl+Shift+Left"] },
    { id: "move-out-right", label: "Vers l'écran de droite", keys: ["Mod+Ctrl+Shift+Right"] },
    { id: "move-out-up", label: "Vers l'écran du dessus", keys: ["Mod+Ctrl+Shift+Up"] },
    { id: "move-out-down", label: "Vers l'écran du dessous", keys: ["Mod+Ctrl+Shift+Down"] },
  ] },
  { id: "spaces", title: "Espaces de travail", actions: [
    { id: "ws-down", label: "Espace suivant", keys: ["Mod+PageDown", "Mod+U"] },
    { id: "ws-up", label: "Espace précédent", keys: ["Mod+PageUp", "Mod+I"] },
    { id: "ws-n", label: "Aller à l'espace 1 à 9", hint: "Les neuf chiffres suivent la même combinaison.", keys: ["Mod+1"] },
    { id: "move-ws-n", label: "Envoyer la colonne vers l'espace 1 à 9", hint: "Les neuf chiffres suivent la même combinaison.", keys: ["Mod+Ctrl+1"] },
    { id: "move-ws-down", label: "Envoyer la colonne à l'espace suivant", keys: ["Mod+Ctrl+PageDown", "Mod+Ctrl+U"] },
    { id: "move-ws-up", label: "Envoyer la colonne à l'espace précédent", keys: ["Mod+Ctrl+PageUp", "Mod+Ctrl+I"] },
    { id: "ws-last", label: "Revenir au dernier espace utilisé", keys: ["Mod+Backspace"] },
    { id: "shift-ws-down", label: "Descendre cet espace dans la liste", keys: ["Mod+Shift+PageDown", "Mod+Shift+U"] },
    { id: "shift-ws-up", label: "Monter cet espace dans la liste", keys: ["Mod+Shift+PageUp", "Mod+Shift+I"] },
  ] },
  { id: "size", title: "Taille", actions: [
    { id: "width-next", label: "Largeur prédéfinie suivante", hint: "⅓, ½, ⅔… (Réglages › Pavage).", keys: ["Mod+R"] },
    { id: "width-prev", label: "Largeur prédéfinie précédente", keys: ["Mod+Shift+R"] },
    { id: "wider", label: "Élargir de 10 %", keys: ["Mod+Equal"] },
    { id: "narrower", label: "Rétrécir de 10 %", keys: ["Mod+Minus"] },
    { id: "maximize", label: "Colonne en pleine largeur", keys: ["Mod+F"] },
    { id: "expand", label: "Occuper la place libre", keys: ["Mod+Ctrl+F"] },
    { id: "fullscreen", label: "Plein écran", hint: "Couvre aussi la barre et le dock.", keys: ["Mod+Shift+F"] },
    { id: "center", label: "Centrer la colonne", keys: ["Mod+C"] },
    { id: "taller", label: "Agrandir en hauteur", keys: ["Mod+Shift+Equal"] },
    { id: "shorter", label: "Réduire en hauteur", keys: ["Mod+Shift+Minus"] },
    { id: "reset-height", label: "Hauteurs égales", keys: ["Mod+Ctrl+R"] },
  ] },
  { id: "column", title: "Colonnes et fenêtres", actions: [
    { id: "close", label: "Fermer la fenêtre", keys: ["Mod+Q"] },
    { id: "consume-left", label: "Rejoindre ou quitter la colonne, à gauche", keys: ["Mod+BracketLeft"] },
    { id: "consume-right", label: "Rejoindre ou quitter la colonne, à droite", keys: ["Mod+BracketRight"] },
    { id: "consume", label: "Empiler la fenêtre de droite", keys: ["Mod+Comma"] },
    { id: "expel", label: "Sortir la fenêtre du bas", keys: ["Mod+Period"] },
    { id: "tabbed", label: "Colonne en onglets", hint: "Les fenêtres de la colonne se superposent.", keys: ["Mod+W"] },
    { id: "float", label: "Fenêtre flottante", keys: ["Mod+V"] },
    { id: "switch-layer", label: "Passer des flottantes aux colonnes", keys: ["Mod+Shift+V"] },
    { id: "toggle", label: "Suspendre ou reprendre le pavage", hint: "Toutes les fenêtres reprennent leur place d'avant.", keys: ["Mod+Shift+Space"] },
  ] },
];
export const WM_ACTIONS = WM_GROUPS.flatMap((g) => g.actions);

const isNumbered = (id: string) => id === "ws-n" || id === "move-ws-n";
/** Combinaisons en vigueur pour une action (celles de l'utilisateur, sinon celles d'origine) */
export const keysOf = (k: KeysCfg, a: WmAction): string[] => k.binds[a.id] ?? a.keys;
/** Une combinaison pour « 1 à 9 » doit se terminer par un chiffre */
export const validFor = (id: string, combo: string) => !isNumbered(id) || /\+[1-9]$/.test(combo);

// Mod = Alt : ces combinaisons appartiennent à Windows (changer de fenêtre, menu système, fermer)
const ALT_RESERVED = new Set(["Mod+Tab", "Mod+Space", "Mod+F4", "Mod+Enter"]);

export interface Binding { keys: string; action: string }
/** Liste complète à donner au moteur : une combinaison ne sert qu'une fois (la première l'emporte) */
export function resolveBindings(k: KeysCfg): Binding[] {
  const out: Binding[] = [], seen = new Set<string>();
  const add = (keys: string, action: string) => {
    if (!keys || seen.has(keys) || (k.mod === "alt" && ALT_RESERVED.has(keys))) return;
    seen.add(keys); out.push({ keys, action });
  };
  for (const a of WM_ACTIONS) for (const c of keysOf(k, a)) {
    if (!isNumbered(a.id)) add(c, a.id);
    else if (validFor(a.id, c)) for (let n = 1; n <= 9; n++) add(c.slice(0, -1) + n, a.id.slice(0, -1) + n);
  }
  for (const l of k.launch) if (l.target) add(l.keys, "launch:" + l.target);
  return out;
}

/** Combinaisons données à plusieurs actions */
export function comboConflicts(k: KeysCfg): Set<string> {
  const seen = new Set<string>(), dup = new Set<string>();
  const add = (c: string) => { if (!c) return; if (seen.has(c)) dup.add(c); seen.add(c); };
  for (const a of WM_ACTIONS) {
    const own = new Set(keysOf(k, a));
    for (const c of own) { if (isNumbered(a.id)) for (let n = 1; n <= 9; n++) add(c.slice(0, -1) + n); else add(c); }
  }
  k.launch.forEach((l) => add(l.keys));
  return dup;
}

export const MOD_LABEL = { win: "Win", alt: "Alt", ctrlalt: "Ctrl+Alt" } as const;
