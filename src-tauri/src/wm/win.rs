//! Côté Windows du pavage : lecture et placement des fenêtres, évènements du système, clavier et molette, contour de la fenêtre active.
//! Appels Win32 directs, comme dans le reste de Halo : aucune dépendance en plus.

// Chaque module de Halo déclare ses propres structures (RECT, MONITORINFOEXW…), de même forme en mémoire
#![allow(clashing_extern_declarations)]

use super::engine::{is_app, Corners, Ev, Facts, Monitor, Os, Ring};
use super::keys::{Held, Key, Keys, Out, Verdict};
use super::layout::{Id, Rect};
use super::{ring, Msg};
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock};

// ───────────── Types et fonctions Win32 ─────────────

#[repr(C)] #[derive(Clone, Copy, Default)] struct WRect { left: i32, top: i32, right: i32, bottom: i32 }
#[repr(C)] #[derive(Clone, Copy, Default)] struct Point { x: i32, y: i32 }
#[repr(C)] #[derive(Clone, Copy)] struct MonInfoEx { cb: u32, monitor: WRect, work: WRect, flags: u32, device: [u16; 32] }
#[repr(C)] #[derive(Clone, Copy, Default)] struct Placement { length: u32, flags: u32, show: u32, min: Point, max: Point, normal: WRect }
#[repr(C)] #[derive(Clone, Copy, Default)] struct WMsg { hwnd: isize, message: u32, wparam: usize, lparam: isize, time: u32, pt: Point }
#[repr(C)] struct KbdLl { vk: u32, scan: u32, flags: u32, time: u32, extra: usize }
#[repr(C)] struct MouseLl { pt: Point, data: u32, flags: u32, time: u32, extra: usize }
/// INPUT de type clavier, complété à la taille de l'union (celle de MOUSEINPUT)
#[repr(C)] #[derive(Clone, Copy, Default)] struct KeyInput { kind: u32, _a: u32, vk: u16, scan: u16, flags: u32, time: u32, _b: u32, extra: usize, _c: u64 }
#[repr(C)] struct WndClass { style: u32, proc_: WndProc, cls_extra: i32, wnd_extra: i32, instance: isize, icon: isize, cursor: isize, brush: isize, menu: *const u16, name: *const u16 }
#[repr(C)] struct BitmapInfo { size: u32, w: i32, h: i32, planes: u16, bits: u16, comp: u32, img: u32, xp: i32, yp: i32, used: u32, imp: u32, colors: [u32; 1] }
#[repr(C)] #[derive(Clone, Copy)] struct Blend { op: u8, flags: u8, alpha: u8, format: u8 }
#[repr(C)] #[derive(Clone, Copy, Default)] struct ThumbProps { flags: u32, dest: WRect, source: WRect, opacity: u8, visible: i32, client_only: i32 }
#[repr(C)] #[derive(Default)] struct PowerStatus { ac: u8, flag: u8, percent: u8, system: u8, life: u32, full: u32 }

type WndProc = unsafe extern "system" fn(isize, u32, usize, isize) -> isize;
type HookProc = unsafe extern "system" fn(i32, usize, isize) -> isize;
type EventProc = unsafe extern "system" fn(isize, u32, isize, i32, i32, u32, u32);
type EnumProc = unsafe extern "system" fn(isize, isize) -> i32;
type EnumMonProc = unsafe extern "system" fn(isize, isize, *mut WRect, isize) -> i32;

