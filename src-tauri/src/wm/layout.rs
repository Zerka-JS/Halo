//! Moteur de pavage défilant, inspiré de niri : aucune dépendance au système, tout est testé ici.
//!
//! - les fenêtres sont rangées en COLONNES sur une bande horizontale infinie ; ouvrir une fenêtre n'en redimensionne jamais une autre ;
//! - la vue défile juste assez pour montrer la colonne active ;
//! - les ESPACES DE TRAVAIL sont empilés verticalement, propres à chaque écran, et créés à la demande : il y en a toujours un vide
//!   à la fin, et ceux qui se vident disparaissent (sauf celui qu'on regarde) ;
//! - une colonne peut contenir plusieurs fenêtres (empilées ou en onglets).
//!
//! Ce fichier ne sait pas ce qu'est une fenêtre Windows : il manipule des identifiants et rend des rectangles.

/// Identifiant d'une fenêtre (HWND sous Windows)
pub type Id = isize;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rect { pub x: i32, pub y: i32, pub w: i32, pub h: i32 }

impl Rect {
    pub fn new(x: i32, y: i32, w: i32, h: i32) -> Rect { Rect { x, y, w, h } }
    pub fn right(&self) -> i32 { self.x + self.w }
    pub fn bottom(&self) -> i32 { self.y + self.h }
    pub fn contains(&self, x: i32, y: i32) -> bool { x >= self.x && x < self.right() && y >= self.y && y < self.bottom() }
    pub fn intersects(&self, o: &Rect) -> bool { self.x < o.right() && o.x < self.right() && self.y < o.bottom() && o.y < self.bottom() }
}

