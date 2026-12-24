// Palette Déclic — module pur (sans dépendance React Native)
// Extrait de App.js pour pouvoir TESTER le contraste WCAG automatiquement (CI).

function hslRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return {
    r: Math.round(255 * f(0)),
    g: Math.round(255 * f(8)),
    b: Math.round(255 * f(4)),
  };
}
function hsl(h, s, l) {
  const { r, g, b } = hslRgb(h, s, l);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function hsla(h, s, l, a) {
  const { r, g, b } = hslRgb(h, s, l);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}

const ACCENTS = {
  'Menthe': 140, 'Émeraude': 155, 'Cyan': 190, 'Saphir': 220, 'Violet': 270,
  'Rubis': 350, 'Rouge': 0, 'Ambre': 30, 'Or': 45,
};
const GRAYS = {
  'Nuit profonde': { bg: '#070606', c1: '#14120f', c2: '#0d0c0a', line: '#26211a', txt: '#e9e2d4', sub: '#8a8070', icon: '#57503f', soft: '#1c1812', chip: '#3a3122' },
  'Graphite': { bg: '#0c0d0f', c1: '#181a1d', c2: '#101214', line: '#2a2d32', txt: '#e8eaed', sub: '#9aa0a6', icon: '#5f646b', soft: '#1d2023', chip: '#34383e' },
  'Pierre claire': { bg: '#121314', c1: '#1f2123', c2: '#171819', line: '#33363a', txt: '#f0ede8', sub: '#a8a29a', icon: '#6b665e', soft: '#242628', chip: '#3c3f43' },
  'Porcelaine': { bg: '#f6f4ef', c1: '#ffffff', c2: '#efebe2', line: '#ddd6c8', txt: '#1c1a16', sub: '#6b645a', icon: '#a89f8f', soft: '#f0ece3', chip: '#e0d9cb' },
};
function buildAccent(hue) {
  return {
    base: hsl(hue, 62, 42),
    mid: hsl(hue, 68, 52),
    light: hsl(hue, 80, 74),
    deep: hsl(hue, 62, 30),
    onAccent: '#0d0b08',
    glow: hsla(hue, 68, 52, 0.28),
  };
}

// --- Outils WCAG (tests de contraste en CI) ---
function hexRgb(hex) {
  const m = String(hex).trim().match(/^#([0-9a-f]{6})$/i);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16), g: parseInt(m[1].slice(2, 4), 16), b: parseInt(m[1].slice(4, 6), 16) };
  const n = String(hex).trim().match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
  if (n) return { r: +n[1], g: +n[2], b: +n[3] };
  return null;
}
function relLuminance(color) {
  const c = hexRgb(color);
  if (!c) return null;
  const lin = (u) => {
    u /= 255;
    return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}
function wcagRatio(fg, bg) {
  const a = relLuminance(fg), b = relLuminance(bg);
  if (a == null || b == null) return null;
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

module.exports = { hslRgb, hsl, hsla, ACCENTS, GRAYS, buildAccent, wcagRatio, relLuminance, hexRgb };