#[link(name = "user32")]
extern "system" {
    fn EnumWindows(f: EnumProc, lp: isize) -> i32;
    fn EnumDisplayMonitors(dc: isize, clip: *const WRect, f: EnumMonProc, lp: isize) -> i32;
    fn GetMonitorInfoW(m: isize, i: *mut MonInfoEx) -> i32;
    fn IsWindow(h: isize) -> i32;
    fn IsWindowVisible(h: isize) -> i32;
    fn IsIconic(h: isize) -> i32;
    fn IsZoomed(h: isize) -> i32;
    fn GetWindowRect(h: isize, r: *mut WRect) -> i32;
    fn GetWindowLongW(h: isize, i: i32) -> i32;
    fn GetWindow(h: isize, cmd: u32) -> isize;
    fn GetAncestor(h: isize, flags: u32) -> isize;
    fn GetShellWindow() -> isize;
    fn FindWindowExW(parent: isize, after: isize, class: *const u16, title: *const u16) -> isize;
    fn GetWindowThreadProcessId(h: isize, pid: *mut u32) -> u32;
    fn GetClassNameW(h: isize, b: *mut u16, n: i32) -> i32;
    fn GetWindowTextW(h: isize, b: *mut u16, n: i32) -> i32;
    fn GetForegroundWindow() -> isize;
    fn SetForegroundWindow(h: isize) -> i32;
    fn BringWindowToTop(h: isize) -> i32;
    fn AttachThreadInput(a: u32, b: u32, on: i32) -> i32;
    fn SetWindowPos(h: isize, after: isize, x: i32, y: i32, w: i32, hh: i32, flags: u32) -> i32;
    fn ShowWindowAsync(h: isize, cmd: i32) -> i32;
    fn ShowWindow(h: isize, cmd: i32) -> i32;
    fn GetWindowPlacement(h: isize, p: *mut Placement) -> i32;
    fn SetWindowPlacement(h: isize, p: *const Placement) -> i32;
    fn PostMessageW(h: isize, m: u32, w: usize, l: isize) -> i32;
    fn PostThreadMessageW(t: u32, m: u32, w: usize, l: isize) -> i32;
    fn GetCursorPos(p: *mut Point) -> i32;
    fn SetCursorPos(x: i32, y: i32) -> i32;
    fn WindowFromPoint(p: Point) -> isize;
    fn GetAsyncKeyState(vk: i32) -> i16;
    fn SendInput(n: u32, i: *const KeyInput, size: i32) -> u32;
    fn SetWindowsHookExW(id: i32, f: HookProc, module: isize, thread: u32) -> isize;
    fn UnhookWindowsHookEx(h: isize) -> i32;
    fn CallNextHookEx(h: isize, code: i32, w: usize, l: isize) -> isize;
    fn SetWinEventHook(min: u32, max: u32, module: isize, f: EventProc, pid: u32, thread: u32, flags: u32) -> isize;
    fn GetMessageW(m: *mut WMsg, h: isize, min: u32, max: u32) -> i32;
    fn DispatchMessageW(m: *const WMsg) -> isize;
    fn SetTimer(h: isize, id: usize, ms: u32, f: usize) -> usize;
    fn RegisterClassW(c: *const WndClass) -> u16;
    fn CreateWindowExW(ex: u32, class: *const u16, title: *const u16, style: u32, x: i32, y: i32, w: i32, h: i32, parent: isize, menu: isize, inst: isize, p: *const c_void) -> isize;
    fn DefWindowProcW(h: isize, m: u32, w: usize, l: isize) -> isize;
    fn UpdateLayeredWindow(h: isize, dst: isize, pos: *const Point, size: *const Point, src: isize, sp: *const Point, key: u32, blend: *const Blend, flags: u32) -> i32;
}
#[link(name = "gdi32")]
extern "system" {
    fn CreateCompatibleDC(dc: isize) -> isize;
    fn DeleteDC(dc: isize) -> i32;
    fn SelectObject(dc: isize, o: isize) -> isize;
    fn DeleteObject(o: isize) -> i32;
    fn CreateDIBSection(dc: isize, bi: *const BitmapInfo, usage: u32, bits: *mut *mut c_void, sec: isize, off: u32) -> isize;
}
#[link(name = "dwmapi")]
extern "system" {
    fn DwmGetWindowAttribute(h: isize, a: u32, v: *mut c_void, n: u32) -> i32;
    fn DwmSetWindowAttribute(h: isize, a: u32, v: *const c_void, n: u32) -> i32;
    fn DwmFlush() -> i32;
    fn DwmRegisterThumbnail(dst: isize, src: isize, t: *mut isize) -> i32;
    fn DwmUnregisterThumbnail(t: isize) -> i32;
    fn DwmQueryThumbnailSourceSize(t: isize, size: *mut Point) -> i32;
    fn DwmUpdateThumbnailProperties(t: isize, p: *const ThumbProps) -> i32;
}
#[link(name = "shcore")]
extern "system" { fn GetDpiForMonitor(m: isize, kind: u32, x: *mut u32, y: *mut u32) -> i32; }
#[link(name = "wininet")]
extern "system" { fn InternetGetConnectedState(flags: *mut u32, r: u32) -> i32; }
#[link(name = "kernel32")]
extern "system" {
    fn GetCurrentProcessId() -> u32;
    fn GetCurrentThreadId() -> u32;
    fn GetModuleHandleW(n: *const u16) -> isize;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn CloseHandle(h: isize) -> i32;
    fn QueryFullProcessImageNameW(p: isize, flags: u32, b: *mut u16, n: *mut u32) -> i32;
    fn SetLastError(e: u32);
    fn GetLastError() -> u32;
    fn GetSystemPowerStatus(s: *mut PowerStatus) -> i32;
}

const SWP_NOSIZE: u32 = 0x0001;
const SWP_NOMOVE: u32 = 0x0002;
const SWP_NOZORDER: u32 = 0x0004;
const SWP_NOACTIVATE: u32 = 0x0010;
const SWP_SHOWWINDOW: u32 = 0x0040;
const SWP_HIDEWINDOW: u32 = 0x0080;
const SWP_NOOWNERZORDER: u32 = 0x0200;
const SWP_ASYNCWINDOWPOS: u32 = 0x4000; // une application figée ne doit pas figer Halo
const DWMWA_FRAME: u32 = 9;
const DWMWA_CLOAKED: u32 = 14;
const DWMWA_CORNERS: u32 = 33;
const ACCESS_DENIED: u32 = 5;
/// Marque les touches que Halo envoie lui-même
const MAGIC: usize = 0x4841_4C4F;

fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() }
fn read(max: usize, f: impl Fn(*mut u16, i32) -> i32) -> String {
    let mut b = vec![0u16; max];
    let n = f(b.as_mut_ptr(), max as i32).clamp(0, max as i32) as usize;
    String::from_utf16_lossy(&b[..n])
}
fn down(vk: i32) -> bool { unsafe { (GetAsyncKeyState(vk) as u16) & 0x8000 != 0 } }
fn to_rect(r: WRect) -> Rect { Rect::new(r.left, r.top, r.right - r.left, r.bottom - r.top) }
fn raw_rect(h: isize) -> Option<WRect> { let mut r = WRect::default(); if unsafe { GetWindowRect(h, &mut r) } != 0 { Some(r) } else { None } }

unsafe extern "system" fn push_win(h: isize, lp: isize) -> i32 { (*(lp as *mut Vec<isize>)).push(h); 1 }
fn all_windows() -> Vec<isize> {
    let mut v: Vec<isize> = Vec::new();
    unsafe { EnumWindows(push_win, &mut v as *mut Vec<isize> as isize); }
    v
}

fn process_path(pid: u32) -> Option<String> {
    unsafe {
        let p = OpenProcess(0x1000, 0, pid); // PROCESS_QUERY_LIMITED_INFORMATION : permis même pour un programme en administrateur
        if p == 0 { return None; }
        let mut b = [0u16; 1024];
        let mut n = b.len() as u32;
        let ok = QueryFullProcessImageNameW(p, 0, b.as_mut_ptr(), &mut n);
        CloseHandle(p);
        if ok == 0 { None } else { Some(String::from_utf16_lossy(&b[..n as usize])) }
    }
}
fn stem(path: &str) -> String {
    let n = path.rsplit(['\\', '/']).next().unwrap_or(path);
    n.strip_suffix(".exe").or_else(|| n.strip_suffix(".EXE")).unwrap_or(n).to_string()
}
fn pid_of(h: isize) -> u32 { let mut p = 0; unsafe { GetWindowThreadProcessId(h, &mut p); } p }

/// Programme de chaque fenêtre déjà vue : (processus, chemin)
static PATHS: Mutex<Option<HashMap<isize, (u32, String)>>> = Mutex::new(None);

/// Programme auquel appartient la fenêtre. Une application du Store est hébergée par ApplicationFrameHost : le vrai programme est celui de sa fenêtre intérieure.
fn owner_path(h: isize, class: &str) -> (u32, String) {
    let mut pid = pid_of(h);
    let hosted = class == "ApplicationFrameWindow";
    if hosted {
        let core = unsafe { FindWindowExW(h, 0, wide("Windows.UI.Core.CoreWindow").as_ptr(), std::ptr::null()) };
        if core != 0 { pid = pid_of(core); }
    }
    let Ok(mut g) = PATHS.lock() else { return (pid, String::new()) };
    let map = g.get_or_insert_with(HashMap::new);
    if let Some(e) = map.get(&h) { if e.0 == pid || (hosted && pid == pid_of(h)) { return e.clone(); } }
    let path = process_path(pid).unwrap_or_default();
    if map.len() > 400 { map.retain(|k, _| unsafe { IsWindow(*k) } != 0); }
    map.insert(h, (pid, path.clone()));
    (pid, path)
}

pub fn read_facts(h: isize) -> Option<Facts> {
    unsafe {
        if h == 0 || IsWindow(h) == 0 { return None; }
        let class = read(128, |b, n| GetClassNameW(h, b, n));
        let (pid, path) = owner_path(h, &class);
        let mut cloaked = 0u32;
        let ok = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut c_void, 4) == 0;
        let owner = GetWindow(h, 4); // GW_OWNER
        Some(Facts {
            title: read(300, |b, n| GetWindowTextW(h, b, n)),
            exe: stem(&path).to_lowercase(),
            class, path,
            visible: IsWindowVisible(h) != 0,
            cloaked: ok && cloaked != 0,
            iconic: IsIconic(h) != 0,
            zoomed: IsZoomed(h) != 0,
            style: GetWindowLongW(h, -16) as u32,
            ex: GetWindowLongW(h, -20) as u32,
            // Certains logiciels ont une fenêtre propriétaire invisible : ce ne sont pas des boîtes de dialogue pour autant
            owner: if owner != 0 && IsWindowVisible(owner) != 0 { owner } else { 0 },
            own: pid == GetCurrentProcessId() || pid_of(h) == GetCurrentProcessId(),
        })
    }
}