/// Quand centrer la colonne active
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Center {
    /// Jamais : la vue défile du strict nécessaire
    Never,
    /// Toujours au milieu de l'écran
    Always,
    /// Seulement quand elle ne tient pas à côté de la précédente
    Overflow,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Config {
    /// Espace entre les fenêtres et avec le bord (px logiques)
    pub gap: f64,
    /// Bande gardée à gauche et à droite pour laisser dépasser les colonnes voisines (px logiques)
    pub peek: f64,
    /// Largeur des nouvelles colonnes (part de l'écran)
    pub width: f64,
    /// Largeurs parcourues par « changer la largeur »
    pub presets: Vec<f64>,
    pub center: Center,
    /// Une colonne seule sur son espace est centrée
    pub center_single: bool,
    /// Haut / bas : passe à l'espace voisin quand on est au bout de la colonne
    pub vertical_ws: bool,
}

impl Default for Config {
    fn default() -> Config {
        Config { gap: 12.0, peek: 0.0, width: 0.5, presets: vec![1.0 / 3.0, 0.5, 2.0 / 3.0], center: Center::Never, center_single: false, vertical_ws: true }
    }
}

const MIN_WIDTH: f64 = 0.1;
const MAX_WIDTH: f64 = 1.0;
const STEP: f64 = 0.1;

#[derive(Clone, Debug)]
pub struct Tile {
    pub id: Id,
    /// Part de hauteur dans la colonne (relative aux autres fenêtres de la colonne)
    pub weight: f64,
    /// Taille minimale constatée (certaines applications refusent d'être plus petites)
    pub min: (i32, i32),
}

#[derive(Clone, Debug)]
pub struct Column {
    pub tiles: Vec<Tile>,
    pub active: usize,
    /// Part de la largeur de l'écran
    pub width: f64,
    /// Pleine largeur (la largeur d'avant est conservée)
    pub full: bool,
    /// Onglets : les fenêtres sont superposées, seule l'active se voit
    pub tabbed: bool,
}

impl Column {
    fn new(id: Id, width: f64) -> Column {
        Column { tiles: vec![Tile { id, weight: 1.0, min: (0, 0) }], active: 0, width, full: false, tabbed: false }
    }
    fn min_w(&self) -> i32 { self.tiles.iter().map(|t| t.min.0).max().unwrap_or(0) }
    pub fn active_id(&self) -> Id { self.tiles[self.active.min(self.tiles.len() - 1)].id }
}

#[derive(Clone, Debug)]
pub struct Workspace {
    /// Identité stable (l'interface s'en sert pour animer)
    pub key: u64,
    pub cols: Vec<Column>,
    pub active: usize,
    /// Abscisse (sur la bande) du bord gauche de la vue
    pub view: f64,
    /// Fenêtres flottantes, de la plus ancienne à la plus récente
    pub floating: Vec<Id>,
    /// La fenêtre active est la flottante `floating.last()`
    pub focus_float: bool,
    /// Vue à retrouver si la fenêtre qu'on vient d'ouvrir est refermée aussitôt
    back: Option<f64>,
}

impl Workspace {
    fn new(key: u64) -> Workspace {
        Workspace { key, cols: Vec::new(), active: 0, view: f64::NAN, floating: Vec::new(), focus_float: false, back: None }
    }
    pub fn is_empty(&self) -> bool { self.cols.is_empty() && self.floating.is_empty() }
    pub fn active_id(&self) -> Option<Id> {
        if self.focus_float { if let Some(f) = self.floating.last() { return Some(*f); } }
        self.cols.get(self.active).map(|c| c.active_id()).or_else(|| self.floating.last().copied())
    }
    fn find(&self, id: Id) -> Option<(usize, usize)> {
        self.cols.iter().enumerate().find_map(|(c, col)| col.tiles.iter().position(|t| t.id == id).map(|t| (c, t)))
    }
}

#[derive(Clone, Debug)]
pub struct Output {
    /// Nom stable de l'écran
    pub name: String,
    /// Surface totale
    pub full: Rect,
    /// Surface utilisable (sans la barre du haut ni le dock)
    pub area: Rect,
    pub scale: f64,
    pub spaces: Vec<Workspace>,
    pub active: usize,
    /// Espace précédent (aller-retour)
    prev: u64,
    /// Un autre écran touche ce bord : une colonne qui dépasse s'y verrait, on la cache donc entièrement
    pub wall_left: bool,
    pub wall_right: bool,
}

/// Où mettre une fenêtre
#[derive(Clone, Debug, PartialEq)]
pub struct Place {
    pub id: Id,
    /// Position si son espace de travail est affiché
    pub rect: Rect,
    /// Écart entre son espace et l'espace affiché de son écran (0 = affiché)
    pub ws_delta: i32,
    /// À montrer (faux : hors de l'écran)
    pub shown: bool,
    pub out: usize,
}

/// Description d'un écran donnée par le système
#[derive(Clone, Debug, PartialEq)]
pub struct OutputInfo { pub name: String, pub full: Rect, pub area: Rect, pub scale: f64 }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dir { Left, Right, Up, Down }

pub struct Layout {
    pub outs: Vec<Output>,
    pub active_out: usize,
    pub cfg: Config,
    next_key: u64,
}

impl Layout {
    pub fn new(cfg: Config) -> Layout { Layout { outs: Vec::new(), active_out: 0, cfg, next_key: 1 } }

    fn key(&mut self) -> u64 { self.next_key += 1; self.next_key }

    // ───────────── Écrans ─────────────

    /// Met à jour la liste des écrans. Les espaces d'un écran débranché rejoignent le premier écran. Renvoie vrai si quelque chose a changé.
    pub fn set_outputs(&mut self, infos: &[OutputInfo]) -> bool {
        if infos.is_empty() { return false; }
        let same = self.outs.len() == infos.len()
            && self.outs.iter().zip(infos).all(|(o, i)| o.name == i.name && o.full == i.full && o.area == i.area && o.scale == i.scale);
        if same { return false; }
        let active_name = self.outs.get(self.active_out).map(|o| o.name.clone());
        let mut old: Vec<Output> = std::mem::take(&mut self.outs);
        for i in infos {
            // Un autre écran touche-t-il ce bord, à une hauteur commune ?
            let near = |x: i32, left: bool| infos.iter().any(|j| j.name != i.name
                && (if left { (j.full.right() - x).abs() <= 2 } else { (j.full.x - x).abs() <= 2 })
                && j.full.y < i.full.bottom() && i.full.y < j.full.bottom());
            let (wall_left, wall_right) = (near(i.full.x, true), near(i.full.right(), false));
            match old.iter().position(|o| o.name == i.name) {
                Some(p) => {
                    let mut o = old.remove(p);
                    o.full = i.full; o.area = i.area; o.scale = i.scale; o.wall_left = wall_left; o.wall_right = wall_right;
                    self.outs.push(o);
                }
                None => {
                    let k = self.key();
                    self.outs.push(Output { name: i.name.clone(), full: i.full, area: i.area, scale: i.scale, spaces: vec![Workspace::new(k)], active: 0, prev: k, wall_left, wall_right });
                }
            }
        }
        // Écrans disparus : leurs espaces occupés passent sur le premier écran, avant l'espace vide final
        for o in old {
            for ws in o.spaces.into_iter().filter(|w| !w.is_empty()) {
                let first = &mut self.outs[0];
                let at = first.spaces.len().saturating_sub(1).max(if first.spaces[0].is_empty() { 0 } else { 1 });
                first.spaces.insert(at.min(first.spaces.len()), ws);
            }
        }
        self.active_out = active_name.and_then(|n| self.outs.iter().position(|o| o.name == n)).unwrap_or(0);
        for i in 0..self.outs.len() {
            self.tidy(i);
            for w in 0..self.outs[i].spaces.len() { self.settle(i, w, None); }
        }
        true
    }

    /// Applique de nouveaux réglages
    pub fn set_config(&mut self, cfg: Config) {
        self.cfg = cfg;
        for i in 0..self.outs.len() { for w in 0..self.outs[i].spaces.len() { self.settle(i, w, None); } }
    }

    // ───────────── Mesures ─────────────

    fn gap(&self, o: usize) -> f64 { (self.cfg.gap * self.outs[o].scale).round() }
    /// (bord gauche, largeur) de la vue de l'écran
    fn view_box(&self, o: usize) -> (f64, f64) {
        let out = &self.outs[o];
        let p = (self.cfg.peek * out.scale).round().min(out.area.w as f64 / 4.0);
        (out.area.x as f64 + p, out.area.w as f64 - 2.0 * p)
    }
    fn col_w(&self, o: usize, c: &Column) -> f64 {
        let (_, vw) = self.view_box(o);
        let g = self.gap(o);
        let p = if c.full { 1.0 } else { c.width };
        ((vw - g) * p - g).floor().max(c.min_w() as f64).max(40.0)
    }
    /// Abscisse de la colonne `i` sur la bande
    fn col_x(&self, o: usize, ws: &Workspace, i: usize) -> f64 {
        let g = self.gap(o);
        ws.cols.iter().take(i).map(|c| self.col_w(o, c) + g).sum()
    }

    /// Hauteurs des fenêtres d'une colonne
    fn heights(&self, o: usize, c: &Column) -> Vec<i32> {
        let g = self.gap(o) as i32;
        let h = self.outs[o].area.h - 2 * g;
        let n = c.tiles.len() as i32;
        if c.tabbed || n == 1 { return vec![h; n as usize]; }
        let avail = (h - g * (n - 1)).max(n * 20) as f64;
        // Les fenêtres qui ont une hauteur minimale sont servies d'abord, le reste est partagé selon les poids
        let mut fixed: Vec<Option<f64>> = vec![None; n as usize];
        loop {
            let used: f64 = fixed.iter().flatten().sum();
            let total: f64 = c.tiles.iter().zip(&fixed).filter(|(_, f)| f.is_none()).map(|(t, _)| t.weight).sum();
            let mut again = false;
            for (i, t) in c.tiles.iter().enumerate() {
                if fixed[i].is_none() && total > 0.0 {
                    let share = (avail - used).max(0.0) * t.weight / total;
                    if share < t.min.1 as f64 { fixed[i] = Some(t.min.1 as f64); again = true; break; }
                }
            }
            if !again {
                let mut out: Vec<i32> = c.tiles.iter().enumerate()
                    .map(|(i, t)| fixed[i].unwrap_or_else(|| (avail - used).max(0.0) * t.weight / total).floor().max(20.0) as i32).collect();
                // Les pixels perdus par l'arrondi vont à la dernière fenêtre
                let rest = avail as i32 - out.iter().sum::<i32>();
                if rest > 0 && rest <= n { if let Some(l) = out.last_mut() { *l += rest; } }
                return out;
            }
        }
    }

    // ───────────── Défilement ─────────────

    fn fit(&self, cur: f64, vw: f64, x: f64, w: f64, g: f64) -> f64 {
        if vw <= w { return x; } // plus large que la vue : alignée à gauche
        let pad = ((vw - w) / 2.0).clamp(0.0, g);
        let (left, right) = (x - pad, x + w + pad - vw);
        if cur.is_nan() { return if right <= -g { -g } else { right.max(-g) }; }
        if right <= cur && cur <= left { return cur; } // déjà entièrement visible
        if (cur - left).abs() <= (cur - right).abs() { left } else { right }
    }

    /// Recale la vue de l'espace pour montrer la colonne active. `from` : colonne active précédente (pour « centrer si ça déborde »).
    fn settle(&mut self, o: usize, w: usize, from: Option<usize>) {
        let ws = &self.outs[o].spaces[w];
        if ws.cols.is_empty() { self.outs[o].spaces[w].view = f64::NAN; return; }
        let i = ws.active.min(ws.cols.len() - 1);
        let (g, (_, vw)) = (self.gap(o), self.view_box(o));
        let (x, cw) = (self.col_x(o, ws, i), self.col_w(o, &ws.cols[i]));
        let centered = if vw <= cw { x } else { x - (vw - cw) / 2.0 };
        let v = if ws.cols.len() == 1 && self.cfg.center_single { centered } else {
            match self.cfg.center {
                Center::Always => centered,
                Center::Never => self.fit(ws.view, vw, x, cw, g),
                Center::Overflow => match from {
                    Some(p) if p != i && ws.cols.len() > 1 => {
                        let s = if p > i { (i + 1).min(ws.cols.len() - 1) } else { i.saturating_sub(1) };
                        let (sx, sw) = (self.col_x(o, ws, s), self.col_w(o, &ws.cols[s]));
                        let total = (if sx < x { x - sx + cw } else { sx - x + sw }) + 2.0 * g;
                        if total <= vw { self.fit(ws.view, vw, x, cw, g) } else { centered }
                    }
                    _ => self.fit(ws.view, vw, x, cw, g),
                },
            }
        };
        let ws = &mut self.outs[o].spaces[w];
        ws.active = i;
        ws.view = v.round();
    }

    // ───────────── Espaces de travail ─────────────

    /// Un espace vide à la fin, pas d'espace vide ailleurs (sauf celui qui est affiché)
    fn tidy(&mut self, o: usize) {
        let key = self.outs[o].spaces.get(self.outs[o].active).map(|w| w.key);
        let last = self.outs[o].spaces.len().saturating_sub(1);
        let out = &mut self.outs[o];
        let mut i = 0;
        out.spaces.retain(|w| { let keep = !w.is_empty() || Some(w.key) == key || i == last; i += 1; keep });
        if out.spaces.last().map(|w| !w.is_empty()).unwrap_or(true) {
            let k = self.key();
            self.outs[o].spaces.push(Workspace::new(k));
        } else {
            // Deux espaces vides à la suite en fin de liste : l'affiché suffit
            let out = &mut self.outs[o];
            let n = out.spaces.len();
            if n >= 2 && out.spaces[n - 2].is_empty() && Some(out.spaces[n - 2].key) == key { out.spaces.pop(); }
        }
        let out = &mut self.outs[o];
        out.active = key.and_then(|k| out.spaces.iter().position(|w| w.key == k)).unwrap_or(0).min(out.spaces.len() - 1);
    }

    pub fn out(&self) -> Option<&Output> { self.outs.get(self.active_out) }
    pub fn ws(&self) -> Option<&Workspace> { self.out().map(|o| &o.spaces[o.active]) }
    fn cur(&self) -> Option<(usize, usize)> { self.outs.get(self.active_out).map(|o| (self.active_out, o.active)) }

    /// Fenêtre qui doit avoir le focus
    pub fn focused(&self) -> Option<Id> { self.ws().and_then(|w| w.active_id()) }

    /// (écran, espace) d'une fenêtre
    pub fn locate(&self, id: Id) -> Option<(usize, usize)> {
        self.outs.iter().enumerate().find_map(|(o, out)| out.spaces.iter().position(|w| w.find(id).is_some() || w.floating.contains(&id)).map(|w| (o, w)))
    }
    pub fn contains(&self, id: Id) -> bool { self.locate(id).is_some() }
    pub fn is_floating(&self, id: Id) -> bool { self.locate(id).map(|(o, w)| self.outs[o].spaces[w].floating.contains(&id)).unwrap_or(false) }
    #[cfg(test)]
    pub fn ids(&self) -> Vec<Id> {
        self.outs.iter().flat_map(|o| &o.spaces).flat_map(|w| w.cols.iter().flat_map(|c| c.tiles.iter().map(|t| t.id)).chain(w.floating.iter().copied())).collect()
    }
    pub fn out_at(&self, x: i32, y: i32) -> Option<usize> { self.outs.iter().position(|o| o.full.contains(x, y)) }

    fn go_ws(&mut self, o: usize, w: usize) -> bool {
        let n = self.outs[o].spaces.len();
        let w = w.min(n - 1);
        if w == self.outs[o].active { return false; }
        let (from, to) = (self.outs[o].spaces[self.outs[o].active].key, self.outs[o].spaces[w].key);
        self.outs[o].prev = from;
        self.outs[o].active = self.outs[o].spaces.iter().position(|x| x.key == to).unwrap_or(0);
        self.tidy(o);
        true
    }

    // ───────────── Fenêtres : arrivée, départ, focus ─────────────

    /// Ajoute une fenêtre dans une nouvelle colonne, à droite de la colonne active de l'écran `out` (écran actif par défaut).
    pub fn insert(&mut self, id: Id, out: Option<usize>, focus: bool, floating: bool, width: Option<f64>) {
        if self.outs.is_empty() || self.contains(id) { return; }
        let o = out.unwrap_or(self.active_out).min(self.outs.len() - 1);
        let w = self.outs[o].active;
        let def = width.unwrap_or(self.cfg.width).clamp(MIN_WIDTH, MAX_WIDTH);
        if floating {
            let ws = &mut self.outs[o].spaces[w];
            ws.floating.push(id);
            if focus { ws.focus_float = true; }
        } else {
            let ws = &mut self.outs[o].spaces[w];
            let at = if ws.cols.is_empty() { 0 } else { ws.active + 1 };
            let (old_active, old_view) = (ws.active, ws.view);
            ws.cols.insert(at, Column::new(id, def));
            if focus || ws.cols.len() == 1 {
                ws.active = at;
                ws.back = if ws.cols.len() > 1 { Some(old_view) } else { None };
                if focus { ws.focus_float = false; }
                self.settle(o, w, Some(old_active));
            } else { self.settle(o, w, None); }
        }
        if focus { self.active_out = o; }
        self.tidy(o);
    }

    /// Retire une fenêtre. Le focus passe à sa voisine dans la colonne, sinon à la colonne d'à côté.
    pub fn remove(&mut self, id: Id) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        self.detach(o, w, id);
        self.tidy(o);
        true
    }

    fn detach(&mut self, o: usize, w: usize, id: Id) -> Option<(Tile, f64)> {
        let ws = &mut self.outs[o].spaces[w];
        if let Some(p) = ws.floating.iter().position(|f| *f == id) {
            ws.floating.remove(p);
            if ws.floating.is_empty() { ws.focus_float = false; }
            return None;
        }
        let (c, t) = ws.find(id)?;
        if ws.cols[c].tiles.len() > 1 {
            let width = ws.cols[c].width;
            let col = &mut ws.cols[c];
            let tile = col.tiles.remove(t);
            if col.active > t || col.active >= col.tiles.len() { col.active = col.active.saturating_sub(1); }
            if col.tiles.len() == 1 { col.tabbed = false; }
            self.settle(o, w, None);
            return Some((tile, width));
        }
        let shift = { let ws = &self.outs[o].spaces[w]; self.col_w(o, &ws.cols[c]) + self.gap(o) };
        let ws = &mut self.outs[o].spaces[w];
        let col = ws.cols.remove(c);
        let back = ws.back.take();
        if c < ws.active { ws.active -= 1; ws.view -= shift; }                   // les colonnes affichées ne bougent pas
        else if c == ws.active && back.is_some() && c > 0 { ws.active = c - 1; if let Some(v) = back { ws.view = v; } } // fenêtre ouverte puis refermée : retour en arrière
        else if ws.active >= ws.cols.len() { ws.active = ws.cols.len().saturating_sub(1); }
        self.settle(o, w, None);
        let width = col.width;
        col.tiles.into_iter().next().map(|t| (t, width))
    }

    /// Le système a donné le focus à cette fenêtre : on la suit (espace, colonne, défilement). Vrai si quelque chose a changé.
    pub fn activate(&mut self, id: Id) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        let mut changed = self.active_out != o;
        self.active_out = o;
        let key = self.outs[o].spaces[w].key;
        if self.outs[o].active != w { self.go_ws(o, w); changed = true; }
        let w = self.outs[o].spaces.iter().position(|x| x.key == key).unwrap_or(0);
        let ws = &mut self.outs[o].spaces[w];
        if let Some(p) = ws.floating.iter().position(|f| *f == id) {
            if !ws.focus_float || p + 1 != ws.floating.len() { changed = true; }
            let f = ws.floating.remove(p);
            ws.floating.push(f);
            ws.focus_float = true;
            return changed;
        }
        let Some((c, t)) = ws.find(id) else { return changed };
        let from = ws.active;
        if ws.focus_float || ws.active != c || ws.cols[c].active != t { changed = true; ws.back = None; }
        ws.focus_float = false;
        ws.active = c;
        ws.cols[c].active = t;
        if changed { self.settle(o, w, Some(from)); }
        changed
    }

    // ───────────── Actions ─────────────

    fn set_col(&mut self, i: usize) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        if ws.cols.is_empty() { return false; }
        let i = i.min(ws.cols.len() - 1);
        let from = ws.active;
        if from == i && !ws.focus_float { return false; }
        ws.focus_float = false;
        ws.back = None;
        ws.active = i;
        self.settle(o, w, Some(from));
        true
    }

    pub fn focus(&mut self, d: Dir) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &self.outs[o].spaces[w];
        match d {
            Dir::Left => { if ws.active == 0 { false } else { let i = ws.active - 1; self.set_col(i) } }
            Dir::Right => { let i = ws.active + 1; if i >= ws.cols.len() { false } else { self.set_col(i) } }
            Dir::Up | Dir::Down => {
                let step: i32 = if d == Dir::Up { -1 } else { 1 };
                if !ws.focus_float {
                    if let Some(c) = ws.cols.get(ws.active) {
                        let n = c.active as i32 + step;
                        if n >= 0 && (n as usize) < c.tiles.len() {
                            let a = ws.active;
                            self.outs[o].spaces[w].cols[a].active = n as usize;
                            return true;
                        }
                    }
                }
                self.cfg.vertical_ws && self.step_ws(step)
            }
        }
    }
    pub fn focus_edge(&mut self, last: bool) -> bool { self.set_col(if last { usize::MAX } else { 0 }) }

    /// Déplace la colonne active d'un cran, ou (haut / bas) la fenêtre dans sa colonne
    pub fn shift(&mut self, d: Dir) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        if ws.cols.is_empty() || ws.focus_float { return false; }
        let i = ws.active;
        match d {
            Dir::Left | Dir::Right => {
                let j = if d == Dir::Left { if i == 0 { return false; } i - 1 } else { if i + 1 >= ws.cols.len() { return false; } i + 1 };
                ws.cols.swap(i, j);
                ws.active = j;
                self.settle(o, w, Some(i));
                true
            }
            Dir::Up | Dir::Down => {
                let col = &mut ws.cols[i];
                let t = col.active;
                let j = if d == Dir::Up { t.checked_sub(1) } else { Some(t + 1).filter(|x| *x < col.tiles.len()) };
                match j {
                    Some(j) => { col.tiles.swap(t, j); col.active = j; true }
                    None => self.cfg.vertical_ws && self.send_ws(if d == Dir::Up { -1 } else { 1 }),
                }
            }
        }
    }
    pub fn shift_edge(&mut self, last: bool) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        if ws.cols.is_empty() || ws.focus_float { return false; }
        let i = ws.active;
        let j = if last { ws.cols.len() - 1 } else { 0 };
        if i == j { return false; }
        let c = ws.cols.remove(i);
        ws.cols.insert(j, c);
        ws.active = j;
        self.settle(o, w, Some(i));
        true
    }

    /// Fait entrer la fenêtre dans la colonne voisine si elle est seule, sinon l'en fait sortir de ce côté
    pub fn consume_or_expel(&mut self, d: Dir) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        if ws.cols.is_empty() || ws.focus_float { return false; }
        let i = ws.active;
        if ws.cols[i].tiles.len() > 1 {
            let width = ws.cols[i].width;
            let t = ws.cols[i].active;
            let tile = ws.cols[i].tiles.remove(t);
            let col = &mut ws.cols[i];
            col.active = col.active.min(col.tiles.len() - 1);
            if col.tiles.len() == 1 { col.tabbed = false; }
            let at = if d == Dir::Left { i } else { i + 1 };
            ws.cols.insert(at, Column { tiles: vec![Tile { weight: 1.0, ..tile }], active: 0, width, full: false, tabbed: false });
            ws.active = at;
            self.settle(o, w, Some(i));
            return true;
        }
        let j = if d == Dir::Left { if i == 0 { return false; } i - 1 } else { if i + 1 >= ws.cols.len() { return false; } i + 1 };
        self.merge(o, w, i, j)
    }

    /// La colonne `i` (une seule fenêtre) rejoint la colonne `j`
    fn merge(&mut self, o: usize, w: usize, i: usize, j: usize) -> bool {
        let shift = { let ws = &self.outs[o].spaces[w]; self.col_w(o, &ws.cols[i]) + self.gap(o) };
        let ws = &mut self.outs[o].spaces[w];
        let mut from = ws.cols.remove(i);
        let j2 = if j > i { j - 1 } else { j };
        if j > i { ws.view -= shift; }
        let Some(tile) = from.tiles.pop() else { return false };
        let dst = &mut ws.cols[j2];
        dst.tiles.push(Tile { weight: 1.0, ..tile });
        dst.active = dst.tiles.len() - 1;
        ws.active = j2;
        ws.back = None;
        self.settle(o, w, None);
        true
    }

    /// Absorbe la première fenêtre de la colonne de droite en bas de la colonne active
    pub fn consume(&mut self) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        let i = ws.active;
        if ws.focus_float || i + 1 >= ws.cols.len() { return false; }
        let tile = ws.cols[i + 1].tiles.remove(0);
        if ws.cols[i + 1].tiles.is_empty() { ws.cols.remove(i + 1); }
        else { let c = &mut ws.cols[i + 1]; c.active = c.active.saturating_sub(1); if c.tiles.len() == 1 { c.tabbed = false; } }
        ws.cols[i].tiles.push(Tile { weight: 1.0, ..tile });
        self.settle(o, w, None);
        true
    }

    /// Fait sortir la dernière fenêtre de la colonne active dans une nouvelle colonne, à droite
    pub fn expel(&mut self) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        let i = ws.active;
        if ws.focus_float || ws.cols.get(i).map(|c| c.tiles.len() < 2).unwrap_or(true) { return false; }
        let width = ws.cols[i].width;
        let Some(tile) = ws.cols[i].tiles.pop() else { return false };
        let c = &mut ws.cols[i];
        c.active = c.active.min(c.tiles.len() - 1);
        if c.tiles.len() == 1 { c.tabbed = false; }
        ws.cols.insert(i + 1, Column { tiles: vec![Tile { weight: 1.0, ..tile }], active: 0, width, full: false, tabbed: false });
        self.settle(o, w, None);
        true
    }

    fn with_col(&mut self, f: impl FnOnce(&mut Column, &Config)) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let cfg = self.cfg.clone();
        let ws = &mut self.outs[o].spaces[w];
        if ws.focus_float { return false; }
        let i = ws.active;
        let Some(c) = ws.cols.get_mut(i) else { return false };
        f(c, &cfg);
        self.settle(o, w, None);
        true
    }

    /// Largeur prédéfinie suivante (ou précédente)
    pub fn cycle_width(&mut self, back: bool) -> bool {
        self.with_col(|c, cfg| {
            let mut p: Vec<f64> = cfg.presets.iter().copied().filter(|v| *v >= MIN_WIDTH && *v <= MAX_WIDTH).collect();
            p.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            if p.is_empty() { return; }
            let cur = if c.full { 1.0 } else { c.width };
            let next = if back { p.iter().rev().find(|v| **v < cur - 0.005).or(p.last()) } else { p.iter().find(|v| **v > cur + 0.005).or(p.first()) };
            if let Some(v) = next { c.width = *v; c.full = false; }
        })
    }
    pub fn resize_width(&mut self, steps: f64) -> bool {
        self.with_col(|c, _| {
            let cur = if c.full { 1.0 } else { c.width };
            c.full = false;
            c.width = (((cur + steps * STEP) * 1000.0).round() / 1000.0).clamp(MIN_WIDTH, MAX_WIDTH);
        })
    }
    pub fn toggle_full(&mut self) -> bool { self.with_col(|c, _| c.full = !c.full) }
    pub fn toggle_full_of(&mut self, id: Id) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        let ws = &mut self.outs[o].spaces[w];
        let Some((c, _)) = ws.find(id) else { return false };
        ws.cols[c].full = !ws.cols[c].full;
        self.settle(o, w, None);
        true
    }
    pub fn toggle_tabbed(&mut self) -> bool { self.with_col(|c, _| if c.tiles.len() > 1 { c.tabbed = !c.tabbed }) }

    pub fn resize_height(&mut self, steps: f64) -> bool {
        self.with_col(|c, _| {
            if c.tiles.len() < 2 { return; }
            let total: f64 = c.tiles.iter().map(|t| t.weight).sum();
            let share = c.tiles[c.active].weight / total;
            let want = (share + steps * STEP).clamp(0.1, 0.9);
            // On garde les proportions des autres fenêtres
            let others = total - c.tiles[c.active].weight;
            c.tiles[c.active].weight = want / (1.0 - want) * others;
        })
    }
    pub fn reset_heights(&mut self) -> bool { self.with_col(|c, _| for t in &mut c.tiles { t.weight = 1.0; }) }

    pub fn center_column(&mut self) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &self.outs[o].spaces[w];
        if ws.cols.is_empty() { return false; }
        let (_, vw) = self.view_box(o);
        let (x, cw) = (self.col_x(o, ws, ws.active), self.col_w(o, &ws.cols[ws.active]));
        self.outs[o].spaces[w].view = (x - ((vw - cw) / 2.0).max(0.0)).round();
        true
    }

    /// Élargit la colonne active pour occuper la place libre à l'écran, sans pousser les colonnes entièrement visibles
    pub fn expand_width(&mut self) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &self.outs[o].spaces[w];
        if ws.cols.is_empty() || ws.focus_float { return false; }
        let (g, (_, vw)) = (self.gap(o), self.view_box(o));
        let (mut used, mut first) = (g, None);
        for i in 0..ws.cols.len() {
            let (x, cw) = (self.col_x(o, ws, i), self.col_w(o, &ws.cols[i]));
            if x >= ws.view - 1.0 && x + cw <= ws.view + vw + 1.0 { used += cw + g; if first.is_none() { first = Some(i); } }
        }
        let free = vw - used;
        let (Some(first), true) = (first, free > 1.0) else { return false };
        let a = ws.active;
        let target = self.col_w(o, &ws.cols[a]) + free;
        let view = self.col_x(o, ws, first) - g;
        let ws = &mut self.outs[o].spaces[w];
        ws.cols[a].full = false;
        ws.cols[a].width = ((target + g) / (vw - g)).clamp(MIN_WIDTH, MAX_WIDTH);
        ws.view = view;
        self.settle(o, w, None);
        true
    }

    pub fn step_ws(&mut self, d: i32) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let n = w as i32 + d;
        if n < 0 || n as usize >= self.outs[o].spaces.len() { return false; }
        self.go_ws(o, n as usize)
    }
    /// Va à l'espace n° `n` (à partir de 0) ; au-delà du dernier : le dernier (vide)
    pub fn goto_ws(&mut self, n: usize) -> bool {
        let Some((o, _)) = self.cur() else { return false };
        self.go_ws(o, n)
    }
    /// Va à l'espace n° `n` d'un écran donné (clic sur l'indicateur de la barre)
    pub fn goto_ws_on(&mut self, out: usize, n: usize) -> bool {
        if out >= self.outs.len() { return false; }
        let moved = self.active_out != out;
        self.active_out = out;
        self.go_ws(out, n) || moved
    }
    pub fn previous_ws(&mut self) -> bool {
        let Some((o, _)) = self.cur() else { return false };
        let k = self.outs[o].prev;
        match self.outs[o].spaces.iter().position(|w| w.key == k) { Some(i) => self.go_ws(o, i), None => false }
    }
    /// Échange l'espace affiché avec son voisin
    pub fn shift_ws(&mut self, d: i32) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let j = w as i32 + d;
        // L'espace vide de la fin ne se déplace pas
        let last = self.outs[o].spaces.len() as i32 - 1;
        if self.outs[o].spaces[w].is_empty() || j < 0 || j >= last { return false; }
        self.outs[o].spaces.swap(w, j as usize);
        self.outs[o].active = j as usize;
        true
    }

    /// Envoie la colonne active (ou la fenêtre flottante active) vers un espace voisin et la suit
    pub fn send_ws(&mut self, d: i32) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let j = w as i32 + d;
        if j < 0 || j as usize >= self.outs[o].spaces.len() { return false; }
        self.send_to(o, j as usize)
    }
    pub fn send_ws_to(&mut self, n: usize) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let n = n.min(self.outs[o].spaces.len() - 1);
        if n == w { return false; }
        self.send_to(o, n)
    }

    /// Colonne active (ou flottante active) → espace `n` de l'écran `dst`
    fn send_to(&mut self, dst: usize, n: usize) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let key = self.outs[dst].spaces[n].key;
        let ws = &mut self.outs[o].spaces[w];
        if ws.focus_float {
            let Some(f) = ws.floating.pop() else { return false };
            if ws.floating.is_empty() { ws.focus_float = false; }
            let t = &mut self.outs[dst].spaces[n];
            t.floating.push(f);
            t.focus_float = true;
        } else {
            if ws.cols.is_empty() { return false; }
            let i = ws.active;
            let col = ws.cols.remove(i);
            ws.back = None;
            ws.active = i.min(ws.cols.len().saturating_sub(1));
            self.settle(o, w, None);
            let t = &mut self.outs[dst].spaces[n];
            let at = if t.cols.is_empty() { 0 } else { t.active + 1 };
            t.cols.insert(at, col);
            t.active = at;
            t.focus_float = false;
            t.back = None;
            self.settle(dst, n, None);
        }
        self.active_out = dst;
        self.outs[dst].prev = self.outs[dst].spaces[self.outs[dst].active].key;
        self.outs[dst].active = self.outs[dst].spaces.iter().position(|x| x.key == key).unwrap_or(0);
        self.tidy(dst);
        if dst != o { self.tidy(o); }
        true
    }

    /// Déplace UNE fenêtre précise vers l'espace `n` de l'écran `out` sans changer d'espace (glisser-déposer de la vue d'ensemble).
    /// `at` : rang de la colonne où l'insérer (à la fin si absent).
    pub fn send_window(&mut self, id: Id, out: usize, n: usize, at: Option<usize>) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        if out >= self.outs.len() { return false; }
        let n = n.min(self.outs[out].spaces.len() - 1);
        let key = self.outs[out].spaces[n].key;
        let was_float = self.outs[o].spaces[w].floating.contains(&id);
        let (c0, alone) = self.outs[o].spaces[w].find(id).map(|(c, _)| (c, self.outs[o].spaces[w].cols[c].tiles.len() == 1)).unwrap_or((0, false));
        let same = o == out && w == n;
        if same && was_float { return false; }
        let taken = self.detach(o, w, id);
        let dst = &mut self.outs[out].spaces[n];
        if was_float { dst.floating.push(id); }
        else if let Some((tile, width)) = taken {
            let mut i = at.unwrap_or(dst.cols.len());
            if same && alone && i > c0 { i -= 1; }
            let i = i.min(dst.cols.len());
            dst.cols.insert(i, Column { tiles: vec![Tile { weight: 1.0, ..tile }], active: 0, width, full: false, tabbed: false });
            if dst.cols.len() > 1 && i <= dst.active && !same { dst.active += 1; }
            if same { dst.active = i; }
            self.settle(out, n, None);
        }
        self.tidy(o);
        if out != o { self.tidy(out); }
        let _ = key;
        true
    }

    /// Écran voisin dans une direction
    fn neighbour(&self, d: Dir) -> Option<usize> {
        let me = self.outs.get(self.active_out)?.full;
        let (cx, cy) = (me.x + me.w / 2, me.y + me.h / 2);
        self.outs.iter().enumerate().filter(|(i, _)| *i != self.active_out).filter_map(|(i, o)| {
            let (x, y) = (o.full.x + o.full.w / 2 - cx, o.full.y + o.full.h / 2 - cy);
            let ok = match d { Dir::Left => x < 0 && x.abs() >= y.abs(), Dir::Right => x > 0 && x.abs() >= y.abs(), Dir::Up => y < 0 && y.abs() > x.abs(), Dir::Down => y > 0 && y.abs() > x.abs() };
            if ok { Some((x.abs() + y.abs(), i)) } else { None }
        }).min().map(|(_, i)| i)
    }
    pub fn focus_out(&mut self, d: Dir) -> bool { match self.neighbour(d) { Some(i) => { self.active_out = i; true } None => false } }
    pub fn send_out(&mut self, d: Dir) -> bool { match self.neighbour(d) { Some(i) => { let n = self.outs[i].active; self.send_to(i, n) } None => false } }

    /// Bascule la fenêtre active entre pavée et flottante. Renvoie (fenêtre, est maintenant flottante).
    pub fn toggle_float(&mut self) -> Option<(Id, bool)> {
        let id = self.focused()?;
        let (o, w) = self.locate(id)?;
        let was = self.outs[o].spaces[w].floating.contains(&id);
        self.set_float(id, !was);
        Some((id, !was))
    }
    pub fn set_float(&mut self, id: Id, floating: bool) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        if self.outs[o].spaces[w].floating.contains(&id) == floating { return false; }
        let taken = self.detach(o, w, id);
        let def = self.cfg.width;
        let ws = &mut self.outs[o].spaces[w];
        if floating { ws.floating.push(id); ws.focus_float = true; }
        else {
            let at = if ws.cols.is_empty() { 0 } else { ws.active + 1 };
            ws.cols.insert(at, Column::new(id, taken.map(|t| t.1).unwrap_or(def)));
            ws.active = at;
            ws.focus_float = false;
            self.settle(o, w, None);
        }
        true
    }
    /// Passe le focus entre les fenêtres flottantes et les fenêtres pavées
    pub fn switch_layer(&mut self) -> bool {
        let Some((o, w)) = self.cur() else { return false };
        let ws = &mut self.outs[o].spaces[w];
        if ws.focus_float { if ws.cols.is_empty() { return false; } ws.focus_float = false; }
        else { if ws.floating.is_empty() { return false; } ws.focus_float = true; }
        true
    }

    // ───────────── Retour du système ─────────────

    /// Taille que la fenêtre refuse de réduire (constatée après placement)
    pub fn set_min(&mut self, id: Id, min: (i32, i32)) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        let ws = &mut self.outs[o].spaces[w];
        let Some((c, t)) = ws.find(id) else { return false };
        if ws.cols[c].tiles[t].min == min { return false; }
        ws.cols[c].tiles[t].min = min;
        self.settle(o, w, None);
        true
    }

    /// L'utilisateur a redimensionné la fenêtre à la souris : sa colonne prend cette largeur, et elle cette hauteur
    pub fn resized(&mut self, id: Id, width: i32, height: i32) -> bool {
        let Some((o, w)) = self.locate(id) else { return false };
        let (g, (_, vw)) = (self.gap(o), self.view_box(o));
        let Some((c, t)) = self.outs[o].spaces[w].find(id) else { return false };
        let old = self.heights(o, &self.outs[o].spaces[w].cols[c]);
        let old_w = self.col_w(o, &self.outs[o].spaces[w].cols[c]);
        let col = &mut self.outs[o].spaces[w].cols[c];
        if (width as f64 - old_w).abs() > 1.0 {
            col.width = ((width as f64 + g) / (vw - g)).clamp(MIN_WIDTH, MAX_WIDTH);
            col.full = false;
        }
        for x in &mut col.tiles { x.min = (0, 0); }
        if col.tiles.len() > 1 && !col.tabbed && (old[t] - height).abs() > 1 {
            let avail: i32 = old.iter().sum();
            let want = (height as f64 / avail as f64).clamp(0.1, 0.9);
            let others: f64 = col.tiles.iter().enumerate().filter(|(i, _)| *i != t).map(|(_, x)| x.weight).sum();
            col.tiles[t].weight = want / (1.0 - want) * others;
        }
        self.settle(o, w, None);
        true
    }

    /// La fenêtre a été lâchée à (x, y) après un déplacement à la souris : sa colonne prend la place de celle qui se trouve là
    pub fn dropped(&mut self, id: Id, x: i32, y: i32) -> bool {
        let Some(out) = self.out_at(x, y) else { return false };
        let Some((o, w)) = self.locate(id) else { return false };
        let n = self.outs[out].active;
        if self.outs[o].spaces[w].floating.contains(&id) {
            if o == out { return false; }
            return self.send_window(id, out, n, None);
        }
        let ws = &self.outs[out].spaces[n];
        let bx = self.view_box(out).0;
        let pos = x as f64 - bx + if ws.view.is_nan() { 0.0 } else { ws.view };
        // Rang visé : nombre de colonnes dont le milieu est à gauche du curseur
        let mut at = 0;
        for i in 0..ws.cols.len() { if pos > self.col_x(out, ws, i) + self.col_w(out, &ws.cols[i]) / 2.0 { at = i + 1; } }
        if o == out && w == n {
            if let Some((c, _)) = ws.find(id) { if ws.cols[c].tiles.len() == 1 && (at == c || at == c + 1) { return false; } }
        }
        let ok = self.send_window(id, out, n, Some(at));
        self.activate(id);
        ok
    }

    // ───────────── Résultat ─────────────

    /// Rectangle de chaque fenêtre pavée (coordonnées écran, comme si son espace était affiché)
    fn ws_rects(&self, o: usize, ws: &Workspace) -> Vec<(Id, Rect)> {
        let out = &self.outs[o];
        let g = self.gap(o);
        let bx = self.view_box(o).0;
        let view = if ws.view.is_nan() { -g } else { ws.view };
        let mut v = Vec::new();
        let mut x = 0.0;
        for c in &ws.cols {
            let cw = self.col_w(o, c);
            let hs = self.heights(o, c);
            let mut y = out.area.y + g as i32;
            for (i, t) in c.tiles.iter().enumerate() {
                v.push((t.id, Rect::new((bx + x - view).round() as i32, y, cw as i32, hs[i])));
                if !c.tabbed { y += hs[i] + g as i32; }
            }
            x += cw + g;
        }
        v
    }

    /// Position de toutes les fenêtres pavées, tous espaces confondus
    pub fn places(&self) -> Vec<Place> {
        let mut v = Vec::new();
        for (o, out) in self.outs.iter().enumerate() {
            for (w, ws) in out.spaces.iter().enumerate() {
                let d = w as i32 - out.active as i32;
                for (id, rect) in self.ws_rects(o, ws) {
                    // Une colonne qui déborderait sur l'écran voisin est cachée ; sinon il suffit qu'elle touche l'écran
                    let spill = (out.wall_left && rect.x < out.full.x) || (out.wall_right && rect.right() > out.full.right());
                    let shown = d == 0 && !spill && rect.x < out.full.right() && rect.right() > out.full.x;
                    v.push(Place { id, rect, ws_delta: d, shown, out: o });
                }
            }
        }
        v
    }

    /// Fenêtres de l'espace `ws` avec leur rectangle relatif à l'écran (pour la vue d'ensemble)
    pub fn preview(&self, o: usize, w: usize) -> Vec<(Id, Rect)> {
        let f = self.outs[o].full;
        self.ws_rects(o, &self.outs[o].spaces[w]).into_iter().map(|(id, r)| (id, Rect::new(r.x - f.x, r.y - f.y, r.w, r.h))).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const W: i32 = 1920;
    fn info(name: &str, x: i32) -> OutputInfo {
        OutputInfo { name: name.into(), full: Rect::new(x, 0, W, 1080), area: Rect::new(x, 32, W, 1048), scale: 1.0 }
    }
    fn one() -> Layout {
        let mut l = Layout::new(Config { gap: 10.0, ..Config::default() });
        l.set_outputs(&[info("A", 0)]);
        l
    }
    fn with(n: isize) -> Layout { let mut l = one(); for i in 1..=n { l.insert(i, None, true, false, None); } l }
    fn rect(l: &Layout, id: Id) -> Rect { l.places().into_iter().find(|p| p.id == id).unwrap().rect }
    fn shown(l: &Layout) -> Vec<Id> { l.places().into_iter().filter(|p| p.shown).map(|p| p.id).collect() }
    fn full_in(l: &Layout, id: Id) -> bool { let r = rect(l, id); r.x >= 0 && r.right() <= W }
    fn spaces(l: &Layout) -> Vec<Vec<Id>> { l.outs[0].spaces.iter().map(|w| w.cols.iter().flat_map(|c| c.tiles.iter().map(|t| t.id)).collect()).collect() }

    #[test]
    fn two_halves_fill_the_screen_with_equal_gaps() {
        let l = with(2);
        assert_eq!(rect(&l, 1), Rect::new(10, 42, 945, 1028));
        assert_eq!(rect(&l, 2), Rect::new(965, 42, 945, 1028)); // 10 + 945 + 10, et 10 px de marge à droite
    }

    #[test]
    fn opening_a_window_never_resizes_the_others() {
        let mut l = with(2);
        let before = rect(&l, 1).w;
        l.insert(3, None, true, false, None);
        assert_eq!((rect(&l, 1).w, rect(&l, 2).w), (before, before));
        // la vue a défilé d'une colonne : 2 et 3 sont visibles, 1 est sortie à gauche
        assert!(full_in(&l, 2) && full_in(&l, 3));
        assert_eq!(shown(&l), vec![2, 3]);
    }

    #[test]
    fn view_scrolls_only_as_much_as_needed() {
        let mut l = with(4);
        assert!(full_in(&l, 3) && full_in(&l, 4));
        let x3 = rect(&l, 3).x;
        l.focus(Dir::Left);                 // 3 est déjà visible : rien ne bouge
        assert_eq!(rect(&l, 3).x, x3);
        l.focus(Dir::Left);                 // 2 était cachée à gauche : elle vient se caler à gauche
        assert_eq!(rect(&l, 2).x, 10);
        assert_eq!(l.focused(), Some(2));
    }

    #[test]
    fn new_column_goes_right_of_the_active_one() {
        let mut l = with(3);
        l.activate(1);
        l.insert(9, None, true, false, None);
        assert_eq!(spaces(&l)[0], vec![1, 9, 2, 3]);
    }

    #[test]
    fn closing_a_just_opened_window_restores_the_previous_view() {
        let mut l = with(4);
        l.activate(2);
        let v = l.ws().unwrap().view;
        l.insert(9, None, true, false, Some(1.0));
        assert_ne!(l.ws().unwrap().view, v);
        l.remove(9);
        assert_eq!(l.focused(), Some(2));
        assert_eq!(l.ws().unwrap().view, v);
    }

    #[test]
    fn closing_an_older_window_focuses_the_next_column() {
        let mut l = with(3);
        l.activate(2);
        l.remove(2);
        assert_eq!(l.focused(), Some(3));
        l.remove(3);
        assert_eq!(l.focused(), Some(1));
        l.remove(1);
        assert_eq!(l.focused(), None);
    }

    #[test]
    fn removing_a_column_on_the_left_does_not_move_what_is_visible() {
        let mut l = with(4);
        let x = rect(&l, 4).x;
        l.remove(1);
        assert_eq!(rect(&l, 4).x, x);
        assert_eq!(l.focused(), Some(4));
    }

    #[test]
    fn a_background_window_does_not_steal_focus() {
        let mut l = with(2);
        l.insert(7, None, false, false, None);
        assert_eq!(l.focused(), Some(2));
    }

    #[test]
    fn move_column_keeps_focus_on_it() {
        let mut l = with(3);
        assert!(l.shift(Dir::Left));
        assert_eq!(spaces(&l)[0], vec![1, 3, 2]);
        assert_eq!(l.focused(), Some(3));
        assert!(l.shift_edge(false));
        assert_eq!(spaces(&l)[0], vec![3, 1, 2]);
        assert!(!l.shift(Dir::Left)); // déjà au bout
    }

    #[test]
    fn workspaces_are_dynamic() {
        let mut l = one();
        assert_eq!(spaces(&l).len(), 1);
        l.insert(1, None, true, false, None);
        assert_eq!(spaces(&l), vec![vec![1], vec![]]);       // toujours un espace vide à la fin
        l.step_ws(1);
        assert_eq!(spaces(&l), vec![vec![1], vec![]]);
        assert_eq!(l.focused(), None);
        l.insert(2, None, true, false, None);
        assert_eq!(spaces(&l), vec![vec![1], vec![2], vec![]]);
        l.step_ws(-1);
        l.remove(1);                                         // l'espace affiché reste, même vide
        assert_eq!(spaces(&l), vec![vec![], vec![2], vec![]]);
        l.step_ws(1);                                        // en le quittant, il disparaît
        assert_eq!(spaces(&l), vec![vec![2], vec![]]);
        assert_eq!(l.focused(), Some(2));
    }

    #[test]
    fn windows_of_other_workspaces_are_hidden() {
        let mut l = with(1);
        l.step_ws(1);
        l.insert(2, None, true, false, None);
        assert_eq!(shown(&l), vec![2]);
        let p1 = l.places().into_iter().find(|p| p.id == 1).unwrap();
        assert_eq!(p1.ws_delta, -1);
    }

    #[test]
    fn send_column_to_next_workspace_follows_it() {
        let mut l = with(2);
        assert!(l.send_ws(1));
        assert_eq!(spaces(&l), vec![vec![1], vec![2], vec![]]);
        assert_eq!(l.outs[0].active, 1);
        assert_eq!(l.focused(), Some(2));
        assert!(l.previous_ws());
        assert_eq!(l.focused(), Some(1));
    }

    #[test]
    fn goto_workspace_past_the_end_lands_on_the_empty_one() {
        let mut l = with(1);
        assert!(l.goto_ws(8));
        assert_eq!(l.outs[0].active, 1);
        assert!(l.ws().unwrap().is_empty());
        assert!(!l.goto_ws(8)); // déjà dessus
    }

    #[test]
    fn reorder_workspaces_but_never_the_trailing_empty_one() {
        let mut l = with(1);
        l.step_ws(1);
        l.insert(2, None, true, false, None);
        assert!(!l.shift_ws(1));
        assert!(l.shift_ws(-1));
        assert_eq!(spaces(&l), vec![vec![2], vec![1], vec![]]);
        assert_eq!(l.focused(), Some(2));
    }

    #[test]
    fn consume_and_expel() {
        let mut l = with(3);
        l.activate(2);
        assert!(l.consume_or_expel(Dir::Left));                  // 2 rejoint la colonne de 1
        assert_eq!(l.ws().unwrap().cols.len(), 2);
        assert_eq!(l.focused(), Some(2));
        let (a, b) = (rect(&l, 1), rect(&l, 2));
        assert_eq!((a.x, a.w), (b.x, b.w));
        assert_eq!(b.y, a.bottom() + 10);
        assert_eq!(b.bottom(), 1070);
        assert!(l.consume_or_expel(Dir::Right));                 // et en ressort à droite
        assert_eq!(spaces(&l)[0], vec![1, 2, 3]);
        assert_eq!(l.ws().unwrap().cols.len(), 3);
        l.activate(1);
        assert!(l.consume());                                    // 1 absorbe 2, le focus reste sur 1
        assert_eq!(l.focused(), Some(1));
        assert_eq!(l.ws().unwrap().cols[0].tiles.len(), 2);
        assert!(l.expel());
        assert_eq!(l.ws().unwrap().cols.len(), 3);
        assert_eq!(l.focused(), Some(1));
        assert!(!l.expel());
    }

    #[test]
    fn up_and_down_walk_the_column_then_the_workspaces() {
        let mut l = with(2);
        l.consume_or_expel(Dir::Left);
        assert_eq!(l.focused(), Some(2));
        assert!(l.focus(Dir::Up));
        assert_eq!(l.focused(), Some(1));
        assert!(!l.focus(Dir::Up));                               // premier espace, première fenêtre
        l.focus(Dir::Down);
        assert!(l.focus(Dir::Down));                              // bas de la colonne : espace suivant
        assert_eq!(l.outs[0].active, 1);
        l.cfg.vertical_ws = false;
        l.goto_ws(0);
        assert!(!l.focus(Dir::Down));
    }

    #[test]
    fn preset_widths_cycle() {
        let mut l = with(1);
        let p = |l: &Layout| (l.ws().unwrap().cols[0].width * 100.0).round() as i32;
        assert_eq!(p(&l), 50);
        l.cycle_width(false); assert_eq!(p(&l), 67);
        l.cycle_width(false); assert_eq!(p(&l), 33);
        l.cycle_width(true);  assert_eq!(p(&l), 67);
        l.toggle_full();
        assert_eq!(rect(&l, 1).w, W - 20);
        l.toggle_full();
        assert_eq!(p(&l), 67);                                    // la largeur d'avant est retrouvée
        l.resize_width(-1.0); assert_eq!(p(&l), 57);
        for _ in 0..20 { l.resize_width(1.0); }
        assert_eq!(p(&l), 100);
    }

    #[test]
    fn three_thirds_fit_together() {
        let mut l = one();
        for i in 1..=3 { l.insert(i, None, true, false, Some(1.0 / 3.0)); }
        assert_eq!(shown(&l), vec![1, 2, 3]);
        assert!((1..=3).all(|i| full_in(&l, i)));
        assert_eq!(rect(&l, 1).x, 10);
    }

    #[test]
    fn centering_modes() {
        let mut l = with(3);
        l.set_config(Config { center: Center::Always, ..l.cfg.clone() });
        let r = rect(&l, 3);
        assert!((r.x + r.w / 2 - W / 2).abs() <= 1);
        // débordement : deux moitiés tiennent ensemble (pas de centrage), deux tiers non (centrage)
        l.set_config(Config { center: Center::Overflow, ..l.cfg.clone() });
        l.activate(1); l.activate(2);
        assert!(full_in(&l, 1) && full_in(&l, 2));
        l.cycle_width(false);
        l.activate(1); l.activate(2);
        let r = rect(&l, 2);
        assert!((r.x + r.w / 2 - W / 2).abs() <= 1);
        // une colonne seule, centrée
        let mut l = with(1);
        l.set_config(Config { center_single: true, ..l.cfg.clone() });
        let r = rect(&l, 1);
        assert!((r.x + r.w / 2 - W / 2).abs() <= 1);
    }

    #[test]
    fn center_column_on_demand() {
        let mut l = with(3);
        l.center_column();
        let r = rect(&l, 3);
        assert!((r.x + r.w / 2 - W / 2).abs() <= 1);
    }

    #[test]
    fn peek_leaves_a_strip_of_the_neighbours() {
        let mut l = with(4);
        l.set_config(Config { peek: 40.0, ..l.cfg.clone() });
        l.activate(2); l.activate(3);
        let (r2, r3) = (rect(&l, 2), rect(&l, 3));
        assert!(r2.x >= 40 && r3.right() <= W - 40);
        assert!(rect(&l, 1).right() > 0 && rect(&l, 4).x < W);   // les voisines dépassent
        assert_eq!(shown(&l), vec![1, 2, 3, 4]);
    }

    #[test]
    fn a_neighbouring_screen_hides_what_would_spill_on_it() {
        let mut l = Layout::new(Config { gap: 10.0, peek: 40.0, ..Config::default() });
        l.set_outputs(&[info("A", 0), info("B", W)]);
        for i in 1..=4 { l.insert(i, Some(0), true, false, None); }
        l.activate(2); l.activate(3);
        assert!(!shown(&l).contains(&4));                         // dépasserait sur l'écran B
        assert!(shown(&l).contains(&1));                          // rien à gauche de A : la colonne peut dépasser
        assert!(l.outs[0].wall_right && !l.outs[0].wall_left && l.outs[1].wall_left);
    }

    #[test]
    fn two_screens_have_their_own_workspaces() {
        let mut l = Layout::new(Config::default());
        l.set_outputs(&[info("A", 0), info("B", W)]);
        l.insert(1, Some(0), true, false, None);
        l.insert(2, Some(1), true, false, None);
        assert_eq!(l.active_out, 1);
        assert!(l.focus_out(Dir::Left));
        assert_eq!(l.focused(), Some(1));
        assert!(!l.focus_out(Dir::Left));
        assert!(l.send_out(Dir::Right));
        assert_eq!(l.focused(), Some(1));
        assert_eq!(l.locate(1).unwrap().0, 1);
        assert_eq!(l.outs[1].spaces[0].cols.len(), 2);
        assert!(l.outs[0].spaces.iter().all(|w| w.is_empty()));
    }

    #[test]
    fn unplugging_a_screen_keeps_its_windows() {
        let mut l = Layout::new(Config::default());
        l.set_outputs(&[info("A", 0), info("B", W)]);
        l.insert(1, Some(0), true, false, None);
        l.insert(2, Some(1), true, false, None);
        l.insert(3, Some(1), true, true, None);
        assert!(l.set_outputs(&[info("A", 0)]));
        let mut ids = l.ids(); ids.sort();
        assert_eq!(ids, vec![1, 2, 3]);
        assert_eq!(l.outs[0].spaces.len(), 3);                    // espace de A, espace venu de B, espace vide
        assert!(l.outs[0].spaces[2].is_empty());
        assert!(l.activate(2));
        assert!(rect(&l, 2).x >= 0 && rect(&l, 2).right() <= W);
        assert!(!l.set_outputs(&[info("A", 0)]));                 // rien de nouveau
    }

    #[test]
    fn floating_windows_live_in_a_workspace_but_not_in_columns() {
        let mut l = with(2);
        assert_eq!(l.toggle_float(), Some((2, true)));
        assert!(l.is_floating(2));
        assert_eq!(l.places().len(), 1);
        assert_eq!(l.focused(), Some(2));
        assert!(l.switch_layer());
        assert_eq!(l.focused(), Some(1));
        assert!(l.switch_layer());
        assert_eq!(l.toggle_float(), Some((2, false)));
        assert_eq!(spaces(&l)[0], vec![1, 2]);
        // une flottante suit la colonne vers un autre espace quand c'est elle qui est active
        l.toggle_float();
        l.send_ws(1);
        assert_eq!(l.locate(2), Some((0, 1)));
        assert_eq!(l.focused(), Some(2));
    }

    #[test]
    fn min_size_widens_the_column_and_is_shared_fairly_in_height() {
        let mut l = with(2);
        l.set_min(2, (1200, 0));
        assert_eq!(rect(&l, 2).w, 1200);
        assert!(full_in(&l, 2));
        let mut l = with(3);
        l.activate(2); l.consume_or_expel(Dir::Left);
        l.activate(3); l.consume_or_expel(Dir::Left);
        l.set_min(1, (0, 600));
        let (a, b, c) = (rect(&l, 1), rect(&l, 2), rect(&l, 3));
        assert_eq!(a.h, 600);
        assert!((b.h - c.h).abs() <= 1);
        assert_eq!(c.bottom(), 1070);
    }

    #[test]
    fn heights_resize_and_reset() {
        let mut l = with(2);
        l.consume_or_expel(Dir::Left);
        let h = rect(&l, 2).h;
        l.resize_height(1.0);
        assert!(rect(&l, 2).h > h + 80);
        assert_eq!(rect(&l, 2).bottom(), 1070);
        l.reset_heights();
        assert!((rect(&l, 1).h - rect(&l, 2).h).abs() <= 1);
    }

    #[test]
    fn tabbed_column_stacks_windows_on_the_same_place() {
        let mut l = with(2);
        l.consume_or_expel(Dir::Left);
        l.toggle_tabbed();
        assert_eq!(rect(&l, 1), rect(&l, 2));
        assert_eq!(rect(&l, 1).h, 1028);
        l.consume_or_expel(Dir::Right);
        assert!(!l.ws().unwrap().cols[0].tabbed);
    }

    #[test]
    fn mouse_resize_sets_the_column_width() {
        let mut l = with(2);
        l.resized(1, 1200, 1028);
        assert!((rect(&l, 1).w - 1200).abs() <= 1);
        // hauteur, dans une colonne de deux fenêtres
        let mut l = with(2);
        l.consume_or_expel(Dir::Left);
        l.resized(1, 945, 700);
        assert!((rect(&l, 1).h - 700).abs() <= 2);
        assert_eq!(rect(&l, 1).w, 945);
    }

    #[test]
    fn dropping_a_window_reorders_columns() {
        let mut l = with(2);
        assert!(!l.dropped(1, 200, 500));                         // lâchée sur elle-même : rien
        assert!(l.dropped(1, 1800, 500));                         // lâchée tout à droite
        assert_eq!(spaces(&l)[0], vec![2, 1]);
        assert_eq!(l.focused(), Some(1));
        assert!(l.dropped(1, 20, 500));
        assert_eq!(spaces(&l)[0], vec![1, 2]);
    }

    #[test]
    fn overview_drag_moves_one_window_without_switching_workspace() {
        let mut l = with(3);
        assert!(l.send_window(2, 0, 1, None));
        assert_eq!(spaces(&l), vec![vec![1, 3], vec![2], vec![]]);
        assert_eq!(l.outs[0].active, 0);
        assert_eq!(l.focused(), Some(3));
        assert!(l.send_window(3, 0, 1, Some(0)));
        assert_eq!(spaces(&l), vec![vec![1], vec![3, 2], vec![]]);
    }

    #[test]
    fn activate_jumps_to_the_workspace_of_the_window() {
        let mut l = with(1);
        l.step_ws(1);
        l.insert(2, None, true, false, None);
        l.step_ws(1);
        assert!(l.activate(1));
        assert_eq!((l.outs[0].active, l.focused()), (0, Some(1)));
        assert_eq!(spaces(&l), vec![vec![1], vec![2], vec![]]);
        assert!(!l.activate(1));
        assert!(!l.activate(99));
    }

    #[test]
    fn expand_fills_the_free_space() {
        let mut l = one();
        l.insert(1, None, true, false, Some(1.0 / 3.0));
        l.insert(2, None, true, false, Some(1.0 / 3.0));
        assert!(l.expand_width());
        assert!((rect(&l, 2).right() - (W - 10)).abs() <= 1);
        assert_eq!(rect(&l, 1).x, 10);
        assert!(!l.expand_width());
    }

    /// Des milliers d'actions au hasard : aucune fenêtre perdue ou doublée, aucun indice hors limites, la colonne active toujours visible
    #[test]
    fn random_actions_keep_the_layout_consistent() {
        let mut seed: u64 = 0x9E37_79B9;
        let mut rnd = move |n: u64| { seed ^= seed << 13; seed ^= seed >> 7; seed ^= seed << 17; seed % n };
        for round in 0..60 {
            let mut l = Layout::new(Config { gap: 8.0, center: [Center::Never, Center::Always, Center::Overflow][round % 3], ..Config::default() });
            l.set_outputs(&[info("A", 0), info("B", W)]);
            let mut alive: Vec<Id> = Vec::new();
            let mut next: Id = 1;
            for _ in 0..400 {
                let dir = [Dir::Left, Dir::Right, Dir::Up, Dir::Down][rnd(4) as usize];
                let any = alive.get(rnd(alive.len().max(1) as u64) as usize).copied().unwrap_or(0);
                match rnd(30) {
                    0..=4 => { l.insert(next, if rnd(2) == 0 { None } else { Some(rnd(2) as usize) }, rnd(4) != 0, rnd(6) == 0, None); alive.push(next); next += 1; }
                    5 | 6 => { if any != 0 { l.remove(any); alive.retain(|x| *x != any); } }
                    7 | 8 => { l.focus(dir); }
                    9 | 10 => { l.shift(dir); }
                    11 => { l.consume_or_expel(if rnd(2) == 0 { Dir::Left } else { Dir::Right }); }
                    12 => { l.consume(); }
                    13 => { l.expel(); }
                    14 => { l.cycle_width(rnd(2) == 0); }
                    15 => { l.toggle_full(); }
                    16 => { l.step_ws(rnd(3) as i32 - 1); }
                    17 => { l.send_ws(rnd(3) as i32 - 1); }
                    18 => { l.goto_ws(rnd(5) as usize); }
                    19 => { l.send_ws_to(rnd(5) as usize); }
                    20 => { l.focus_out(dir); }
                    21 => { l.send_out(dir); }
                    22 => { l.toggle_float(); }
                    23 => { l.activate(any); }
                    24 => { l.send_window(any, rnd(2) as usize, rnd(4) as usize, Some(rnd(4) as usize)); }
                    25 => { l.dropped(any, rnd(2 * W as u64) as i32, 500); }
                    26 => { l.toggle_tabbed(); l.resize_height(1.0); }
                    27 => { l.resized(any, 300 + rnd(1500) as i32, 200 + rnd(700) as i32); }
                    28 => { l.shift_ws(rnd(3) as i32 - 1); l.previous_ws(); }
                    _ => { l.expand_width(); l.switch_layer(); }
                }
                let (mut ids, mut want) = (l.ids(), alive.clone());
                ids.sort(); want.sort();
                assert_eq!(ids, want);
                for out in &l.outs {
                    assert!(out.active < out.spaces.len());
                    assert!(out.spaces.last().unwrap().is_empty());
                    for (i, w) in out.spaces.iter().enumerate() {
                        assert!(!w.is_empty() || i == out.active || i + 1 == out.spaces.len(), "espace vide au milieu");
                        assert!(w.cols.is_empty() || w.active < w.cols.len());
                        assert!(w.cols.iter().all(|c| !c.tiles.is_empty() && c.active < c.tiles.len()));
                        assert!(w.cols.is_empty() || w.view.is_finite());
                    }
                }
                for p in l.places() { assert!(p.rect.w > 0 && p.rect.h > 0); }
                // la colonne active de chaque espace affiché est entièrement à l'écran
                for (o, out) in l.outs.iter().enumerate() {
                    let ws = &out.spaces[out.active];
                    if let Some(c) = ws.cols.get(ws.active) {
                        let r = l.places().into_iter().find(|p| p.id == c.active_id()).unwrap();
                        assert!(r.shown && r.rect.x >= out.full.x && r.rect.right() <= out.full.right(), "écran {o} : colonne active hors de la vue {:?}", r.rect);
                    }
                }
            }
        }
    }
}
