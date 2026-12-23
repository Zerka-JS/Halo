//! Boucle du moteur : reçoit les messages, avance d'une image à la fois pendant les mouvements, dort le reste du temps.

use super::engine::{Engine, Ev, State};
use super::{keys, now_ms, win, Msg, ON};
use std::collections::HashSet;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::Duration;

/// Ce que le moteur annonce à l'interface
pub enum Say<'a> { State(&'a State), Combo(String) }

/// Pas plus d'une description à l'interface toutes les 80 ms (un titre de terminal peut changer très vite)
const TELL: u64 = 80;

/// `ui` exécute les actions qui ne concernent pas les fenêtres rangées (recherche, lancement…) et dit si c'en était une
pub fn run(rx: Receiver<Msg>, ui: impl Fn(&str) -> bool, say: impl Fn(Say)) {
    let mut e = Engine::new(win::WinOs::default());
    e.set_now(now_ms());
    e.rescue(); // Halo s'est peut-être arrêté brutalement la dernière fois
    let mut last = State::default();
    let mut dirty = true;
    let (mut next, mut poll, mut told) = (None::<u64>, now_ms() + 2000, 0u64);
    let mut tap = String::from("search");
    loop {
        // Une image à la fois pendant un mouvement ; sinon on dort jusqu'au prochain rendez-vous
        let mut until = poll;
        if let Some(t) = next { until = until.min(t); }
        if dirty { until = until.min(told + TELL); }
        let wait = if e.animating() { 0 } else { until.saturating_sub(now_ms()) };
        let mut batch = Vec::new();
        match rx.recv_timeout(Duration::from_millis(wait)) {
            Ok(m) => batch.push(m),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        while batch.len() < 400 { match rx.try_recv() { Ok(m) => batch.push(m), Err(_) => break } }

        e.set_now(now_ms());
        // Une rafale d'évènements sur la même fenêtre n'en vaut qu'un : le dernier
        let mut seen: HashSet<isize> = HashSet::new();
        let mut keep: Vec<bool> = batch.iter().rev().map(|m| match m { Msg::Event(Ev::Changed(id)) => seen.insert(*id), _ => true }).collect();
        keep.reverse();
        for (m, _) in batch.into_iter().zip(keep).filter(|x| x.1) {
            match m {
                Msg::Event(ev) => {
                    // Sans pavage, l'interface ne s'intéresse qu'à la fenêtre active (son titre, dans la barre du haut)
                    dirty |= e.on() || ev == Ev::Foreground || matches!(ev, Ev::Changed(id) if last.focus.as_ref().map(|f| f.id) == Some(id));
                    e.event(ev);
                }
                Msg::Action(a) | Msg::Key(keys::Out::Action(a)) => { dirty = true; if !ui(&a) { e.action(&a); } }
                Msg::Key(keys::Out::Tap) => { ui(&tap); }
                Msg::Key(keys::Out::Combo(c)) => say(Say::Combo(c)),
                Msg::Record(on) => if let Ok(mut g) = win::KEYS.lock() { if let Some(k) = g.as_mut() { k.record = on; } },
                Msg::Hold(on) => e.hold(on),
                Msg::Reserve(r) => { dirty = true; e.set_reserve(r); }
                Msg::Config(c) => {
                    dirty = true;
                    tap = c.tap.clone();
                    if let Ok(mut g) = win::KEYS.lock() { if let Some(k) = g.as_mut() { k.set(&c.mod_key, &c.tap, c.wheel, c.on, &c.binds); } }
                    e.os.set_pref(c.corners);
                    e.configure(*c);
                    ON.store(e.on(), Ordering::Relaxed);
                }
                Msg::Stop(done) => {
                    e.stop();
                    ON.store(false, Ordering::Relaxed);
                    std::thread::sleep(Duration::from_millis(120)); // les déplacements sont demandés, pas attendus : le temps qu'ils arrivent
                    let _ = done.send(());
                }
            }
        }
        if now_ms() >= poll { e.poll(); dirty = true; poll = now_ms() + if e.on() { 2000 } else { 5000 }; }
        next = e.tick();
        if e.on() { e.follow_mouse(); }
        if e.animating() { win::next_frame(); continue; }
        if dirty && now_ms() >= told + TELL {
            dirty = false; told = now_ms();
            let s = e.state();
            if s != last { say(Say::State(&s)); last = s; }
        }
    }
}