// ───────────── Applications ouvertes (dock, vue d'ensemble) ─────────────

pub struct AppWin { pub id: isize, pub pid: u32, pub name: String, pub title: String, pub path: String, pub min: bool, pub rect: Rect }

/// Place de la fenêtre ; pour une fenêtre réduite, celle qu'elle retrouvera
fn size_of(h: isize, min: bool) -> Rect {
    if min {
        let mut p = Placement { length: std::mem::size_of::<Placement>() as u32, ..Placement::default() };
        if unsafe { GetWindowPlacement(h, &mut p) } != 0 { return to_rect(p.normal); }
    }
    raw_rect(h).map(to_rect).unwrap_or(Rect::new(0, 0, 0, 0))
}

/// Fenêtres d'applications, comme dans Alt + Tab
pub fn apps() -> Vec<AppWin> {
    let mut v = Vec::new();
    for h in all_windows() {
        if unsafe { IsWindowVisible(h) } == 0 { continue; }
        let Some(f) = read_facts(h) else { continue };
        if !is_app(&f) { continue; }
        let (pid, path) = owner_path(h, &f.class);
        v.push(AppWin { id: h, pid, name: stem(&path), title: f.title, path, min: f.iconic, rect: size_of(h, f.iconic) });
    }
    // Ordre stable (celui de l'ouverture des programmes), pour que le dock ne change pas à chaque clic
    v.sort_by_key(|a| (a.pid, a.id));
    v
}

pub fn power() -> (Option<u8>, bool) {
    let mut s = PowerStatus::default();
    if unsafe { GetSystemPowerStatus(&mut s) } == 0 || s.flag & 128 != 0 || s.percent > 100 { return (None, false); }
    (Some(s.percent), s.ac == 1)
}
pub fn online() -> bool { let mut f = 0u32; unsafe { InternetGetConnectedState(&mut f, 0) != 0 } }

// ───────────── Le système vu par le moteur ─────────────

/// Fenêtres « fond d'écran » de Halo : y mettre le focus revient à n'en avoir aucun
static DESKTOPS: Mutex<Vec<isize>> = Mutex::new(Vec::new());
pub fn set_desktops(v: Vec<isize>) { if let Ok(mut g) = DESKTOPS.lock() { *g = v; } }
fn is_desktop(h: isize) -> bool { DESKTOPS.lock().map(|g| g.contains(&h)).unwrap_or(false) }

#[derive(Default)]
pub struct WinOs {
    /// Marges invisibles (gauche, haut, droite, bas) autour de chaque fenêtre
    margins: HashMap<isize, [i32; 4]>,
    /// Coins des fenêtres, pour arrondir le contour de la même façon
    pref: Corners,
    drawn: (i32, i32, String, i32),
    round: Option<bool>,
}

impl WinOs {
    fn margins_of(&mut self, h: isize) -> [i32; 4] {
        if !self.margins.contains_key(&h) { self.rect(h); }
        self.margins.get(&h).copied().unwrap_or([0; 4])
    }
}

unsafe extern "system" fn push_mon(m: isize, _dc: isize, _r: *mut WRect, lp: isize) -> i32 {
    let mut i: MonInfoEx = std::mem::zeroed();
    i.cb = std::mem::size_of::<MonInfoEx>() as u32;
    if GetMonitorInfoW(m, &mut i) != 0 {
        let (mut x, mut y) = (96u32, 96u32);
        GetDpiForMonitor(m, 0, &mut x, &mut y);
        let n = i.device.iter().position(|c| *c == 0).unwrap_or(32);
        (*(lp as *mut Vec<(bool, Monitor)>)).push((i.flags & 1 != 0, Monitor { name: String::from_utf16_lossy(&i.device[..n]), full: to_rect(i.monitor), scale: x.max(48) as f64 / 96.0 }));
    }
    1
}

impl Os for WinOs {
    fn monitors(&mut self) -> Vec<Monitor> {
        let mut v: Vec<(bool, Monitor)> = Vec::new();
        unsafe { EnumDisplayMonitors(0, std::ptr::null(), push_mon, &mut v as *mut Vec<(bool, Monitor)> as isize); }
        v.sort_by_key(|(p, m)| (!*p, m.full.x, m.full.y));
        v.into_iter().map(|x| x.1).collect()
    }
    fn windows(&mut self) -> Vec<Id> {
        let v: Vec<isize> = all_windows().into_iter().filter(|h| unsafe { IsWindowVisible(*h) } != 0).collect();
        self.margins.retain(|h, _| unsafe { IsWindow(*h) } != 0);
        v
    }
    fn facts(&mut self, id: Id) -> Option<Facts> { read_facts(id) }

