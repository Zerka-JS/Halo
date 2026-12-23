//! Combinaisons de touches avec la touche Mod (Windows, Alt ou Ctrl + Alt), sans rien qui dépende du système.
//!
//! Windows garde la main sur tout ce que Halo n'utilise pas : la touche Windows elle-même passe toujours, seules les combinaisons
//! connues sont avalées. Pour que le menu Démarrer ne s'ouvre pas au relâchement, on glisse une touche neutre juste avant (`Mask`).

use std::collections::HashMap;

pub const LWIN: u32 = 0x5B;
pub const RWIN: u32 = 0x5C;
const ESCAPE: u32 = 0x1B;
const LMENU: u32 = 0xA4;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Mod { #[default] Win, Alt, CtrlAlt }

/// Touches de modification enfoncées en ce moment
#[derive(Clone, Copy, Debug, Default)]
pub struct Held { pub win: bool, pub shift: bool, pub lctrl: bool, pub rctrl: bool, pub lalt: bool, pub ralt: bool }

#[derive(Clone, Copy, Debug)]
pub struct Key { pub vk: u32, pub scan: u32, pub down: bool }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verdict {
    Pass,
    /// Le système ne voit pas la touche
    Swallow,
    /// Glisser une touche neutre, puis laisser passer
    Mask,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Out {
    Action(String),
    /// Appui bref sur la touche Windows
    Tap,
    /// Combinaison enregistrée pour les réglages (vide = annulé)
    Combo(String),
}

/// Touche principale : par code virtuel (lettres, chiffres, flèches), ou par position pour la ponctuation, dont le code change d'un clavier à l'autre
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum Code { Vk(u32), Scan(u32) }

const NAMED: [(&str, u32); 14] = [("Space", 0x20), ("Enter", 0x0D), ("Tab", 0x09), ("Backspace", 0x08), ("Left", 0x25), ("Up", 0x26), ("Right", 0x27), ("Down", 0x28),
    ("Home", 0x24), ("End", 0x23), ("PageUp", 0x21), ("PageDown", 0x22), ("Insert", 0x2D), ("Delete", 0x2E)];
const PLACED: [(&str, u32); 7] = [("Minus", 0x0C), ("Equal", 0x0D), ("BracketLeft", 0x1A), ("BracketRight", 0x1B), ("Comma", 0x33), ("Period", 0x34), ("Slash", 0x35)];

fn code_of(name: &str) -> Option<Code> {
    if let Some((_, v)) = NAMED.iter().find(|(n, _)| *n == name) { return Some(Code::Vk(*v)); }
    if let Some((_, s)) = PLACED.iter().find(|(n, _)| *n == name) { return Some(Code::Scan(*s)); }
    let b = name.as_bytes();
    if b.len() == 1 && (b[0].is_ascii_uppercase() || b[0].is_ascii_digit()) { return Some(Code::Vk(b[0] as u32)); }
    let n: u32 = name.strip_prefix('F')?.parse().ok()?;
    if (1..=24).contains(&n) { Some(Code::Vk(0x6F + n)) } else { None }
}
fn name_of(k: &Key) -> Option<String> {
    if let Some((n, _)) = NAMED.iter().find(|(_, v)| *v == k.vk) { return Some((*n).into()); }
    if (0x30..=0x39).contains(&k.vk) || (0x41..=0x5A).contains(&k.vk) { return Some((k.vk as u8 as char).to_string()); }
    if (0x70..=0x87).contains(&k.vk) { return Some(format!("F{}", k.vk - 0x6F)); }
    PLACED.iter().find(|(_, s)| *s == k.scan).map(|(n, _)| (*n).into())
}
fn is_modifier(vk: u32) -> bool { matches!(vk, 0x10..=0x12 | 0xA0..=0xA5 | LWIN | RWIN) }

const CTRL: u8 = 1;
const ALT: u8 = 2;
const SHIFT: u8 = 4;

/// « Mod+Ctrl+Left » → (modificateurs en plus de Mod, touche)
fn parse(combo: &str) -> Option<(u8, Code)> {
    let mut parts: Vec<&str> = combo.split('+').collect();
    let key = code_of(parts.pop()?)?;
    let mut mods = 0;
    let mut has_mod = false;
    for p in parts {
        match p { "Mod" => has_mod = true, "Ctrl" => mods |= CTRL, "Alt" => mods |= ALT, "Shift" => mods |= SHIFT, _ => return None }
    }
    if has_mod { Some((mods, key)) } else { None }
}

/// Actions disponibles même quand le pavage est éteint
fn always(a: &str) -> bool { matches!(a, "overview" | "apps" | "search" | "terminal" | "cheatsheet" | "toggle") || a.starts_with("launch:") }
/// Actions qui se répètent quand on garde la touche enfoncée
fn repeats(a: &str) -> bool {
    matches!(a, "ws-up" | "ws-down" | "wider" | "narrower" | "taller" | "shorter" | "focus-left" | "focus-right" | "focus-up" | "focus-down" | "move-left" | "move-right" | "move-up" | "move-down")
}

#[derive(Default)]
pub struct Keys {
    pub kind: Mod,
    /// Ce que fait l'appui bref : « start » laisse le menu Démarrer s'ouvrir, « none » ne fait rien
    pub tap: String,
    pub wheel: bool,
    pub tiling: bool,
    binds: HashMap<(u8, Code), String>,
    pub record: bool,
    /// La touche Windows est enfoncée et rien d'autre n'a servi depuis
    solo: bool,
    win: bool,
    /// Une combinaison avec Alt a été avalée : il faut empêcher Alt seul d'ouvrir le menu de l'application
    alt_used: bool,
    swallowed: Vec<u32>,
    spin: i32,
    spun: u64,
}

impl Keys {
    pub fn set(&mut self, kind: &str, tap: &str, wheel: bool, tiling: bool, binds: &[(String, String)]) {
        self.kind = match kind { "alt" => Mod::Alt, "ctrlalt" => Mod::CtrlAlt, _ => Mod::Win };
        self.tap = tap.into();
        self.wheel = wheel;
        self.tiling = tiling;
        self.binds.clear();
        for (combo, action) in binds {
            if !tiling && !always(action) { continue; }
            if let Some(k) = parse(combo) { self.binds.entry(k).or_insert_with(|| action.clone()); }
        }
    }

    /// Modificateurs en plus de Mod, si Mod est enfoncée
    fn mods(&self, h: &Held) -> Option<u8> {
        let ctrl = h.lctrl || h.rctrl;
        let bit = |on: bool, b: u8| if on { b } else { 0 };
        let shift = bit(h.shift, SHIFT);
        match self.kind {
            Mod::Win if h.win => Some(bit(ctrl, CTRL) | bit(h.lalt || h.ralt, ALT) | shift),
            Mod::Alt if h.lalt && !h.ralt && !h.win => Some(bit(ctrl, CTRL) | shift),
            // AltGr = Ctrl gauche + Alt droite : jamais confondu avec Ctrl + Alt. La touche Windows y joue le rôle du Ctrl en plus.
            Mod::CtrlAlt if h.lctrl && h.lalt && !h.ralt => Some(bit(h.win, CTRL) | shift),
            _ => None,
        }
    }

    pub fn key(&mut self, k: Key, h: Held) -> (Verdict, Option<Out>) {
        if k.vk == LWIN || k.vk == RWIN {
            if k.down {
                if !self.win { self.win = true; self.solo = true; }
                return (Verdict::Pass, None);
            }
            let solo = self.solo && self.win;
            self.win = false; self.solo = false;
            if self.record { return (Verdict::Mask, None); }
            if solo && self.tap == "start" { return (Verdict::Pass, None); }
            return (Verdict::Mask, if solo && self.tap != "none" { Some(Out::Tap) } else { None });
        }
        if k.vk == LMENU && !k.down && std::mem::take(&mut self.alt_used) { return (Verdict::Mask, None); }
        if !k.down {
            return match self.swallowed.iter().position(|v| *v == k.vk) { Some(i) => { self.swallowed.swap_remove(i); (Verdict::Swallow, None) } None => (Verdict::Pass, None) };
        }
        if is_modifier(k.vk) { return (Verdict::Pass, None); }
        self.solo = false;
        let held = self.swallowed.contains(&k.vk); // répétition d'une touche déjà avalée
        let mods = self.mods(&h);

        if self.record {
            if k.vk == ESCAPE { self.record = false; return (self.eat(k.vk), Some(Out::Combo(String::new()))); }
            let (Some(m), Some(name)) = (mods, name_of(&k)) else { return (Verdict::Pass, None) };
            self.record = false;
            let mut s = String::from("Mod");
            for (bit, n) in [(CTRL, "+Ctrl"), (ALT, "+Alt"), (SHIFT, "+Shift")] { if m & bit != 0 { s += n; } }
            return (self.eat(k.vk), Some(Out::Combo(s + "+" + &name)));
        }

        // Ctrl + Échap ouvre le menu Démarrer : même effet que l'appui bref (Ctrl + Maj + Échap reste le gestionnaire des tâches)
        if k.vk == ESCAPE && (h.lctrl || h.rctrl) && !h.shift && !h.lalt && !h.ralt && !h.win && self.tap != "start" {
            return (self.eat(k.vk), if self.tap == "none" || held { None } else { Some(Out::Tap) });
        }

        let Some(m) = mods else { return (Verdict::Pass, None) };
        let hit = self.binds.get(&(m, Code::Scan(k.scan))).or_else(|| self.binds.get(&(m, Code::Vk(k.vk)))).cloned();
        let Some(a) = hit else { return (if held { Verdict::Swallow } else { Verdict::Pass }, None) };
        if self.kind != Mod::Win { self.alt_used = true; }
        let fire = !held || repeats(&a);
        (self.eat(k.vk), if fire { Some(Out::Action(a)) } else { None })
    }

    fn eat(&mut self, vk: u32) -> Verdict {
        if !self.swallowed.contains(&vk) { self.swallowed.push(vk); }
        Verdict::Swallow
    }

    /// Clic pendant que la touche Windows est enfoncée : ce n'est plus un appui bref
    pub fn clicked(&mut self) { self.solo = false; }

    /// Faut-il écouter la molette en ce moment ?
    pub fn wants_mouse(&self, h: &Held) -> bool { self.win || (self.wheel && self.tiling && self.mods(h).is_some()) }

    /// Mod + molette : espaces de travail ; avec Maj : colonnes ; avec Ctrl : y emmener la colonne
    pub fn wheel(&mut self, delta: i32, sideways: bool, h: Held, now: u64) -> (Verdict, Option<Out>) {
        self.solo = false;
        if !self.wheel || !self.tiling { return (Verdict::Pass, None); }
        let Some(m) = self.mods(&h) else { return (Verdict::Pass, None) };
        if self.kind != Mod::Win { self.alt_used = true; }
        if self.spin.signum() != delta.signum() || now > self.spun + 400 { self.spin = 0; }
        self.spin += delta;
        // Un cran = 120 ; les pavés tactiles en envoient des fractions. Pas plus d'un pas toutes les 110 ms.
        if self.spin.abs() < 120 || now < self.spun + 110 { return (Verdict::Swallow, None); }
        // Molette vers le bas = delta négatif ; molette horizontale vers la droite = delta positif
        let next = if sideways { self.spin > 0 } else { self.spin < 0 };
        self.spin = 0; self.spun = now;
        let cols = sideways || m & SHIFT != 0;
        let a = match (cols, m & CTRL != 0, next) {
            (false, false, true) => "ws-down", (false, false, false) => "ws-up",
            (false, true, true) => "move-ws-down", (false, true, false) => "move-ws-up",
            (true, false, true) => "focus-right", (true, false, false) => "focus-left",
            (true, true, true) => "move-right", (true, true, false) => "move-left",
        };
        (Verdict::Swallow, Some(Out::Action(a.into())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIN: Held = Held { win: true, shift: false, lctrl: false, rctrl: false, lalt: false, ralt: false };
    const NONE: Held = Held { win: false, ..WIN };
    fn keys(kind: &str, tiling: bool, binds: &[(&str, &str)]) -> Keys {
        let mut k = Keys::default();
        let b: Vec<(String, String)> = binds.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
        k.set(kind, "overview", true, tiling, &b);
        k
    }
    fn down(vk: u32) -> Key { Key { vk, scan: 0, down: true } }
    fn up(vk: u32) -> Key { Key { vk, scan: 0, down: false } }
    fn act(a: &str) -> Option<Out> { Some(Out::Action(a.into())) }

    #[test]
    fn a_short_press_on_win_opens_the_overview_and_never_the_start_menu() {
        let mut k = keys("win", true, &[]);
        assert_eq!(k.key(down(LWIN), NONE), (Verdict::Pass, None));
        assert_eq!(k.key(down(LWIN), WIN), (Verdict::Pass, None)); // répétition
        assert_eq!(k.key(up(LWIN), WIN), (Verdict::Mask, Some(Out::Tap)));
        k.tap = "start".into();
        k.key(down(LWIN), NONE);
        assert_eq!(k.key(up(LWIN), WIN), (Verdict::Pass, None));
        k.tap = "none".into();
        k.key(down(LWIN), NONE);
        assert_eq!(k.key(up(LWIN), WIN), (Verdict::Mask, None));
    }

    #[test]
    fn known_combos_are_swallowed_and_the_others_left_to_windows() {
        let mut k = keys("win", true, &[("Mod+Left", "focus-left"), ("Mod+Ctrl+Left", "move-left")]);
        k.key(down(LWIN), NONE);
        assert_eq!(k.key(down(0x25), WIN), (Verdict::Swallow, act("focus-left")));
        assert_eq!(k.key(up(0x25), WIN), (Verdict::Swallow, None));
        assert_eq!(k.key(down(0x25), Held { lctrl: true, ..WIN }), (Verdict::Swallow, act("move-left")));
        assert_eq!(k.key(up(0x25), WIN), (Verdict::Swallow, None));
        assert_eq!(k.key(down(0x45), WIN), (Verdict::Pass, None)); // Win + E : l'Explorateur
        assert_eq!(k.key(up(0x45), WIN), (Verdict::Pass, None));
        assert_eq!(k.key(down(0x25), Held { shift: true, ..WIN }), (Verdict::Pass, None));
        assert_eq!(k.key(up(LWIN), WIN), (Verdict::Mask, None)); // pas un appui bref
        assert_eq!(k.key(down(0x25), NONE), (Verdict::Pass, None));
    }

    #[test]
    fn holding_a_key_repeats_moves_but_not_toggles() {
        let mut k = keys("win", true, &[("Mod+Left", "focus-left"), ("Mod+Q", "close")]);
        for _ in 0..3 { assert_eq!(k.key(down(0x25), WIN), (Verdict::Swallow, act("focus-left"))); }
        assert_eq!(k.key(down(0x51), WIN), (Verdict::Swallow, act("close")));
        for _ in 0..3 { assert_eq!(k.key(down(0x51), WIN), (Verdict::Swallow, None)); }
        // Win relâchée avant la lettre : l'application ne doit pas recevoir un « q » orphelin
        assert_eq!(k.key(down(0x51), NONE), (Verdict::Pass, None));
        assert_eq!(k.key(up(0x51), NONE), (Verdict::Swallow, None));
    }

    #[test]
    fn punctuation_follows_the_position_of_the_key() {
        let mut k = keys("win", true, &[("Mod+Comma", "consume"), ("Mod+Shift+Slash", "cheatsheet")]);
        // AZERTY : la touche à cette position envoie un autre code virtuel (point-virgule)
        assert_eq!(k.key(Key { vk: 0xBE, scan: 0x33, down: true }, WIN), (Verdict::Swallow, act("consume")));
        assert_eq!(k.key(Key { vk: 0xDF, scan: 0x35, down: true }, Held { shift: true, ..WIN }), (Verdict::Swallow, act("cheatsheet")));
    }

    #[test]
    fn without_tiling_only_the_launchers_answer() {
        let mut k = keys("win", false, &[("Mod+Left", "focus-left"), ("Mod+O", "overview"), ("Mod+B", "launch:msedge")]);
        assert_eq!(k.key(down(0x25), WIN), (Verdict::Pass, None)); // l'ancrage de Windows continue de marcher
        assert_eq!(k.key(down(0x4F), WIN), (Verdict::Swallow, act("overview")));
        assert_eq!(k.key(down(0x42), WIN), (Verdict::Swallow, act("launch:msedge")));
    }

    #[test]
    fn altgr_is_never_ctrl_alt() {
        let mut k = keys("ctrlalt", true, &[("Mod+E", "expand"), ("Mod+Ctrl+E", "expel")]);
        assert_eq!(k.key(down(0x45), Held { lctrl: true, ralt: true, ..NONE }), (Verdict::Pass, None)); // AltGr + E = €
        let ca = Held { lctrl: true, lalt: true, ..NONE };
        assert_eq!(k.key(down(0x45), ca), (Verdict::Swallow, act("expand")));
        k.key(up(0x45), ca);
        assert_eq!(k.key(down(0x45), Held { win: true, ..ca }), (Verdict::Swallow, act("expel")));
    }

    #[test]
    fn alt_as_mod_does_not_open_menus() {
        let mut k = keys("alt", true, &[("Mod+Left", "focus-left")]);
        let alt = Held { lalt: true, ..NONE };
        k.key(down(LMENU), NONE);
        assert_eq!(k.key(up(LMENU), alt), (Verdict::Pass, None)); // Alt seul : le menu de l'application, comme d'habitude
        k.key(down(0x25), alt);
        assert_eq!(k.key(up(LMENU), alt), (Verdict::Mask, None));
        assert_eq!(k.key(up(LMENU), alt), (Verdict::Pass, None));
    }

    #[test]
    fn ctrl_escape_acts_like_the_win_key() {
        let mut k = keys("win", true, &[]);
        let c = Held { lctrl: true, ..NONE };
        assert_eq!(k.key(down(ESCAPE), c), (Verdict::Swallow, Some(Out::Tap)));
        assert_eq!(k.key(up(ESCAPE), c), (Verdict::Swallow, None));
        assert_eq!(k.key(down(ESCAPE), Held { shift: true, ..c }), (Verdict::Pass, None));
    }

    #[test]
    fn recording_returns_the_combo_without_running_it() {
        let mut k = keys("win", true, &[("Mod+Left", "focus-left")]);
        k.record = true;
        k.key(down(LWIN), NONE);
        assert_eq!(k.key(down(0x25), Held { shift: true, lctrl: true, ..WIN }), (Verdict::Swallow, Some(Out::Combo("Mod+Ctrl+Shift+Left".into()))));
        assert!(!k.record);
        k.record = true;
        assert_eq!(k.key(Key { vk: 0xBD, scan: 0x0C, down: true }, WIN), (Verdict::Swallow, Some(Out::Combo("Mod+Minus".into()))));
        k.record = true;
        assert_eq!(k.key(down(ESCAPE), NONE), (Verdict::Swallow, Some(Out::Combo("".into()))));
    }

    #[test]
    fn the_wheel_steps_through_workspaces_and_columns() {
        let mut k = keys("win", true, &[]);
        assert_eq!(k.wheel(-120, false, WIN, 1000), (Verdict::Swallow, act("ws-down")));
        assert_eq!(k.wheel(-120, false, WIN, 1050), (Verdict::Swallow, None)); // trop vite
        assert_eq!(k.wheel(120, false, Held { shift: true, ..WIN }, 1300), (Verdict::Swallow, act("focus-left")));
        assert_eq!(k.wheel(-40, false, WIN, 2000), (Verdict::Swallow, None));
        assert_eq!(k.wheel(-40, false, WIN, 2005).1, None);
        k.wheel(120, true, WIN, 3000);
        assert_eq!(k.wheel(120, true, WIN, 3200), (Verdict::Swallow, act("focus-right")));
        assert_eq!(k.wheel(-120, false, NONE, 9000), (Verdict::Pass, None));
    }

    #[test]
    fn every_default_combo_of_the_interface_is_understood() {
        // Lue dans la vraie liste de l'interface, pour qu'aucune combinaison d'origine ne reste sans effet
        let ts = include_str!("../../../src/lib/actions.ts");
        let mut n = 0;
        for part in ts.split('"').filter(|p| p.starts_with("Mod+")) { assert!(parse(part).is_some(), "combinaison non comprise : {part}"); n += 1; }
        assert!(n > 60, "{n}");
        for (name, _) in NAMED.iter().chain(PLACED.iter()) { assert!(code_of(name).is_some()); }
    }
}
