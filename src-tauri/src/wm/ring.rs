//! Dessin du contour de la fenêtre active : un anneau arrondi, bords adoucis, transparent au centre.

/// « #rrggbb » → (r, g, b)
pub fn parse_hex(s: &str) -> Option<(u8, u8, u8)> {
    let h = s.strip_prefix('#')?;
    if h.len() != 6 || !h.is_ascii() { return None; }
    let v = u32::from_str_radix(h, 16).ok()?;
    Some(((v >> 16) as u8, (v >> 8) as u8, v as u8))
}

/// Part du pixel (centre en x, y) couverte par le rectangle arrondi (0, 0, w, h) rentré de `inset`
fn cover(x: f64, y: f64, w: f64, h: f64, inset: f64, radius: f64) -> f64 {
    let (hw, hh) = (w / 2.0 - inset, h / 2.0 - inset);
    let r = radius.min(hw).min(hh).max(0.0);
    let (dx, dy) = ((x - w / 2.0).abs() - hw + r, (y - h / 2.0).abs() - hh + r);
    let d = dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - r;
    (0.5 - d).clamp(0.0, 1.0)
}

/// Remplit une image BGRA prémultipliée de `w` × `h` : anneau d'épaisseur `thick`, rayon intérieur `radius`
pub fn paint(buf: &mut [u32], w: usize, h: usize, thick: f64, radius: f64, color: (u8, u8, u8)) {
    buf.iter_mut().for_each(|p| *p = 0);
    if w == 0 || h == 0 || buf.len() < w * h { return; }
    let outer = if radius > 0.0 { radius + thick } else { 0.0 };
    // Seule la bande du bord (et ses coins) porte de la couleur : inutile de parcourir le milieu
    let band = (outer.max(thick) + 2.0).ceil() as usize;
    let mut dot = |x: usize, y: usize| {
        let (px, py, fw, fh) = (x as f64 + 0.5, y as f64 + 0.5, w as f64, h as f64);
        let a = (cover(px, py, fw, fh, 0.0, outer) - cover(px, py, fw, fh, thick, radius)).max(0.0);
        if a <= 0.0 { return; }
        let m = |c: u8| (c as f64 * a).round() as u32;
        buf[y * w + x] = ((a * 255.0).round() as u32) << 24 | m(color.0) << 16 | m(color.1) << 8 | m(color.2);
    };
    for y in 0..h {
        if y < band || y + band >= h { for x in 0..w { dot(x, y); } }
        else { for x in (0..band.min(w)).chain(w.saturating_sub(band).max(band)..w) { dot(x, y); } }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draw(w: usize, h: usize, t: f64, r: f64) -> Vec<u32> { let mut b = vec![7; w * h]; paint(&mut b, w, h, t, r, (233, 84, 32)); b }

    #[test]
    fn colours() {
        assert_eq!(parse_hex("#e95420"), Some((233, 84, 32)));
        for bad in ["", "e95420", "#e954", "#gggggg", "#é9542"] { assert_eq!(parse_hex(bad), None); }
    }

    #[test]
    fn the_ring_is_solid_at_the_edge_and_empty_inside() {
        let (w, h) = (200, 120);
        let b = draw(w, h, 3.0, 8.0);
        let at = |x: usize, y: usize| b[y * w + x];
        assert_eq!(at(100, 1), 0xFFE95420);
        assert_eq!(at(1, 60), 0xFFE95420);
        assert_eq!(at(198, 60), 0xFFE95420);
        assert_eq!(at(100, 118), 0xFFE95420);
        for (x, y) in [(100, 60), (100, 5), (5, 60), (20, 20)] { assert_eq!(at(x, y), 0, "{x},{y}"); }
        assert_eq!(at(0, 0), 0); // coin arrondi
    }

    #[test]
    fn corners_are_smooth_and_symmetric_and_colours_premultiplied() {
        let (w, h) = (90, 70);
        let b = draw(w, h, 3.0, 8.0);
        assert!(b.iter().any(|p| { let a = p >> 24; a > 0 && a < 255 }));
        for y in 0..h { for x in 0..w {
            assert_eq!(b[y * w + x], b[y * w + w - 1 - x]);
            assert_eq!(b[y * w + x], b[(h - 1 - y) * w + x]);
            let p = b[y * w + x]; let a = p >> 24;
            for s in [0, 8, 16] { assert!((p >> s) & 255 <= a + 1); }
        } }
    }

    #[test]
    fn square_corners_and_tiny_sizes() {
        let b = draw(40, 40, 2.0, 0.0);
        assert_eq!(b[0], 0xFFE95420);
        assert_eq!(b[3 * 40 + 3], 0);
        for (w, h) in [(1, 1), (3, 9), (0, 5), (7, 2)] { draw(w, h, 3.0, 8.0); }
    }
}