    fn rect(&mut self, id: Id) -> Option<Rect> {
        let r = raw_rect(id)?;
        let mut d = WRect::default();
        let ok = unsafe { DwmGetWindowAttribute(id, DWMWA_FRAME, &mut d as *mut WRect as *mut c_void, 16) } == 0;
        let m = [d.left - r.left, d.top - r.top, r.right - d.right, r.bottom - d.bottom];
        // Pendant un déplacement, les deux mesures ne datent pas du même instant : on ne croit que des marges plausibles
        let close = |a: i32, b: i32| (a - b).abs() <= 2;
        let sane = ok && d.right > d.left && (0..=40).contains(&m[0]) && close(m[0], m[2]) && (close(m[3], m[0]) || close(m[3], 0)) && (close(m[1], 0) || close(m[1], m[0]));
        if sane && unsafe { IsZoomed(id) } == 0 { self.margins.insert(id, m); return Some(to_rect(d)); }
        let m = self.margins.get(&id).copied().unwrap_or([0; 4]);
        Some(Rect::new(r.left + m[0], r.top + m[1], r.right - r.left - m[0] - m[2], r.bottom - r.top - m[1] - m[3]))
    }

    fn place(&mut self, id: Id, r: Rect, size: bool) -> bool {
        unsafe {
            if IsZoomed(id) != 0 { ShowWindowAsync(id, 4); }
            let m = self.margins_of(id);
            let f = SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS | if size { 0 } else { SWP_NOSIZE };
            SetLastError(0);
            SetWindowPos(id, 0, r.x - m[0], r.y - m[1], r.w + m[0] + m[2], r.h + m[1] + m[3], f) != 0 || GetLastError() != ACCESS_DENIED
        }
    }
    // SW_SHOWNOACTIVATE : taille normale, sans prendre le focus
    fn unmaximize(&mut self, id: Id) { unsafe { ShowWindowAsync(id, 4); } }
    fn maximize(&mut self, id: Id) { unsafe { ShowWindowAsync(id, 3); } }
    fn minimize(&mut self, id: Id) { unsafe { ShowWindowAsync(id, 6); } }

    fn set_normal(&mut self, id: Id, r: Rect) {
        let m = self.margins_of(id);
        unsafe {
            let mut p = Placement { length: std::mem::size_of::<Placement>() as u32, ..Placement::default() };
            if GetWindowPlacement(id, &mut p) == 0 { return; }
            p.normal = WRect { left: r.x - m[0], top: r.y - m[1], right: r.right() + m[2], bottom: r.bottom() + m[3] };
            p.show = 7;  // SW_SHOWMINNOACTIVE
            p.flags = 4; // WPF_ASYNCWINDOWPLACEMENT
            SetWindowPlacement(id, &p);
        }
    }

    fn foreground(&mut self) -> Id {
        let h = unsafe { GetForegroundWindow() };
        if h == 0 || is_desktop(h) || h == unsafe { GetShellWindow() } { return 0; }
        if read(64, |b, n| unsafe { GetClassNameW(h, b, n) }) == "WorkerW" { 0 } else { h }
    }

    fn focus(&mut self, id: Id) {
        unsafe {
            if IsIconic(id) != 0 { ShowWindowAsync(id, 9); }
            if GetForegroundWindow() == id { return; }
            // Windows ne laisse changer la fenêtre active qu'au programme qui a reçu la dernière entrée : une touche neutre nous en donne le droit
            neutral_key();
            SetForegroundWindow(id);
            if GetForegroundWindow() == id { return; }
            let (me, other) = (GetCurrentThreadId(), GetWindowThreadProcessId(GetForegroundWindow(), std::ptr::null_mut()));
            if other != 0 && other != me && AttachThreadInput(me, other, 1) != 0 {
                BringWindowToTop(id);
                SetForegroundWindow(id);
                AttachThreadInput(me, other, 0);
            }
        }
    }

    fn focus_desktop(&mut self, s: Rect) {
        let list = DESKTOPS.lock().map(|g| g.clone()).unwrap_or_default();
        let hit = list.iter().copied().find(|h| raw_rect(*h).map(|r| s.contains(r.left + 5, r.top + 5)).unwrap_or(false));
        unsafe {
            let h = hit.or(list.first().copied()).unwrap_or_else(|| GetShellWindow());
            if h == 0 || GetForegroundWindow() == h { return; }
            neutral_key();
            SetForegroundWindow(h);
        }
    }

