//! Chef d'orchestre du pavage : relie les colonnes (layout.rs) aux vraies fenêtres.
//!
//! Il reçoit ce qui se passe à l'écran (fenêtre ouverte, focus, glisser…) et les actions du clavier, met la disposition à jour, puis
//! demande au système de placer les fenêtres. Tout passe par le trait `Os` : la version Windows est dans win.rs, et les tests en bas de
//! ce fichier utilisent un faux système en mémoire. Rien ici ne dépend de Windows.
//!
//! Principe des espaces de travail : une fenêtre d'un espace qu'on ne voit pas est GARÉE sous le bas des écrans, à sa taille. Elle reste
//! donc visible dans Alt + Tab, et y aller ramène son espace. Quitter Halo ou éteindre le pavage remet chaque fenêtre où elle était.

use super::layout::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ───────────── Ce que le système sait dire et faire ─────────────

#[derive(Clone, Debug, PartialEq)]
pub struct Monitor { pub name: String, pub full: Rect, pub scale: f64 }

/// Bords réservés sur chaque écran (px logiques) : barre du haut, dock
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Reserve { pub left: f64, pub top: f64, pub right: f64, pub bottom: f64 }

/// Description d'une fenêtre
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Facts {
    pub title: String,
    pub class: String,
    /// Chemin complet du programme
    pub path: String,
    /// Nom du programme en minuscules, sans « .exe »
    pub exe: String,
    pub visible: bool,
    /// Cachée par le système (autre bureau virtuel, application suspendue)
    pub cloaked: bool,
    pub iconic: bool,
    pub zoomed: bool,
    pub style: u32,
    pub ex: u32,
    /// Fenêtre propriétaire (boîte de dialogue), 0 sinon
    pub owner: Id,
    /// Fenêtre de Halo
    pub own: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ring { pub rect: Rect, pub scale: f64, /** La placer juste sous cette fenêtre (0 = au-dessus de tout) */ pub under: Id }

pub trait Os {
    /// Écrans, le principal en premier
    fn monitors(&mut self) -> Vec<Monitor>;
    /// Fenêtres affichées, de la plus haute à la plus basse
    fn windows(&mut self) -> Vec<Id>;
    /// None : la fenêtre n'existe plus
    fn facts(&mut self, id: Id) -> Option<Facts>;
    /// Rectangle visible (sans les marges invisibles de Windows)
    fn rect(&mut self, id: Id) -> Option<Rect>;
    /// Place la partie visible de la fenêtre. Faux : refusé (programme en administrateur)
    fn place(&mut self, id: Id, r: Rect, size: bool) -> bool;
    /// Rend sa taille normale à une fenêtre agrandie, sans lui donner le focus
    fn unmaximize(&mut self, id: Id);
    fn maximize(&mut self, id: Id);
    /// Emplacement que retrouvera une fenêtre réduite
    fn set_normal(&mut self, id: Id, r: Rect);
    fn minimize(&mut self, id: Id);
    /// Fenêtre au premier plan (0 = aucune, ou le bureau)
    fn foreground(&mut self) -> Id;
    fn focus(&mut self, id: Id);
    /// Donne le focus au fond d'écran de Halo (espace vide)
    fn focus_desktop(&mut self, screen: Rect);
    fn close(&mut self, id: Id);
    fn cursor(&mut self) -> (i32, i32);
    fn warp(&mut self, x: i32, y: i32);
    /// Fenêtre sous la souris, si aucun bouton n'est enfoncé
    fn hovered(&mut self) -> Id;
    /// Glisse `id` juste sous `above` dans l'ordre d'empilement
    fn order(&mut self, id: Id, above: Id);
    fn corners(&mut self, id: Id, pref: Corners);
    fn ring(&mut self, r: Option<Ring>, color: &str);
}

// ───────────── Réglages (envoyés par l'interface, voir src/lib/wm.ts) ─────────────

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Corners { #[default] System, Round, Small, Square }

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode { #[default] Tile, Float, Ignore }

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
pub struct Rule { pub exe: String, pub title: String, pub mode: Mode, pub width: f64, pub ws: usize }

impl Rule {
    fn matches(&self, f: &Facts) -> bool {
        let exe = self.exe.trim().to_lowercase();
        let exe = exe.strip_suffix(".exe").unwrap_or(&exe);
        let title = self.title.trim().to_lowercase();
        (!exe.is_empty() || !title.is_empty()) && (exe.is_empty() || f.exe == exe) && (title.is_empty() || f.title.to_lowercase().contains(&title))
    }
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Cfg {
    pub on: bool,
    pub gap: f64,
    pub peek: f64,
    pub width: f64,
    pub presets: Vec<f64>,
    pub center: String,
    pub center_single: bool,
    pub vertical_ws: bool,
    /// Couleur du contour de la fenêtre active (« #rrggbb », vide = aucun)
    pub ring: String,
    pub corners: Corners,
    /// Durée d'un déplacement animé (ms, 0 = immédiat)
    pub anim: u64,
    pub follow_mouse: bool,
    pub cursor: bool,
    pub rules: Vec<Rule>,
    pub mod_key: String,
    pub tap: String,
    pub wheel: bool,
    pub binds: Vec<(String, String)>,
}

impl Default for Cfg {
    fn default() -> Cfg {
        Cfg { on: false, gap: 12.0, peek: 0.0, width: 0.5, presets: vec![1.0 / 3.0, 0.5, 2.0 / 3.0], center: "never".into(), center_single: false, vertical_ws: true,
            ring: String::new(), corners: Corners::System, anim: 0, follow_mouse: false, cursor: false, rules: Vec::new(),
            mod_key: "win".into(), tap: "search".into(), wheel: true, binds: Vec::new() }
    }
}

impl Cfg {
    fn layout(&self) -> Config {
        Config {
            gap: self.gap, peek: self.peek, width: self.width,
            presets: if self.presets.is_empty() { vec![0.5] } else { self.presets.clone() },
            center: match self.center.as_str() { "always" => Center::Always, "overflow" => Center::Overflow, _ => Center::Never },
            center_single: self.center_single, vertical_ws: self.vertical_ws,
        }
    }
}

// ───────────── Quelles fenêtres ranger ─────────────

const WS_CHILD: u32 = 0x4000_0000;
const WS_CAPTION: u32 = 0x00C0_0000;
const WS_THICKFRAME: u32 = 0x0004_0000;
const WS_EX_DLGMODALFRAME: u32 = 0x0000_0001;
const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
const WS_EX_APPWINDOW: u32 = 0x0004_0000;
const WS_EX_NOACTIVATE: u32 = 0x0800_0000;

/// Éléments de Windows qui ne sont pas des applications
fn is_shell(class: &str) -> bool {
    matches!(class, "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "XamlExplorerHostIslandWindow" | "MultitaskingViewFrame"
        | "TaskSwitcherWnd" | "ForegroundStaging" | "NotifyIconOverflowWindow" | "TopLevelWindowForOverflowXamlIsland" | "Windows.UI.Core.CoreWindow"
        | "Shell_InputSwitchTopLevelWindow" | "tooltips_class32" | "#32768" | "IME" | "MSCTFIME UI")
}

/// Est-ce une vraie fenêtre d'application, comme celles que montre Alt + Tab ?
pub fn is_app(f: &Facts) -> bool {
    if f.own || !f.visible || f.cloaked || f.style & WS_CHILD != 0 || is_shell(&f.class) || f.title.is_empty() { return false; }
    let app = f.ex & WS_EX_APPWINDOW != 0;
    app || f.ex & (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) == 0
}

/// Pavée, flottante ou laissée tranquille
pub fn judge(f: &Facts, rules: &[Rule]) -> Mode {
    if !is_app(f) { return Mode::Ignore; }
    if let Some(r) = rules.iter().find(|r| r.matches(f)) { return r.mode; }
    let (caption, resizable) = (f.style & WS_CAPTION == WS_CAPTION, f.style & WS_THICKFRAME != 0);
    // Ni titre ni bordure : écran d'accueil d'un logiciel, jeu, surcouche… Halo n'y touche pas (une règle peut en décider autrement)
    if !caption && !resizable { return Mode::Ignore; }
    if f.owner != 0 || !resizable || f.ex & WS_EX_DLGMODALFRAME != 0 || f.class == "#32770" { return Mode::Float; }
    Mode::Tile
}

// ───────────── État décrit à l'interface ─────────────

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct StWin { pub id: Id, pub title: String, pub exe: String, pub path: String, pub float: bool, pub x: i32, pub y: i32, pub w: i32, pub h: i32, pub min: bool }
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct StSpace { pub key: u64, pub n: usize, pub active: bool, pub wins: Vec<StWin>, pub focus: Id }
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct StOut { pub name: String, pub w: i32, pub h: i32, pub x: i32, pub y: i32, pub active: bool, pub spaces: Vec<StSpace> }
#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct StFocus { pub id: Id, pub title: String, pub exe: String }
#[derive(Clone, Debug, Serialize, PartialEq, Default)]
pub struct State { pub supported: bool, pub on: bool, pub outs: Vec<StOut>, pub focus: Option<StFocus>, pub elevated: Vec<String>, pub mins: Vec<StWin> }

// ───────────── Moteur ─────────────

/// Ce qui se passe à l'écran
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ev {
    /// Apparue, disparue, renommée, déplacée, agrandie, réduite… : on relit son état
    Changed(Id),
    Foreground,
    MoveStart(Id),
    MoveEnd(Id),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Full { No, /** Demandé à Halo */ Asked, /** L'application s'est mise elle-même en plein écran (vidéo, F11) */ Own }

struct Win {
    title: String,
    exe: String,
    path: String,
    /// Où la remettre quand le pavage s'arrête
    orig: Rect,
    was_zoomed: bool,
    /// Position quand elle flotte
    float_at: Rect,
    from: (f64, f64),
    cur: (f64, f64),
    goal: Rect,
    out: usize,
    /// Dernier rectangle demandé au système
    sent: Option<Rect>,
    /// Rectangle constaté ensuite (certaines applications arrondissent leur taille : un terminal, à la lettre près)
    real: Option<Rect>,
    full: Full,
    tries: u8,
    /// Ne pas réagir à « agrandie » avant cet instant (le retour à la normale est en route)
    calm: u64,
}

pub struct Engine<O: Os> {
    pub os: O,
    pub l: Layout,
    pub cfg: Cfg,
    pub reserve: Reserve,
    now: u64,
    wins: HashMap<Id, Win>,
    mins: Vec<Id>,
    /// Programmes que Halo n'a pas le droit de déplacer
    denied: HashMap<Id, String>,
    drag: Option<(Id, Rect)>,
    /// (début, durée) de l'animation en cours
    anim: Option<(u64, u64)>,
    /// Prochaine vérification des positions réelles
    check_at: Option<u64>,
    /// Focus demandé : (fenêtre, jusqu'à quand ignorer les échos des demandes précédentes)
    expect: Option<(Id, u64)>,
    /// Focus déjà redemandé une fois (une application lente peut tarder à le prendre)
    retried: bool,
    /// Vue d'ensemble ouverte : on déplace les fenêtres sans leur donner le focus
    held: bool,
    /// Dernière fermeture de la fenêtre active : Windows réveille alors parfois une fenêtre d'un autre espace
    lost_at: Option<u64>,
    last_ring: Option<Ring>,
    last_focus: Option<StFocus>,
    hover: ((i32, i32), Id),
}

// Délais (ms) : échos d'un changement de focus, réveil intempestif après une fermeture, vérification des positions
const ECHO: u64 = 160;
const LOST: u64 = 450;
const CHECK: u64 = 140;

fn overlap(a: &Rect, b: &Rect) -> bool { a.intersects(b) }
fn center_in(area: &Rect, r: &Rect) -> Rect {
    let (w, h) = (r.w.min(area.w).max(80), r.h.min(area.h).max(60));
    Rect::new(area.x + (area.w - w) / 2, area.y + (area.h - h) / 2, w, h)
}
fn near(a: i32, b: i32) -> bool { (a - b).abs() <= 2 }

impl<O: Os> Engine<O> {
    pub fn new(os: O) -> Engine<O> {
        Engine { os, l: Layout::new(Config::default()), cfg: Cfg::default(), reserve: Reserve::default(), now: 0, wins: HashMap::new(), mins: Vec::new(), denied: HashMap::new(),
            drag: None, anim: None, check_at: None, expect: None, retried: false, held: false, lost_at: None, last_ring: None, last_focus: None, hover: ((0, 0), 0) }
    }

    pub fn on(&self) -> bool { self.cfg.on }
    pub fn set_now(&mut self, now: u64) { self.now = now; }

    // ───────────── Mise en route, réglages, écrans ─────────────

    pub fn configure(&mut self, cfg: Cfg) {
        let (was, corners) = (self.cfg.on, self.cfg.corners);
        self.cfg = cfg;
        self.l.set_config(self.cfg.layout());
        match (was, self.cfg.on) {
            (false, true) => self.start(),
            (true, false) => { self.cfg.on = true; self.stop(); }
            (true, true) => {
                if corners != self.cfg.corners { let ids: Vec<Id> = self.wins.keys().copied().collect(); for id in ids { self.os.corners(id, self.cfg.corners); } }
                self.last_ring = None; // la couleur a pu changer
                self.arrange(true);
            }
            _ => {}
        }
    }

    pub fn set_reserve(&mut self, r: Reserve) {
        if self.reserve == r { return; }
        self.reserve = r;
        if self.cfg.on && self.sync_outputs() { self.arrange(true); }
    }

    fn sync_outputs(&mut self) -> bool {
        let r = self.reserve;
        let infos: Vec<OutputInfo> = self.os.monitors().into_iter().map(|m| {
            let px = |v: f64| (v * m.scale).round() as i32;
            let (l, t) = (px(r.left), px(r.top));
            OutputInfo { area: Rect::new(m.full.x + l, m.full.y + t, (m.full.w - l - px(r.right)).max(200), (m.full.h - t - px(r.bottom)).max(200)), name: m.name, full: m.full, scale: m.scale }
        }).collect();
        self.l.set_outputs(&infos)
    }

    fn start(&mut self) {
        self.sync_outputs();
        if self.l.outs.is_empty() { self.cfg.on = false; return; }
        let fg = self.os.foreground();
        // De gauche à droite, comme elles sont à l'écran
        let mut list: Vec<(i32, i32, Id)> = Vec::new();
        for (z, id) in self.os.windows().into_iter().enumerate() {
            if let Some(r) = self.os.rect(id) { list.push((r.x + r.w / 2, z as i32, id)); }
        }
        list.sort();
        for (_, _, id) in list { self.refresh(id, true); }
        if self.l.contains(fg) { self.l.activate(fg); }
        else if let Some(o) = self.l.outs.iter().position(|o| o.spaces.iter().any(|w| !w.is_empty())) { self.l.active_out = o; }
        self.arrange(false);
        self.focus_layout();
    }

    /// Éteint le pavage : chaque fenêtre retrouve sa place d'avant
    pub fn stop(&mut self) {
        if !self.cfg.on { return; }
        self.cfg.on = false;
        let mons = self.os.monitors();
        let Some(first) = mons.first().map(|m| m.full) else { return };
        for (id, w) in std::mem::take(&mut self.wins) {
            let r = if w.full == Full::Own { continue } else if mons.iter().any(|m| overlap(&m.full, &w.orig)) { w.orig } else { center_in(&first, &w.orig) };
            self.os.corners(id, Corners::System);
            self.os.place(id, r, true);
            if w.was_zoomed { self.os.maximize(id); }
        }
        self.os.ring(None, "");
        self.last_ring = None;
        self.l = Layout::new(self.cfg.layout());
        self.mins.clear(); self.denied.clear();
        self.drag = None; self.anim = None; self.check_at = None; self.expect = None; self.lost_at = None;
    }

    /// Ramène les fenêtres restées garées hors des écrans (Halo arrêté brutalement). Renvoie leur nombre.
    pub fn rescue(&mut self) -> usize {
        let mons = self.os.monitors();
        let Some(first) = mons.first().map(|m| m.full) else { return 0 };
        let mut n = 0;
        for id in self.os.windows() {
            let Some(f) = self.os.facts(id) else { continue };
            if f.iconic || judge(&f, &[]) == Mode::Ignore { continue; }
            let Some(r) = self.os.rect(id) else { continue };
            if mons.iter().any(|m| overlap(&m.full, &r)) { continue; }
            let mut to = center_in(&first, &r);
            to.x += (n as i32 % 8) * 28; to.y += (n as i32 % 8) * 28;
            self.os.place(id, to, true);
            n += 1;
        }
        n
    }

    // ───────────── Fenêtres ─────────────

    fn scale_of(&self, o: usize) -> f64 { self.l.outs.get(o).map(|x| x.scale).unwrap_or(1.0) }

    fn adopt(&mut self, id: Id, f: &Facts, mode: Mode, startup: bool) {
        if self.denied.contains_key(&id) { return; }
        let Some(r) = self.os.rect(id) else { return };
        let fg = self.os.foreground() == id;
        let here = self.l.out_at(r.x + r.w / 2, r.y + r.h / 2);
        let rule = self.cfg.rules.iter().find(|r| r.matches(f)).cloned().unwrap_or_default();
        let floating = mode == Mode::Float;
        // Une boîte de dialogue s'ouvre avec la fenêtre dont elle dépend, une application sur l'écran où l'on travaille
        let owner = self.l.locate(f.owner);
        let out = owner.map(|p| p.0).or(if startup { here } else { None }).unwrap_or(self.l.active_out);
        let width = if rule.width > 0.0 { Some(rule.width) } else { None };
        // L'emplacement réel, s'il est sur un écran ; sinon au milieu du sien
        let area = self.l.outs[out].area;
        let float_at = if overlap(&r, &self.l.outs[out].full) { r } else { center_in(&area, &r) };
        if f.zoomed && !floating { self.os.unmaximize(id); }
        self.l.insert(id, Some(out), fg || startup, floating, width); // au démarrage : à la suite, dans l'ordre de l'écran
        if let Some((o, w)) = owner { if self.l.outs[o].active != w { self.l.send_window(id, o, w, None); } }
        self.wins.insert(id, Win { title: f.title.clone(), exe: f.exe.clone(), path: f.path.clone(), orig: float_at, was_zoomed: f.zoomed, float_at, from: (0.0, 0.0), cur: (0.0, 0.0), goal: Rect::default(), out,
            sent: None, real: None, full: Full::No, tries: 0, calm: self.now + 400 });
        self.mins.retain(|m| *m != id);
        if rule.ws > 0 {
            if startup || !fg { self.l.send_window(id, out, rule.ws - 1, None); }
            else { self.l.activate(id); self.l.send_ws_to(rule.ws - 1); }
        }
        if self.cfg.corners != Corners::System { self.os.corners(id, self.cfg.corners); }
    }

    fn forget(&mut self, id: Id) -> bool {
        self.denied.remove(&id);
        self.mins.retain(|m| *m != id);
        if self.wins.remove(&id).is_none() { return false; }
        let focused = self.l.focused() == Some(id);
        if self.drag.map(|d| d.0) == Some(id) { self.drag = None; }
        self.l.remove(id);
        if focused { self.lost_at = Some(self.now); }
        true
    }

    /// Relit l'état d'une fenêtre et en tire les conséquences. Renvoie vrai si la disposition a changé.
    fn refresh(&mut self, id: Id, startup: bool) -> bool {
        let Some(f) = self.os.facts(id) else { return self.forget(id) };
        if f.own { return false; }
        let known = self.wins.contains_key(&id);
        if known && (!f.visible || f.cloaked) { return self.forget(id); }
        if f.iconic {
            if !f.visible || !is_app(&f) { self.mins.retain(|m| *m != id); return false; }
            if !known { return false; }
            let orig = self.wins[&id].orig;
            self.forget(id);
            self.os.set_normal(id, orig); // sinon, garée au moment d'être réduite, elle reviendrait hors de l'écran
            self.mins.push(id);
            return true;
        }
        if !known {
            let mode = judge(&f, &self.cfg.rules);
            if mode == Mode::Ignore { return false; }
            self.adopt(id, &f, mode, startup);
            return self.wins.contains_key(&id);
        }
        let floating = self.l.is_floating(id);
        let real = self.os.rect(id);
        let dragged = self.drag.map(|d| d.0) == Some(id);
        let now = self.now;
        let Some(w) = self.wins.get_mut(&id) else { return false };
        if w.title != f.title { w.title = f.title.clone(); }
        if dragged { return false; }
        // Bouton « agrandir » : la colonne passe en pleine largeur (et en revient)
        if f.zoomed && !floating {
            if now < w.calm { self.check_at = Some(self.check_at.unwrap_or(0).max(w.calm)); return false; }
            w.calm = now + 400; w.sent = None; w.tries = 0;
            self.os.unmaximize(id);
            self.l.activate(id);
            self.l.toggle_full_of(id);
            return true;
        }
        // Plein écran décidé par l'application (vidéo, F11) : elle perd son cadre et couvre l'écran
        let full = self.l.outs.get(w.out).map(|o| o.full).unwrap_or_default();
        let bare = f.style & WS_CAPTION != WS_CAPTION || f.style & WS_THICKFRAME == 0;
        let covers = real.map(|r| r.x <= full.x + 1 && r.y <= full.y + 1 && r.right() >= full.right() - 1 && r.bottom() >= full.bottom() - 1).unwrap_or(false);
        if w.full != Full::Own && bare && covers { w.full = Full::Own; w.sent = real; return true; }
        if w.full == Full::Own && !(covers && bare) && w.sent.map(|s| s == full).unwrap_or(true) { w.full = Full::No; w.sent = None; return true; }
        // Déplacée par quelqu'un d'autre que Halo (l'application, Win + flèches…)
        if self.anim.is_none() && w.full == Full::No {
            if let (Some(r), Some(s)) = (real, w.sent) {
                if r != s && w.real != Some(r) && now >= w.calm {
                    if floating { if overlap(&r, &full) { w.float_at = r; w.sent = Some(r); w.cur = (r.x as f64, r.y as f64); w.goal = r; } }
                    else { w.sent = None; w.tries = 0; return true; }
                }
            }
        }
        false
    }

    // ───────────── Évènements ─────────────

    pub fn event(&mut self, ev: Ev) {
        if !self.cfg.on { return; }
        match ev {
            Ev::Changed(id) => {
                let before = self.wins.contains_key(&id);
                if self.refresh(id, false) {
                    self.arrange(true);
                    if before && !self.wins.contains_key(&id) { self.focus_after_loss(id); }
                    else if self.l.focused() == Some(id) { self.expect = None; }
                }
            }
            Ev::Foreground => self.foreground_changed(),
            Ev::MoveStart(id) => if self.wins.contains_key(&id) { if let Some(r) = self.os.rect(id) { self.drag = Some((id, r)); self.finish_anim(); } },
            Ev::MoveEnd(id) => self.drag_end(id),
        }
        self.update_ring();
    }

    fn drag_end(&mut self, id: Id) {
        let Some((d, r0)) = self.drag.take() else { return };
        if d != id { return; }
        let (Some(r), Some(w)) = (self.os.rect(id), self.wins.get_mut(&id)) else { return };
        w.sent = None; w.tries = 0; w.calm = self.now + 200;
        if w.full == Full::Asked { w.full = Full::No; }
        if self.l.is_floating(id) {
            w.float_at = r;
            let (cx, cy) = (r.x + r.w / 2, r.y + r.h / 2);
            self.l.dropped(id, cx, cy);
            self.l.activate(id);
        } else {
            // Redimensionnée : un des bords opposés n'a pas bougé. Sinon c'est un déplacement (même si Windows l'a « ancrée » au passage).
            let sized = (r.w != r0.w || r.h != r0.h) && (near(r.x, r0.x) || near(r.right(), r0.right())) && (near(r.y, r0.y) || near(r.bottom(), r0.bottom()));
            if sized { self.l.resized(id, r.w, r.h); }
            else { let (x, y) = self.os.cursor(); self.l.dropped(id, x, y); }
            // Elle repart de l'endroit où on l'a lâchée
            if let Some(w) = self.wins.get_mut(&id) { w.cur = (r.x as f64, r.y as f64); }
        }
        self.arrange(true);
    }

    fn foreground_changed(&mut self) {
        let f = self.os.foreground();
        if f == 0 { return; }
        // Écho d'une demande précédente (on passe vite d'une fenêtre à l'autre) : la dernière demande fait foi
        if let Some((want, until)) = self.expect {
            if f == want { self.expect = None; } else if self.now < until { return; } else { self.expect = None; }
        }
        // La fenêtre active vient de disparaître : c'est Windows qui choisit la suivante, pas toi. On reste sur l'espace affiché.
        if let Some(prev) = self.l.focused() { if prev != f && self.wins.contains_key(&prev) && self.refresh(prev, false) { self.arrange(true); } }
        if !self.wins.contains_key(&f) {
            if self.refresh(f, false) { self.arrange(true); }
            if !self.wins.contains_key(&f) { return; }
        }
        let Some((o, w)) = self.l.locate(f) else { return };
        let hidden = self.l.outs[o].active != w;
        if hidden && self.lost_at.map(|t| self.now < t + LOST).unwrap_or(false) { self.lost_at = None; self.focus_layout(); return; }
        if self.l.activate(f) { self.arrange(true); }
        self.order_floats();
    }

    /// Après la fermeture de la fenêtre active : le focus va à sa voisine, sauf si l'on est déjà ailleurs (Réglages de Halo…)
    fn focus_after_loss(&mut self, gone: Id) {
        if self.lost_at != Some(self.now) { return; }
        let fg = self.os.foreground();
        if fg == 0 || fg == gone || self.wins.contains_key(&fg) { self.focus_layout(); }
    }

    /// Donne le focus du système à la fenêtre active de la disposition
    /// Pendant que la vue d'ensemble est ouverte, aucune fenêtre ne prend le focus ; à sa fermeture, la fenêtre choisie le reçoit
    pub fn hold(&mut self, on: bool) {
        if self.held == on { return; }
        self.held = on;
        if !on && self.cfg.on { self.focus_layout(); }
    }
    fn focus_layout(&mut self) {
        if self.held { self.order_floats(); return; }
        match self.l.focused() {
            Some(id) => {
                if self.os.foreground() != id { self.expect = Some((id, self.now + ECHO)); self.retried = false; self.os.focus(id); }
                self.order_floats();
            }
            None => {
                let fg = self.os.foreground();
                if fg == 0 || self.wins.contains_key(&fg) || self.os.facts(fg).is_none() {
                    self.expect = None;
                    if let Some(o) = self.l.out().map(|o| o.full) { self.os.focus_desktop(o); }
                }
            }
        }
    }

    /// Les fenêtres flottantes restent au-dessus des colonnes
    fn order_floats(&mut self) {
        let Some(id) = self.l.focused() else { return };
        let floats: Vec<Id> = match self.l.ws() { Some(w) if !w.floating.contains(&id) => w.floating.iter().rev().copied().collect(), _ => return };
        for f in floats { self.os.order(id, f); }
    }

    // ───────────── Actions ─────────────

    /// Exécute une action de fenêtre. Faux si elle est inconnue.
    pub fn action(&mut self, a: &str) -> bool {
        // Utiles même sans pavage (dock, vue d'ensemble)
        if let Some((verb, id)) = a.split_once(':').and_then(|(v, i)| i.parse::<Id>().ok().map(|i| (v, i))) {
            match verb {
                "close" => { self.os.close(id); return true; }
                "min" => { self.os.minimize(id); return true; }
                "focus" => {
                    if self.cfg.on && self.l.contains(id) { self.l.activate(id); self.arrange(true); self.focus_layout(); self.update_ring(); }
                    else { self.os.focus(id); }
                    return true;
                }
                _ => {}
            }
        }
        if !self.cfg.on { return false; }
        let l = &mut self.l;
        let mut refocus = true;
        let moved = match a {
            "focus-left" => l.focus(Dir::Left), "focus-right" => l.focus(Dir::Right), "focus-up" => l.focus(Dir::Up), "focus-down" => l.focus(Dir::Down),
            "focus-first" => l.focus_edge(false), "focus-last" => l.focus_edge(true),
            "out-left" => l.focus_out(Dir::Left), "out-right" => l.focus_out(Dir::Right), "out-up" => l.focus_out(Dir::Up), "out-down" => l.focus_out(Dir::Down),
            "move-left" => l.shift(Dir::Left), "move-right" => l.shift(Dir::Right), "move-up" => l.shift(Dir::Up), "move-down" => l.shift(Dir::Down),
            "move-first" => l.shift_edge(false), "move-last" => l.shift_edge(true),
            "move-out-left" => l.send_out(Dir::Left), "move-out-right" => l.send_out(Dir::Right), "move-out-up" => l.send_out(Dir::Up), "move-out-down" => l.send_out(Dir::Down),
            "ws-down" => l.step_ws(1), "ws-up" => l.step_ws(-1), "ws-last" => l.previous_ws(),
            "move-ws-down" => l.send_ws(1), "move-ws-up" => l.send_ws(-1), "shift-ws-down" => l.shift_ws(1), "shift-ws-up" => l.shift_ws(-1),
            "width-next" => l.cycle_width(false), "width-prev" => l.cycle_width(true), "wider" => l.resize_width(1.0), "narrower" => l.resize_width(-1.0),
            "maximize" => l.toggle_full(), "expand" => l.expand_width(), "center" => l.center_column(),
            "taller" => l.resize_height(1.0), "shorter" => l.resize_height(-1.0), "reset-height" => l.reset_heights(),
            "consume-left" => l.consume_or_expel(Dir::Left), "consume-right" => l.consume_or_expel(Dir::Right), "consume" => l.consume(), "expel" => l.expel(),
            "tabbed" => l.toggle_tabbed(), "switch-layer" => l.switch_layer(),
            "float" => match l.toggle_float() {
                Some((id, true)) => { self.float_out(id); true }
                Some(_) => true,
                None => false,
            },
            "fullscreen" => {
                let Some(id) = l.focused() else { return true };
                let Some(w) = self.wins.get_mut(&id) else { return true };
                w.full = match w.full { Full::No => Full::Asked, _ => Full::No };
                w.sent = None; w.tries = 0;
                true
            }
            "close" => { if let Some(id) = l.focused() { self.os.close(id); } return true; }
            _ => {
                let n = |p: &str| a.strip_prefix(p).and_then(|x| x.parse::<usize>().ok()).filter(|x| *x >= 1);
                if let Some(n) = n("ws-") { l.goto_ws(n - 1) }
                else if let Some(n) = n("move-ws-") { l.send_ws_to(n - 1) }
                else if let Some(rest) = a.strip_prefix("goto:") {
                    // goto:<écran>:<espace>
                    let v: Vec<usize> = rest.split(':').filter_map(|x| x.parse().ok()).collect();
                    match v[..] { [o, n] => l.goto_ws_on(o, n), _ => return false }
                } else if let Some(rest) = a.strip_prefix("send:") {
                    // send:<fenêtre>:<écran>:<espace>[:<rang de colonne>] : glisser-déposer de la vue d'ensemble, sans changer d'espace
                    let v: Vec<isize> = rest.split(':').filter_map(|x| x.parse().ok()).collect();
                    refocus = false;
                    match v[..] {
                        [id, o, n] if o >= 0 && n >= 0 => l.send_window(id, o as usize, n as usize, None),
                        [id, o, n, at] if o >= 0 && n >= 0 && at >= 0 => l.send_window(id, o as usize, n as usize, Some(at as usize)),
                        _ => return false,
                    }
                } else { return false; }
            }
        };
        if moved { self.arrange(true); }
        // Même sans mouvement : le focus du système peut être ailleurs (fenêtre de Halo, bureau)
        if refocus {
            self.focus_layout();
            if moved && self.cfg.cursor { self.warp(); }
        }
        self.update_ring();
        true
    }

    /// Une fenêtre qui devient flottante reprend une taille raisonnable, au milieu de son écran
    fn float_out(&mut self, id: Id) {
        let Some((o, _)) = self.l.locate(id) else { return };
        let area = self.l.outs[o].area;
        let Some(w) = self.wins.get_mut(&id) else { return };
        let r = if overlap(&w.float_at, &area) { w.float_at } else { w.orig };
        w.float_at = center_in(&area, &Rect::new(0, 0, r.w.min(area.w * 4 / 5), r.h.min(area.h * 4 / 5)));
        w.sent = None;
    }

    fn warp(&mut self) {
        let Some(w) = self.l.focused().and_then(|id| self.wins.get(&id)) else { return };
        let r = w.goal;
        let (x, y) = self.os.cursor();
        if !r.contains(x, y) { self.os.warp(r.x + r.w / 2, r.y + r.h / 2); }
    }

    // ───────────── Placement ─────────────

    /// Calcule la place de chaque fenêtre et lance le mouvement
    fn arrange(&mut self, animate: bool) {
        self.check_at = None;
        let mut moving = false;
        let mut goals: Vec<(Id, Rect, usize)> = self.l.places().into_iter().map(|p| {
            let h = self.l.outs[p.out].full.h;
            (p.id, Rect::new(p.rect.x, p.rect.y + p.ws_delta * h, p.rect.w, p.rect.h), p.out)
        }).collect();
        for (o, out) in self.l.outs.iter().enumerate() {
            for (n, ws) in out.spaces.iter().enumerate() {
                let dy = (n as i32 - out.active as i32) * out.full.h;
                for id in &ws.floating {
                    if let Some(w) = self.wins.get_mut(id) {
                        if !overlap(&w.float_at, &out.full) { w.float_at = center_in(&out.area, &w.float_at); }
                        goals.push((*id, Rect::new(w.float_at.x, w.float_at.y + dy, w.float_at.w, w.float_at.h), o));
                    }
                }
            }
        }
        for (id, mut r, out) in goals {
            let Some(w) = self.wins.get_mut(&id) else { continue };
            if w.full != Full::No {
                let f = self.l.outs[out].full;
                let dy = self.l.locate(id).map(|(o, n)| (n as i32 - self.l.outs[o].active as i32) * f.h).unwrap_or(0);
                r = Rect::new(f.x, f.y + dy, f.w, f.h);
            }
            let fresh = w.sent.is_none() && w.goal == Rect::default();
            w.out = out;
            w.goal = r;
            let to = (r.x as f64, r.y as f64);
            if fresh || !animate || self.cfg.anim == 0 { w.cur = to; }
            w.from = w.cur;
            if w.cur != to { moving = true; }
        }
        self.anim = if moving { Some((self.now, self.cfg.anim.max(1))) } else { None };
        self.apply();
        if self.anim.is_none() { self.check_at = Some(self.now + CHECK); }
    }

    fn finish_anim(&mut self) {
        if self.anim.take().is_none() { return; }
        for w in self.wins.values_mut() { w.cur = (w.goal.x as f64, w.goal.y as f64); }
        self.apply();
        self.check_at = Some(self.now + CHECK);
    }

    /// Où mettre une fenêtre qu'on ne doit pas voir : sous le bas des écrans, dans la largeur du sien (même échelle d'affichage)
    fn parking(&self, out: usize, w: i32, h: i32) -> Rect {
        let f = self.l.outs[out].full;
        let bottom = self.l.outs.iter().map(|o| o.full.bottom()).max().unwrap_or(f.bottom());
        Rect::new(f.x + (f.w - w).max(0) / 2, bottom + 400, w, h)
    }

    /// Vrai si une fenêtre à cette place se voit sur son écran sans déborder sur un autre
    fn visible(&self, id: Id, r: &Rect, out: usize) -> bool {
        let Some(o) = self.l.outs.get(out) else { return false };
        if !overlap(r, &o.full) { return false; }
        if self.l.is_floating(id) { return true; }
        !self.l.outs.iter().enumerate().any(|(i, x)| i != out && overlap(r, &x.full))
    }

    fn apply(&mut self) {
        let ids: Vec<Id> = self.wins.keys().copied().collect();
        let drag = self.drag.map(|d| d.0);
        let mut denied = Vec::new();
        for id in ids {
            if drag == Some(id) { continue; }
            let w = &self.wins[&id];
            if w.goal == Rect::default() { continue; }
            let r = Rect::new(w.cur.0.round() as i32, w.cur.1.round() as i32, w.goal.w, w.goal.h);
            let r = if self.visible(id, &r, w.out) { r } else { self.parking(w.out, r.w, r.h) };
            if w.sent == Some(r) { continue; }
            let size = w.sent.map(|s| s.w != r.w || s.h != r.h).unwrap_or(true);
            if self.os.place(id, r, size) { if let Some(w) = self.wins.get_mut(&id) { w.sent = Some(r); w.real = None; w.calm = w.calm.max(self.now + 250); } }
            else { denied.push(id); }
        }
        if denied.is_empty() { return; }
        for id in denied {
            let exe = self.wins.get(&id).map(|w| w.exe.clone()).unwrap_or_default();
            self.forget(id);
            self.lost_at = None;
            self.denied.insert(id, exe);
        }
        self.arrange(true);
    }

    /// Compare les positions réelles à celles demandées : tailles minimales, applications qui résistent
    fn check(&mut self) {
        self.check_at = None;
        let mut again = false;
        let ids: Vec<Id> = self.wins.keys().copied().collect();
        for id in ids {
            if self.drag.map(|d| d.0) == Some(id) { continue; }
            let floating = self.l.is_floating(id);
            let Some(real) = self.os.rect(id) else { continue };
            if !floating && self.wins[&id].sent != Some(real) && self.os.facts(id).map(|f| f.zoomed || f.iconic).unwrap_or(true) { again |= self.refresh(id, false); continue; }
            let w = self.wins.get_mut(&id).unwrap();
            let Some(sent) = w.sent else { continue };
            w.real = Some(real);
            if w.full != Full::No || real == sent { w.tries = 0; continue; }
            let shown = self.l.outs.iter().any(|o| overlap(&sent, &o.full));
            if floating {
                if shown && overlap(&real, &self.l.outs[w.out].full) { w.float_at = real; w.sent = Some(real); w.cur = (real.x as f64, real.y as f64); w.goal = real; }
                else if w.tries < 2 { w.tries += 1; w.sent = None; again = true; }
                continue;
            }
            // Plus grande que demandé : elle a une taille minimale, la colonne s'y adapte
            if shown && (real.w > sent.w + 2 || real.h > sent.h + 2) && w.tries < 2 {
                w.tries += 1;
                let old = self.l.outs.iter().flat_map(|o| &o.spaces).flat_map(|s| &s.cols).flat_map(|c| &c.tiles).find(|t| t.id == id).map(|t| t.min).unwrap_or((0, 0));
                let min = (if real.w > sent.w + 2 { real.w } else { old.0 }, if real.h > sent.h + 2 { real.h } else { old.1 });
                if self.l.set_min(id, min) { w.sent = None; again = true; continue; }
            }
            if !near(real.x, sent.x) || !near(real.y, sent.y) || (w.tries == 0 && (!near(real.w, sent.w) || !near(real.h, sent.h))) {
                if w.tries < 3 { w.tries += 1; w.sent = None; again = true; }
                else if shown && real.w > 0 && (real.x - sent.x).abs() > 40 {
                    // Rien à faire, elle ne veut pas être rangée : elle flotte là où elle tient à être
                    w.float_at = real; w.sent = None; w.tries = 0;
                    self.l.set_float(id, true);
                    again = true;
                }
            }
        }
        if again { self.arrange(true); }
    }

    /// Avance d'une image. Renvoie l'instant du prochain rendez-vous (None = rien de prévu).
    pub fn tick(&mut self) -> Option<u64> {
        if !self.cfg.on { return None; }
        if let Some((start, dur)) = self.anim {
            let t = ((self.now.saturating_sub(start)) as f64 / dur as f64).min(1.0);
            let e = 1.0 - (1.0 - t).powi(3);
            for w in self.wins.values_mut() {
                let g = (w.goal.x as f64, w.goal.y as f64);
                w.cur = if t >= 1.0 { g } else { (w.from.0 + (g.0 - w.from.0) * e, w.from.1 + (g.1 - w.from.1) * e) };
            }
            if t >= 1.0 { self.anim = None; self.check_at = Some(self.now + CHECK); }
            self.apply();
            self.update_ring();
            if self.anim.is_some() { return Some(self.now + 1); }
        }
        if self.check_at.map(|t| self.now >= t).unwrap_or(false) { self.check(); self.update_ring(); }
        if let Some((id, until)) = self.expect {
            if self.now >= until {
                self.expect = None;
                let late = self.l.focused() == Some(id) && self.wins.contains_key(&id) && self.os.foreground() != id;
                if late && !self.retried { self.retried = true; self.expect = Some((id, self.now + ECHO)); self.os.focus(id); }
                else { self.foreground_changed(); self.update_ring(); }
            }
        }
        let next = [self.anim.map(|_| self.now + 1), self.check_at, self.expect.map(|e| e.1)].into_iter().flatten().min();
        if self.cfg.follow_mouse { Some(next.unwrap_or(u64::MAX).min(self.now + 60)) } else { next }
    }
    pub fn animating(&self) -> bool { self.anim.is_some() }

    /// Le focus suit la souris (si l'option est active)
    pub fn follow_mouse(&mut self) {
        if !self.cfg.on || !self.cfg.follow_mouse || self.anim.is_some() || self.drag.is_some() { return; }
        let at = self.os.cursor();
        if at == self.hover.0 { return; }
        let id = self.os.hovered();
        self.hover = (at, id);
        if id == 0 || self.l.focused() == Some(id) || !self.wins.contains_key(&id) { return; }
        // Une colonne à moitié visible ferait défiler la vue sous la souris : on ne la prend que si elle est entière
        let Some(w) = self.wins.get(&id) else { return };
        let f = self.l.outs[w.out].full;
        if w.goal.x < f.x || w.goal.right() > f.right() { return; }
        self.l.activate(id);
        self.arrange(true);
        self.focus_layout();
        self.update_ring();
    }

    /// Relevé complet, de temps en temps : rattrape tout évènement manqué
    pub fn poll(&mut self) {
        if !self.cfg.on { return; }
        let mut changed = self.sync_outputs();
        if changed { for w in self.wins.values_mut() { w.sent = None; } }
        let mut seen = self.os.windows();
        for id in self.wins.keys() { if !seen.contains(id) { seen.push(*id); } }
        let before = self.l.focused();
        for id in seen { if self.refresh(id, false) { changed = true; } }
        let mins: Vec<Id> = self.mins.clone();
        for id in mins { if self.os.facts(id).map(|f| !f.iconic).unwrap_or(true) { self.mins.retain(|m| *m != id); } }
        if changed {
            self.arrange(true);
            if let Some(b) = before { if !self.wins.contains_key(&b) { self.focus_after_loss(b); } }
        }
        // Changement de focus passé inaperçu
        if self.expect.is_none() && self.drag.is_none() { let f = self.os.foreground(); if f != 0 && self.l.focused() != Some(f) && self.wins.contains_key(&f) { self.foreground_changed(); } }
        self.update_ring();
    }

    /// Contour coloré autour de la fenêtre active
    fn update_ring(&mut self) {
        let mut want = None;
        if self.cfg.on && !self.cfg.ring.is_empty() && self.drag.is_none() {
            if let Some(id) = self.l.focused() {
                if let Some(w) = self.wins.get(&id) {
                    if let Some(r) = w.sent {
                        let shown = self.l.outs.iter().any(|o| overlap(&r, &o.full));
                        if w.full == Full::No && shown && self.os.foreground() == id {
                            let under = self.l.ws().filter(|x| !x.focus_float).and_then(|x| x.floating.first().copied()).unwrap_or(0);
                            want = Some(Ring { rect: r, scale: self.scale_of(w.out), under });
                        }
                    }
                }
            }
        }
        if want == self.last_ring { return; }
        let color = self.cfg.ring.clone();
        self.os.ring(want.clone(), &color);
        self.last_ring = want;
    }

    // ───────────── État pour l'interface ─────────────

    fn describe(&self, id: Id, r: Rect, float: bool) -> StWin {
        let (title, exe, path) = self.wins.get(&id).map(|w| (w.title.clone(), w.exe.clone(), w.path.clone())).unwrap_or_default();
        StWin { id, title, exe, path, float, x: r.x, y: r.y, w: r.w, h: r.h, min: false }
    }

    pub fn state(&mut self) -> State {
        // Titre de la fenêtre active : aussi sans pavage. Une fenêtre de Halo au premier plan n'efface pas le précédent.
        let fg = self.os.foreground();
        match if fg == 0 { None } else { self.os.facts(fg) } {
            Some(f) if f.own => { if let Some(id) = self.last_focus.as_ref().map(|x| x.id) { if !self.os.facts(id).map(|f| f.visible && !f.iconic).unwrap_or(false) { self.last_focus = None; } } }
            Some(f) if is_app(&f) => self.last_focus = Some(StFocus { id: fg, title: f.title, exe: f.exe }),
            _ => self.last_focus = None,
        }
        let mut outs = Vec::new();
        if self.cfg.on {
            for (o, out) in self.l.outs.iter().enumerate() {
                let spaces = out.spaces.iter().enumerate().map(|(n, ws)| {
                    let mut wins: Vec<StWin> = self.l.preview(o, n).into_iter().map(|(id, r)| self.describe(id, r, false)).collect();
                    for id in &ws.floating {
                        if let Some(w) = self.wins.get(id) { let r = w.float_at; wins.push(self.describe(*id, Rect::new(r.x - out.full.x, r.y - out.full.y, r.w, r.h), true)); }
                    }
                    StSpace { key: ws.key, n: n + 1, active: n == out.active, wins, focus: ws.active_id().unwrap_or(0) }
                }).collect();
                outs.push(StOut { name: out.name.clone(), w: out.full.w, h: out.full.h, x: out.full.x, y: out.full.y, active: o == self.l.active_out, spaces });
            }
        }
        let mut elevated: Vec<String> = self.denied.values().filter(|x| !x.is_empty()).cloned().collect();
        elevated.sort(); elevated.dedup();
        let mut mins = Vec::new();
        for id in self.mins.clone() {
            if let Some(f) = self.os.facts(id) { mins.push(StWin { id, title: f.title, exe: f.exe, path: f.path, float: false, x: 0, y: 0, w: 0, h: 0, min: true }); }
        }
        State { supported: true, on: self.cfg.on, outs, focus: self.last_focus.clone(), elevated, mins }
    }
}

// ======================================================================================================================
#[cfg(test)]
mod tests {
    use super::*;

    /// Faux système : quelques fenêtres en mémoire, avec le comportement de Windows qui compte ici
    #[derive(Default)]
    struct Fake { mons: Vec<Monitor>, wins: Vec<(Id, Facts, Rect)>, min: HashMap<Id, (i32, i32)>, locked: Vec<Id>, elevated: Vec<Id>, fg: Id, cur: (i32, i32), ring: Option<Ring>, normal: HashMap<Id, Rect>, placed: usize, order: Vec<(Id, Id)>, desk: usize, /** Demandes de focus à ignorer */ deaf: usize }

    fn facts(title: &str) -> Facts { Facts { title: title.into(), class: "App".into(), exe: title.to_lowercase(), path: format!("C:\\{title}.exe"), visible: true, style: WS_CAPTION | WS_THICKFRAME, ..Facts::default() } }

    impl Fake {
        fn w(&mut self, id: Id) -> Option<&mut (Id, Facts, Rect)> { self.wins.iter_mut().find(|w| w.0 == id) }
    }
    impl Os for Fake {
        fn monitors(&mut self) -> Vec<Monitor> { self.mons.clone() }
        fn windows(&mut self) -> Vec<Id> { self.wins.iter().map(|w| w.0).collect() }
        fn facts(&mut self, id: Id) -> Option<Facts> { self.w(id).map(|w| w.1.clone()) }
        fn rect(&mut self, id: Id) -> Option<Rect> { self.w(id).map(|w| w.2) }
        fn place(&mut self, id: Id, r: Rect, size: bool) -> bool {
            if self.elevated.contains(&id) { return false; }
            self.placed += 1;
            if self.locked.contains(&id) { return true; }
            let m = self.min.get(&id).copied().unwrap_or((0, 0));
            if let Some(w) = self.w(id) { w.2.x = r.x; w.2.y = r.y; if size { w.2.w = r.w.max(m.0); w.2.h = r.h.max(m.1); } }
            true
        }
        fn unmaximize(&mut self, id: Id) { if let Some(w) = self.w(id) { w.1.zoomed = false; } }
        fn maximize(&mut self, id: Id) { if let Some(w) = self.w(id) { w.1.zoomed = true; } }
        fn set_normal(&mut self, id: Id, r: Rect) { self.normal.insert(id, r); }
        fn minimize(&mut self, id: Id) { if let Some(w) = self.w(id) { w.1.iconic = true; } }
        fn foreground(&mut self) -> Id { self.fg }
        fn focus(&mut self, id: Id) { if self.deaf > 0 { self.deaf -= 1; } else { self.fg = id; } }
        fn focus_desktop(&mut self, _: Rect) { self.fg = 0; self.desk += 1; }
        fn close(&mut self, id: Id) { self.wins.retain(|w| w.0 != id); if self.fg == id { self.fg = 0; } }
        fn cursor(&mut self) -> (i32, i32) { self.cur }
        fn warp(&mut self, x: i32, y: i32) { self.cur = (x, y); }
        fn hovered(&mut self) -> Id { let (x, y) = self.cur; self.wins.iter().find(|w| w.2.contains(x, y)).map(|w| w.0).unwrap_or(0) }
        fn order(&mut self, id: Id, above: Id) { self.order.push((id, above)); }
        fn corners(&mut self, _: Id, _: Corners) {}
        fn ring(&mut self, r: Option<Ring>, _: &str) { self.ring = r; }
    }

    type E = Engine<Fake>;
    const FULL: Rect = Rect { x: 0, y: 0, w: 1920, h: 1080 };
    fn mon(name: &str, x: i32) -> Monitor { Monitor { name: name.into(), full: Rect::new(x, 0, 1920, 1080), scale: 1.0 } }
    fn cfg() -> Cfg { Cfg { on: true, gap: 10.0, ring: "#ffffff".into(), ..Cfg::default() } }

    fn boot(ids: &[Id]) -> E {
        let mut os = Fake { mons: vec![mon("A", 0)], ..Fake::default() };
        for id in ids { os.wins.push((*id, facts(&format!("App{id}")), Rect::new(50 * *id as i32, 100, 800, 600))); }
        os.fg = ids.last().copied().unwrap_or(0);
        let mut e = Engine::new(os);
        e.set_reserve(Reserve { top: 32.0, ..Reserve::default() });
        e.configure(cfg());
        settle(&mut e);
        e
    }
    /// Laisse passer le temps jusqu'au repos
    fn settle(e: &mut E) { for _ in 0..200 { e.now += 25; if e.tick().is_none() { return; } } panic!("le moteur ne se repose jamais"); }
    fn open(e: &mut E, id: Id) { open_with(e, id, facts(&format!("App{id}")), Rect::new(300, 200, 700, 500)); }
    fn open_with(e: &mut E, id: Id, f: Facts, r: Rect) {
        e.os.wins.insert(0, (id, f, r));
        e.event(Ev::Changed(id));
        e.os.fg = id;
        e.event(Ev::Foreground);
        settle(e);
    }
    fn close(e: &mut E, id: Id) { e.os.close(id); e.event(Ev::Changed(id)); settle(e); }
    fn rect(e: &mut E, id: Id) -> Rect { e.os.rect(id).unwrap() }
    fn seen(e: &mut E, id: Id) -> bool { let r = rect(e, id); e.os.mons.iter().any(|m| m.full.intersects(&r)) }
    fn act(e: &mut E, a: &str) { assert!(e.action(a), "action inconnue : {a}"); settle(e); }

    #[test]
    fn judges_windows_like_alt_tab() {
        let app = facts("App");
        assert_eq!(judge(&app, &[]), Mode::Tile);
        assert_eq!(judge(&Facts { visible: false, ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { cloaked: true, ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { own: true, ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { title: "".into(), ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { class: "Shell_TrayWnd".into(), ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { ex: WS_EX_TOOLWINDOW, ..app.clone() }, &[]), Mode::Ignore);
        assert_eq!(judge(&Facts { ex: WS_EX_TOOLWINDOW | WS_EX_APPWINDOW, ..app.clone() }, &[]), Mode::Tile);
        assert_eq!(judge(&Facts { owner: 7, ..app.clone() }, &[]), Mode::Float);
        assert_eq!(judge(&Facts { style: WS_CAPTION, ..app.clone() }, &[]), Mode::Float); // taille fixe
        assert_eq!(judge(&Facts { style: 0x8000_0000, ..app.clone() }, &[]), Mode::Ignore); // jeu, écran d'accueil
    }

    #[test]
    fn rules_win_over_the_guess() {
        let f = Facts { exe: "calc".into(), title: "Calculatrice".into(), ..facts("x") };
        let rule = |exe: &str, title: &str, mode| Rule { exe: exe.into(), title: title.into(), mode, ..Rule::default() };
        assert_eq!(judge(&f, &[rule("Calc.exe", "", Mode::Float)]), Mode::Float);
        assert_eq!(judge(&f, &[rule("autre", "", Mode::Float)]), Mode::Tile);
        assert_eq!(judge(&f, &[rule("", "calculat", Mode::Ignore)]), Mode::Ignore);
        assert_eq!(judge(&f, &[rule("", "", Mode::Ignore)]), Mode::Tile); // règle vide : ne s'applique à personne
        assert_eq!(judge(&Facts { style: 0x8000_0000, ..f }, &[rule("calc", "", Mode::Tile)]), Mode::Tile);
    }

    #[test]
    fn turning_on_tiles_from_left_to_right() {
        let mut e = boot(&[1, 2]);
        assert_eq!(rect(&mut e, 1), Rect::new(10, 42, 945, 1028));
        assert_eq!(rect(&mut e, 2), Rect::new(965, 42, 945, 1028));
        let ring = e.os.ring.clone().unwrap();
        assert_eq!(ring.rect, rect(&mut e, 2));
    }

    #[test]
    fn turning_off_puts_everything_back() {
        let mut e = boot(&[1, 2, 3, 4]);
        act(&mut e, "ws-down");
        assert!(!seen(&mut e, 1));
        e.configure(Cfg { on: false, ..cfg() });
        for id in 1..=4 { assert_eq!(rect(&mut e, id), Rect::new(50 * id as i32, 100, 800, 600)); }
        assert!(e.os.ring.is_none() && !e.on());
    }

    #[test]
    fn a_new_window_opens_at_the_right_of_the_active_one() {
        let mut e = boot(&[1, 2]);
        act(&mut e, "focus-left");
        open(&mut e, 9);
        let (a, b, c) = (rect(&mut e, 1).x, rect(&mut e, 9).x, e.l.places());
        assert!(a < b);
        assert_eq!(c.iter().map(|p| p.id).collect::<Vec<_>>(), vec![1, 9, 2]);
        assert_eq!(e.l.focused(), Some(9));
    }

    #[test]
    fn closing_gives_the_focus_to_the_neighbour() {
        let mut e = boot(&[1, 2, 3]);
        act(&mut e, "focus-left");
        assert_eq!(e.os.fg, 2);
        close(&mut e, 2);
        assert_eq!(e.os.fg, 3);
        assert_eq!(e.l.ids().len(), 2);
    }

    #[test]
    fn closing_never_jumps_to_another_workspace() {
        let mut e = boot(&[1, 2]);
        act(&mut e, "move-ws-down"); // 2 seule sur le deuxième espace, 1 garée
        assert_eq!(e.l.outs[0].active, 1);
        // La fenêtre 2 se ferme et Windows réveille la 1 AVANT de prévenir que 2 a disparu
        e.os.close(2);
        e.os.fg = 1;
        e.event(Ev::Foreground);
        e.event(Ev::Changed(2));
        settle(&mut e);
        assert_eq!(e.l.outs[0].active, 1, "on reste sur l'espace vide");
        assert!(!seen(&mut e, 1));
        assert_eq!(e.os.fg, 0);
    }

    #[test]
    fn alt_tab_to_a_parked_window_brings_its_workspace() {
        let mut e = boot(&[1, 2]);
        act(&mut e, "ws-down");
        assert!(!seen(&mut e, 1) && !seen(&mut e, 2));
        e.now += 1000;
        e.os.fg = 1;
        e.event(Ev::Foreground);
        settle(&mut e);
        assert_eq!(e.l.outs[0].active, 0);
        assert!(seen(&mut e, 1));
        assert_eq!(e.l.focused(), Some(1));
    }

    #[test]
    fn late_focus_echoes_do_not_move_the_view_back() {
        let mut e = boot(&[1, 2, 3]);
        e.action("focus-left"); e.action("focus-left");
        assert_eq!(e.os.fg, 1);
        // Écho du passage par la fenêtre 2
        e.os.fg = 2; e.now += 10; e.event(Ev::Foreground);
        assert_eq!(e.l.focused(), Some(1));
        e.os.fg = 1; e.event(Ev::Foreground);
        settle(&mut e);
        assert_eq!(e.l.focused(), Some(1));
    }

    #[test]
    fn the_overview_keeps_the_focus_until_it_closes() {
        let mut e = boot(&[1, 2, 3]);
        e.os.fg = 0;
        e.hold(true);
        e.action("send:3:0:1"); settle(&mut e);
        e.action("close:2"); settle(&mut e);
        assert_eq!(e.os.fg, 0, "aucune fenêtre n'a pris le focus");
        e.hold(false); settle(&mut e);
        assert_eq!(e.os.fg, e.l.focused().unwrap());
    }

    #[test]
    fn a_slow_app_gets_a_second_chance_to_take_the_focus() {
        let mut e = boot(&[1, 2]);
        e.os.deaf = 1;
        e.action("focus-left");
        assert_eq!(e.os.fg, 2, "première demande ignorée");
        settle(&mut e);
        assert_eq!((e.os.fg, e.l.focused()), (1, Some(1)));
        // Celle qui refuse pour de bon : la disposition suit ce que montre le système
        e.os.deaf = 9;
        e.action("focus-right"); settle(&mut e);
        assert_eq!((e.os.fg, e.l.focused()), (1, Some(1)));
    }

    #[test]
    fn parked_windows_never_show_on_any_screen() {
        let mut e = boot(&[1, 2]);
        e.os.mons.push(mon("B", 1920));
        e.poll(); settle(&mut e);
        act(&mut e, "ws-3");
        for id in [1, 2] { assert!(!seen(&mut e, id)); let r = rect(&mut e, id); assert!(r.y > 1080 && r.y < 30000); }
    }

    #[test]
    fn animation_moves_step_by_step_and_never_resizes_twice() {
        let mut e = boot(&[1, 2, 3]);
        e.configure(Cfg { anim: 200, ..cfg() });
        settle(&mut e);
        let x0 = rect(&mut e, 2).x;
        e.action("focus-first");
        let mut xs = vec![];
        for _ in 0..10 { e.now += 20; e.tick(); xs.push(rect(&mut e, 2).x); }
        assert!(xs.windows(2).all(|p| p[1] >= p[0]), "{xs:?}");
        assert!(xs[0] > x0 && xs[0] < 965 && *xs.last().unwrap() == 965, "{x0} → {xs:?}");
    }

    #[test]
    fn maximize_button_makes_a_full_column_and_back() {
        let mut e = boot(&[1, 2]);
        e.now += 1000;
        for want in [1900, 945] {
            e.os.w(1).unwrap().1.zoomed = true;
            e.event(Ev::Changed(1));
            settle(&mut e);
            assert!(!e.os.facts(1).unwrap().zoomed);
            assert_eq!(rect(&mut e, 1).w, want);
            e.now += 1000;
        }
    }

    #[test]
    fn minimize_leaves_the_strip_and_restore_comes_back() {
        let mut e = boot(&[1, 2]);
        e.os.minimize(2); e.os.fg = 0;
        e.event(Ev::Changed(2)); settle(&mut e);
        assert_eq!(e.l.ids(), vec![1]);
        assert_eq!(e.os.normal[&2], Rect::new(100, 100, 800, 600));
        assert_eq!(e.state().mins.len(), 1);
        e.os.w(2).unwrap().1.iconic = false;
        e.event(Ev::Changed(2)); settle(&mut e);
        assert_eq!(e.l.ids().len(), 2);
        assert!(e.state().mins.is_empty());
    }

    #[test]
    fn a_minimum_size_widens_the_column() {
        let mut e = boot(&[1, 2]);
        e.os.min.insert(3, (1200, 0));
        open(&mut e, 3);
        assert_eq!(rect(&mut e, 3).w, 1200);
        let r = rect(&mut e, 3);
        assert!(r.right() <= 1920 && r.x >= 0, "{r:?}"); // entièrement visible malgré tout
        assert!(rect(&mut e, 2).right() + 10 <= r.x + 1);
    }

    #[test]
    fn a_stubborn_window_ends_up_floating() {
        let mut e = boot(&[1]);
        e.os.locked.push(5);
        open_with(&mut e, 5, facts("Têtue"), Rect::new(600, 300, 500, 400));
        assert!(e.l.is_floating(5));
        assert_eq!(rect(&mut e, 5), Rect::new(600, 300, 500, 400));
    }

    #[test]
    fn elevated_windows_are_reported_and_leave_no_hole() {
        let mut e = boot(&[1]);
        e.os.elevated.push(5);
        open(&mut e, 5);
        assert_eq!(e.l.ids(), vec![1]);
        assert_eq!(e.state().elevated, vec!["app5".to_string()]);
        e.poll(); settle(&mut e);
        assert_eq!(e.l.ids(), vec![1]);
    }

    #[test]
    fn dialogs_float_above_and_follow_their_workspace() {
        let mut e = boot(&[1]);
        open_with(&mut e, 7, Facts { owner: 1, ..facts("Enregistrer sous") }, Rect::new(400, 300, 500, 300));
        assert!(e.l.is_floating(7));
        assert_eq!(rect(&mut e, 7), Rect::new(400, 300, 500, 300));
        act(&mut e, "ws-down");
        assert!(!seen(&mut e, 7));
        act(&mut e, "ws-up");
        assert_eq!(rect(&mut e, 7), Rect::new(400, 300, 500, 300));
        act(&mut e, "switch-layer");
        assert_eq!(e.os.fg, 1);
        assert_eq!(e.os.order.last(), Some(&(1, 7))); // la colonne reste sous la boîte de dialogue
    }

    #[test]
    fn toggling_float_centres_the_window() {
        let mut e = boot(&[1, 2]);
        act(&mut e, "float");
        let r = rect(&mut e, 2);
        assert_eq!((r.w, r.h), (800, 600));
        assert!(near(r.x + r.w / 2, 960));
        act(&mut e, "float");
        assert_eq!(rect(&mut e, 2), Rect::new(965, 42, 945, 1028));
    }

    #[test]
    fn dragging_swaps_columns_and_resizing_changes_the_width() {
        let mut e = boot(&[1, 2]);
        e.event(Ev::MoveStart(2));
        e.os.w(2).unwrap().2 = Rect::new(40, 80, 945, 1028);
        e.os.cur = (100, 90);
        e.event(Ev::MoveEnd(2)); settle(&mut e);
        assert_eq!(rect(&mut e, 2).x, 10);
        assert_eq!(rect(&mut e, 1).x, 965);
        // Bord droit tiré de 200 px vers la gauche
        e.event(Ev::MoveStart(2));
        e.os.w(2).unwrap().2.w -= 200;
        e.event(Ev::MoveEnd(2)); settle(&mut e);
        assert!(near(rect(&mut e, 2).w, 745), "{:?}", rect(&mut e, 2));
        assert!(near(rect(&mut e, 1).x, 765));
    }

    #[test]
    fn a_window_moved_by_itself_is_put_back() {
        let mut e = boot(&[1, 2]);
        e.now += 1000;
        e.os.w(1).unwrap().2 = Rect::new(0, 0, 960, 1080); // Win + flèche gauche
        e.event(Ev::Changed(1)); settle(&mut e);
        assert_eq!(rect(&mut e, 1), Rect::new(10, 42, 945, 1028));
    }

    #[test]
    fn apps_can_go_fullscreen_and_return() {
        let mut e = boot(&[1, 2]);
        e.now += 1000;
        { let w = e.os.w(2).unwrap(); w.1.style = 0x8000_0000; w.2 = FULL; }
        e.event(Ev::Changed(2)); settle(&mut e);
        assert_eq!(rect(&mut e, 2), FULL);
        assert!(e.os.ring.is_none());
        { let w = e.os.w(2).unwrap(); w.1.style = WS_CAPTION | WS_THICKFRAME; w.2 = Rect::new(300, 200, 900, 700); }
        e.event(Ev::Changed(2)); settle(&mut e);
        assert_eq!(rect(&mut e, 2), Rect::new(965, 42, 945, 1028));
        act(&mut e, "fullscreen");
        assert_eq!(rect(&mut e, 2), FULL);
        act(&mut e, "ws-down");
        assert!(!seen(&mut e, 2));
        act(&mut e, "ws-up");
        assert_eq!(rect(&mut e, 2), FULL);
        act(&mut e, "fullscreen");
        assert_eq!(rect(&mut e, 2), Rect::new(965, 42, 945, 1028));
    }

    #[test]
    fn rules_choose_the_workspace_and_the_width() {
        let mut e = boot(&[1]);
        let mut c = cfg();
        c.rules = vec![Rule { exe: "app5".into(), width: 0.8, ws: 2, ..Rule::default() }];
        e.configure(c);
        open(&mut e, 5);
        assert_eq!(e.l.locate(5), Some((0, 1)));
        assert!(near(rect(&mut e, 5).w, 1518));
        assert_eq!(e.os.fg, 5);
    }

    #[test]
    fn rescue_brings_back_lost_windows_only() {
        let mut e = boot(&[]);
        e.configure(Cfg { on: false, ..cfg() });
        e.os.wins.push((1, facts("Perdue"), Rect::new(500, 1480, 900, 700)));
        e.os.wins.push((2, facts("Tranquille"), Rect::new(-50, 20, 900, 700)));
        assert_eq!(e.rescue(), 1);
        assert!(seen(&mut e, 1));
        assert_eq!(rect(&mut e, 2), Rect::new(-50, 20, 900, 700));
    }

    #[test]
    fn unplugging_a_screen_keeps_every_window_reachable() {
        let mut e = boot(&[1, 2]);
        e.os.mons.push(mon("B", 1920));
        e.poll(); settle(&mut e);
        act(&mut e, "move-out-right");
        assert!(rect(&mut e, 2).x >= 1920);
        e.os.mons.pop();
        e.poll(); settle(&mut e);
        assert_eq!(e.l.ids().len(), 2);
        e.now += 1000; e.os.fg = 2; e.event(Ev::Foreground); settle(&mut e);
        assert!(FULL.intersects(&rect(&mut e, 2)));
    }

    #[test]
    fn focus_follows_the_mouse_when_asked() {
        let mut e = boot(&[1, 2]);
        e.configure(Cfg { follow_mouse: true, ..cfg() });
        e.os.cur = (100, 500);
        e.now += 1000;
        e.follow_mouse();
        assert_eq!(e.os.fg, 1);
        e.os.fg = 2; e.follow_mouse(); // la souris n'a pas bougé : le clavier garde la main
        assert_eq!(e.os.fg, 2);
    }

    #[test]
    fn overview_drag_moves_a_window_without_leaving() {
        let mut e = boot(&[1, 2, 3]);
        act(&mut e, "send:1:0:1");
        assert_eq!(e.l.locate(1), Some((0, 1)));
        assert_eq!(e.l.outs[0].active, 0);
        let s = e.state();
        assert_eq!(s.outs[0].spaces.len(), 3); // deux occupés et un vide
        assert_eq!(s.outs[0].spaces[1].wins[0].id, 1);
        act(&mut e, "goto:0:1");
        assert_eq!(e.os.fg, 1);
    }

    #[test]
    fn unknown_actions_are_refused_and_off_means_off() {
        let mut e = boot(&[1]);
        assert!(!e.action("nimporte"));
        assert!(!e.action("send:1"));
        e.configure(Cfg { on: false, ..cfg() });
        assert!(!e.action("focus-left"));
        let n = e.os.placed;
        e.event(Ev::Changed(1)); e.event(Ev::Foreground); e.poll();
        assert_eq!(e.os.placed, n);
    }

    #[test]
    fn random_life_never_loses_a_window() {
        let acts = ["focus-left", "focus-right", "focus-up", "focus-down", "move-left", "move-right", "move-up", "move-down", "ws-down", "ws-up", "ws-1", "ws-3", "move-ws-down", "move-ws-up", "move-ws-2",
            "width-next", "maximize", "fullscreen", "consume-left", "consume-right", "consume", "expel", "tabbed", "float", "switch-layer", "out-right", "out-left", "move-out-right", "move-out-left", "shift-ws-down", "center", "expand"];
        let mut seed = 7u64;
        let mut rnd = |n: usize| { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; (seed % n as u64) as usize };
        let mut e = boot(&[1, 2, 3]);
        let mut next = 10;
        for step in 0..3000 {
            match rnd(12) {
                0 if e.os.wins.len() < 12 => { next += 1; open(&mut e, next); }
                1 if e.os.wins.len() > 1 => { let i = rnd(e.os.wins.len()); let id = e.os.wins[i].0; close(&mut e, id); }
                2 => { let i = rnd(e.os.wins.len()); let id = e.os.wins[i].0; e.now += 700; e.os.fg = id; e.event(Ev::Foreground); }
                3 => { let i = rnd(e.os.wins.len()); let z = &mut e.os.wins[i].1; z.iconic = !z.iconic; let id = e.os.wins[i].0; e.event(Ev::Changed(id)); }
                4 if step % 7 == 0 => { if e.os.mons.len() == 1 { e.os.mons.push(mon("B", 1920)); } else { e.os.mons.pop(); } e.poll(); }
                _ => { e.action(acts[rnd(acts.len())]); e.now += 30; }
            }
            settle(&mut e);
            // Toute fenêtre ouverte et non réduite est rangée ; celle qui a le focus se voit
            let open: Vec<Id> = e.os.wins.iter().filter(|w| !w.1.iconic).map(|w| w.0).collect();
            for id in &open { assert!(e.l.contains(*id), "étape {step} : fenêtre {id} perdue"); }
            assert_eq!(e.l.ids().len(), open.len(), "étape {step}");
            if let Some(f) = e.l.focused() { assert!(seen(&mut e, f), "étape {step} : la fenêtre active {f} n'est pas à l'écran ({:?})", e.os.rect(f)); }
        }
        e.configure(Cfg { on: false, ..cfg() });
        for i in 0..e.os.wins.len() { let (id, ic) = (e.os.wins[i].0, e.os.wins[i].1.iconic); if !ic { assert!(FULL.intersects(&rect(&mut e, id))); } }
    }
}
