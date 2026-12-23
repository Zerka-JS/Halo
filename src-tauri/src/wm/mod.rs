//! Pavage défilant façon niri, touche Mod et focus des fenêtres.
//!
//! - `layout`  : les colonnes, la bande, les espaces (logique pure) ;
//! - `engine`  : ce qu'on en fait quand une fenêtre s'ouvre, se ferme, prend le focus… (logique pure, système simulé dans les tests) ;
//! - `keys`    : les combinaisons de touches (logique pure) ;
//! - `ring`    : le dessin du contour (logique pure) ;
//! - `win`     : Windows ;
//! - `runner`  : la boucle qui relie le tout.
//!
//! Le moteur vit dans son propre fil et ne reçoit que des messages : ni l'interface ni une application figée ne peuvent le bloquer.
//! Sous Linux, rien ne range les fenêtres : `supported` vaut faux et l'interface le dit.

#![cfg_attr(not(windows), allow(dead_code))]

pub mod engine;
pub mod keys;
pub mod layout;
pub mod ring;
#[cfg(windows)]
pub mod runner;
#[cfg(windows)]
pub mod win;

pub use engine::{Cfg, Reserve, State};
use engine::Ev;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;

pub enum Msg {
    Event(Ev),
    Key(keys::Out),
    Action(String),
    Config(Box<Cfg>),
    Reserve(Reserve),
    Record(bool),
    /// Vue d'ensemble ouverte : le moteur ne lui prend pas le focus
    Hold(bool),
    /// Tout remettre en place et prévenir quand c'est fait
    Stop(Sender<()>),
}

static BOX: OnceLock<Sender<Msg>> = OnceLock::new();
static STATE: Mutex<Option<State>> = Mutex::new(None);
pub(crate) static ON: AtomicBool = AtomicBool::new(false);

/// Le pavage est-il actif ?
pub fn on() -> bool { ON.load(Ordering::Relaxed) }
fn post(m: Msg) { if let Some(t) = BOX.get() { let _ = t.send(m); } }

static EPOCH: OnceLock<std::time::Instant> = OnceLock::new();
fn now_ms() -> u64 { EPOCH.get_or_init(std::time::Instant::now).elapsed().as_millis() as u64 + 10_000 }

pub fn set_reserve(r: Reserve) { post(Msg::Reserve(r)); }
pub fn hold(on: bool) { post(Msg::Hold(on)); }

/// Rend toutes les fenêtres à leur place d'origine (fermeture de Halo, extinction du PC)
pub fn stop() {
    let (tx, rx) = std::sync::mpsc::channel();
    post(Msg::Stop(tx));
    if BOX.get().is_some() { let _ = rx.recv_timeout(std::time::Duration::from_millis(1500)); }
}

#[tauri::command]
pub fn wm_config(cfg: Cfg) { post(Msg::Config(Box::new(cfg))); }
#[tauri::command]
pub fn wm_state() -> State { STATE.lock().ok().and_then(|g| g.clone()).unwrap_or_default() }
#[tauri::command]
pub fn wm_record(on: bool) { post(Msg::Record(on)); }
#[tauri::command]
pub fn wm_action(app: AppHandle, action: String) { if !crate::ui_action(&app, &action) { post(Msg::Action(action)); } }

#[cfg(not(windows))]
pub fn start(_app: AppHandle) {}

#[cfg(windows)]
pub fn start(app: AppHandle) {
    use tauri::Emitter;
    let (tx, rx) = std::sync::mpsc::channel::<Msg>();
    if BOX.set(tx.clone()).is_err() { return; }
    std::thread::spawn(move || {
        win::start(tx);
        runner::run(rx, |a| crate::ui_action(&app, a), |o| match o {
            runner::Say::Combo(c) => { let _ = app.emit("halo-combo", c); }
            runner::Say::State(s) => {
                if let Ok(mut g) = STATE.lock() { *g = Some(s.clone()); }
                let _ = app.emit("halo-wm", s);
            }
        });
    });
}