    fn close(&mut self, id: Id) { unsafe { PostMessageW(id, 0x0112, 0xF060, 0); } } // WM_SYSCOMMAND / SC_CLOSE : comme le bouton X
    fn cursor(&mut self) -> (i32, i32) { let mut p = Point::default(); unsafe { GetCursorPos(&mut p); } (p.x, p.y) }
    fn warp(&mut self, x: i32, y: i32) { unsafe { SetCursorPos(x, y); } }
    fn hovered(&mut self) -> Id {
        if [1, 2, 4].iter().any(|b| down(*b)) { return 0; }
        let mut p = Point::default();
        unsafe { GetCursorPos(&mut p); let h = WindowFromPoint(p); if h == 0 { 0 } else { GetAncestor(h, 2) } }
    }
    fn order(&mut self, id: Id, above: Id) { unsafe { SetWindowPos(id, above, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS); } }

    fn corners(&mut self, id: Id, pref: Corners) {
        let v: i32 = match pref { Corners::System => 0, Corners::Square => 1, Corners::Round => 2, Corners::Small => 3 };
        unsafe { DwmSetWindowAttribute(id, DWMWA_CORNERS, &v as *const i32 as *const c_void, 4); }
    }

    fn ring(&mut self, r: Option<Ring>, color: &str) {
        let h = RING.load(Ordering::Relaxed);
        if h == 0 { return; }
        let (Some(r), Some(rgb)) = (r, ring::parse_hex(color)) else {
            unsafe { SetWindowPos(h, 0, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW); }
            return;
        };
        let t = (3.0 * r.scale).round().max(2.0);
        let (w, hh) = (r.rect.w + 2 * t as i32, r.rect.h + 2 * t as i32);
        if w < 8 || hh < 8 || w > 16000 || hh > 16000 { return; }
        // Fenêtres arrondies depuis Windows 11 : celles de Halo, sans préférence, disent si le système connaît ce réglage
        let round = *self.round.get_or_insert_with(|| { let v = 0i32; unsafe { DwmSetWindowAttribute(h, DWMWA_CORNERS, &v as *const i32 as *const c_void, 4) == 0 } });
        let radius = match self.pref { _ if !round => 0.0, Corners::Square => 0.0, Corners::Small => 4.0, _ => 8.0 } * r.scale;
        let key = (w, hh, color.to_string(), radius as i32);
        if self.drawn != key { if draw_ring(h, w, hh, t, radius, rgb) { self.drawn = key; } }
        unsafe { SetWindowPos(h, r.under, r.rect.x - t as i32, r.rect.y - t as i32, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_SHOWWINDOW); }
    }
}

impl WinOs { pub fn set_pref(&mut self, p: Corners) { self.pref = p; } }

// ───────────── Contour de la fenêtre active ─────────────

static RING: AtomicIsize = AtomicIsize::new(0);

fn draw_ring(h: isize, w: i32, hh: i32, thick: f64, radius: f64, rgb: (u8, u8, u8)) -> bool {
    unsafe {
        let dc = CreateCompatibleDC(0);
        if dc == 0 { return false; }
        let bi = BitmapInfo { size: 40, w, h: -hh, planes: 1, bits: 32, comp: 0, img: 0, xp: 0, yp: 0, used: 0, imp: 0, colors: [0] };
        let mut bits: *mut c_void = std::ptr::null_mut();
        let bmp = CreateDIBSection(dc, &bi, 0, &mut bits, 0, 0);
        let mut ok = false;
        if bmp != 0 && !bits.is_null() {
            ring::paint(std::slice::from_raw_parts_mut(bits as *mut u32, w as usize * hh as usize), w as usize, hh as usize, thick, radius, rgb);
            let old = SelectObject(dc, bmp);
            let (size, zero) = (Point { x: w, y: hh }, Point::default());
            let blend = Blend { op: 0, flags: 0, alpha: 255, format: 1 }; // AC_SRC_OVER, AC_SRC_ALPHA
            ok = UpdateLayeredWindow(h, 0, std::ptr::null(), &size, dc, &zero, 0, &blend, 2) != 0;
            SelectObject(dc, old);
        }
        if bmp != 0 { DeleteObject(bmp); }
        DeleteDC(dc);
        ok
    }
}

unsafe extern "system" fn ring_proc(h: isize, m: u32, w: usize, l: isize) -> isize {
    if m == 0x0084 { return -1; } // WM_NCHITTEST → HTTRANSPARENT
    DefWindowProcW(h, m, w, l)
}

/// Crée la fenêtre du contour (dans le fil des évènements, qui traite ses messages)
fn create_ring() {
    unsafe {
        let (name, inst) = (wide("HaloContour"), GetModuleHandleW(std::ptr::null()));
        let c = WndClass { style: 0, proc_: ring_proc, cls_extra: 0, wnd_extra: 0, instance: inst, icon: 0, cursor: 0, brush: 0, menu: std::ptr::null(), name: name.as_ptr() };
        RegisterClassW(&c);
        // WS_POPUP ; calque, transparente aux clics, jamais active, absente d'Alt + Tab
        let h = CreateWindowExW(0x0008_0000 | 0x20 | 0x0800_0000 | 0x80, name.as_ptr(), std::ptr::null(), 0x8000_0000, 0, 0, 10, 10, 0, 0, inst, std::ptr::null());
        RING.store(h, Ordering::Relaxed);
    }
}

// ───────────── Miniatures en direct (vue d'ensemble) ─────────────

static THUMBS: Mutex<Vec<(isize, isize)>> = Mutex::new(Vec::new()); // (fenêtre, miniature)

/// Affiche dans `dst` l'image en direct des fenêtres demandées : rectangle en pixels relatif à `dst`, et partie de la fenêtre à montrer
/// (gauche, haut, droite, bas ; de 0 à 1). Une fenêtre peut y figurer plusieurs fois, en morceaux : Windows dessine toujours ces images
/// par-dessus l'interface, qui les découpe donc autour de ce qui doit rester visible. Liste vide : tout retirer.
pub fn thumbs(dst: isize, items: &[(isize, Rect, [f64; 4])]) {
    let Ok(mut cur) = THUMBS.lock() else { return };
    // Reprendre les miniatures déjà ouvertes évite tout clignotement
    let mut old = std::mem::take(&mut *cur);
    for (id, r, crop) in items {
        let t = match old.iter().position(|c| c.0 == *id) {
            Some(i) => old.swap_remove(i).1,
            None => { let mut t = 0; if unsafe { DwmRegisterThumbnail(dst, *id, &mut t) } != 0 { continue; } t }
        };
        cur.push((*id, t));
        let mut size = Point::default();
        let known = unsafe { DwmQueryThumbnailSourceSize(t, &mut size) } == 0 && size.x > 0 && size.y > 0;
        let at = |v: f64, n: i32| (v.clamp(0.0, 1.0) * n as f64).round() as i32;
        let source = WRect { left: at(crop[0], size.x), top: at(crop[1], size.y), right: at(crop[2], size.x), bottom: at(crop[3], size.y) };
        // Destination, partie de la source, opacité, visible, fenêtre entière
        let p = ThumbProps { flags: 1 | if known { 2 } else { 0 } | 4 | 8 | 16, dest: WRect { left: r.x, top: r.y, right: r.right(), bottom: r.bottom() }, source, opacity: 255, visible: 1, client_only: 0 };
        unsafe { DwmUpdateThumbnailProperties(t, &p); }
    }
    for (_, t) in old { unsafe { DwmUnregisterThumbnail(t); } }
}

// ───────────── Évènements du système ─────────────

static TX: OnceLock<Sender<Msg>> = OnceLock::new();
fn post(m: Msg) { if let Some(t) = TX.get() { let _ = t.send(m); } }

unsafe extern "system" fn on_event(_hook: isize, ev: u32, h: isize, obj: i32, child: i32, _thread: u32, _time: u32) {
    if h == 0 || obj != 0 || child != 0 { return; }
    match ev {
        0x0003 => post(Msg::Event(Ev::Foreground)),
        0x000A => post(Msg::Event(Ev::MoveStart(h))),
        0x000B => post(Msg::Event(Ev::MoveEnd(h))),
        // Fermée : elle n'existe peut-être déjà plus, on ne peut rien lui demander
        0x8001 => post(Msg::Event(Ev::Changed(h))),
        _ => if GetAncestor(h, 2) == h { post(Msg::Event(Ev::Changed(h))) },
    }
}

/// Écoute les fenêtres : ouverture, fermeture, focus, titre, déplacement
fn watch_events() {
    std::thread::spawn(|| unsafe {
        create_ring();
        // Hors contexte (0) ; 2 = ignorer les fenêtres de Halo, sauf pour le focus
        for (a, b, f) in [(0x0003, 0x0003, 0), (0x000A, 0x000B, 2), (0x0016, 0x0017, 2), (0x8001, 0x8003, 2), (0x800B, 0x800C, 2), (0x8017, 0x8018, 2)] { SetWinEventHook(a, b, 0, on_event, 0, 0, f); }
        let mut m = WMsg::default();
        while GetMessageW(&mut m, 0, 0, 0) > 0 { DispatchMessageW(&m); }
    });
}

// ───────────── Clavier et molette ─────────────

pub static KEYS: Mutex<Option<Keys>> = Mutex::new(None);
static HOOK_THREAD: AtomicU32 = AtomicU32::new(0);
const WM_MOUSE_CHECK: u32 = 0x8001; // WM_APP + 1

fn held() -> Held { Held { win: down(0x5B) || down(0x5C), shift: down(0x10), lctrl: down(0xA2), rctrl: down(0xA3), lalt: down(0xA4), ralt: down(0xA5) } }

/// Appuie et relâche une touche qui n'existe pas (0xE8) : Windows considère alors que Win ou Alt a servi à quelque chose, et n'ouvre ni le
/// menu Démarrer ni celui de l'application
fn neutral_key() {
    let k = |flags| KeyInput { kind: 1, vk: 0xE8, flags, extra: MAGIC, ..KeyInput::default() };
    let v = [k(0), k(2)];
    unsafe { SendInput(2, v.as_ptr(), std::mem::size_of::<KeyInput>() as i32); }
}

fn send(o: Option<Out>) { if let Some(o) = o { post(Msg::Key(o)); } }

unsafe extern "system" fn on_key(code: i32, wp: usize, lp: isize) -> isize {
    if code == 0 && lp != 0 {
        let k = &*(lp as *const KbdLl);
        if k.extra != MAGIC {
            let up = wp == 0x0101 || wp == 0x0105;
            let r = match KEYS.lock() { Ok(mut g) => g.as_mut().map(|s| s.key(Key { vk: k.vk, scan: k.scan, down: !up }, held())), Err(_) => None };
            if matches!(k.vk, 0x5B | 0x5C | 0xA2..=0xA5) { PostThreadMessageW(HOOK_THREAD.load(Ordering::Relaxed), WM_MOUSE_CHECK, 0, 0); }
            if let Some((v, out)) = r {
                send(out);
                match v { Verdict::Swallow => return 1, Verdict::Mask => neutral_key(), Verdict::Pass => {} }
            }
        }
    }
    CallNextHookEx(0, code, wp, lp)
}

unsafe extern "system" fn on_mouse(code: i32, wp: usize, lp: isize) -> isize {
    if code == 0 && lp != 0 && wp != 0x0200 {
        let m = &*(lp as *const MouseLl);
        if let Ok(mut g) = KEYS.lock() {
            if let Some(s) = g.as_mut() {
                if wp == 0x020A || wp == 0x020E {
                    let (v, out) = s.wheel((m.data >> 16) as u16 as i16 as i32, wp == 0x020E, held(), super::now_ms());
                    drop(g);
                    send(out);
                    if v == Verdict::Swallow { return 1; }
                } else { s.clicked(); }
            }
        }
    }
    CallNextHookEx(0, code, wp, lp)
}

/// Écoute le clavier. La souris n'est écoutée que tant que la touche Mod est enfoncée : le reste du temps, Halo ne la ralentit pas.
fn watch_keys() {
    std::thread::spawn(|| unsafe {
        HOOK_THREAD.store(GetCurrentThreadId(), Ordering::Relaxed);
        let inst = GetModuleHandleW(std::ptr::null());
        let mut kb = SetWindowsHookExW(13, on_key, inst, 0);
        let mut mouse = 0isize;
        // Windows retire sans prévenir un crochet jugé trop lent (PC très chargé) : on le repose régulièrement
        SetTimer(0, 0, 45_000, 0);
        let mut m = WMsg::default();
        while GetMessageW(&mut m, 0, 0, 0) > 0 {
            match m.message {
                0x0113 => { let h = held(); if !(h.win || h.shift || h.lctrl || h.lalt) { let new = SetWindowsHookExW(13, on_key, inst, 0); if new != 0 { if kb != 0 { UnhookWindowsHookEx(kb); } kb = new; } } }
                WM_MOUSE_CHECK => {
                    let want = KEYS.lock().ok().and_then(|g| g.as_ref().map(|s| s.wants_mouse(&held()))).unwrap_or(false);
                    if want && mouse == 0 { mouse = SetWindowsHookExW(14, on_mouse, inst, 0); }
                    if !want && mouse != 0 { UnhookWindowsHookEx(mouse); mouse = 0; }
                }
                _ => { DispatchMessageW(&m); }
            }
        }
    });
}

/// Attend l'image suivante de l'écran (mouvements réguliers, à la fréquence du moniteur)
pub fn next_frame() {
    let t = std::time::Instant::now();
    let ok = unsafe { DwmFlush() } == 0;
    if !ok || t.elapsed().as_micros() < 1500 { std::thread::sleep(std::time::Duration::from_millis(5)); }
}

pub fn start(tx: Sender<Msg>) {
    let _ = TX.set(tx);
    if let Ok(mut g) = KEYS.lock() { if g.is_none() { let mut k = Keys::default(); k.set("win", "search", false, false, &[]); *g = Some(k); } }
    watch_events();
    watch_keys();
}

/// Cache ou réaffiche la barre des tâches de Windows, sur tous les écrans
pub fn taskbars(show: bool) {
    unsafe {
        let (main, second) = (wide("Shell_TrayWnd"), wide("Shell_SecondaryTrayWnd"));
        for class in [&main, &second] {
            let mut h = 0;
            loop {
                h = FindWindowExW(0, h, class.as_ptr(), std::ptr::null());
                if h == 0 { break; }
                if (IsWindowVisible(h) != 0) != show { ShowWindow(h, if show { 5 } else { 0 }); }
            }
        }
    }
}
