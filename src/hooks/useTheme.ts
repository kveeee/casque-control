import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import type { UITheme } from '../types';

// Palette HSL → RGB
function hslRgb(h: number, s: number, l: number) {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return {
    r: Math.round(255 * f(0)),
    g: Math.round(255 * f(8)),
    b: Math.round(255 * f(4)),
  };
}

function hsl(h: number, s: number, l: number) {
  const { r, g, b } = hslRgb(h, s, l);
  return `rgb(${r},${g},${b})`;
}

function hsla(h: number, s: number, l: number, a: number) {
  const { r, g, b } = hslRgb(h, s, l);
  return `rgba(${r},${g},${b},${a})`;
}

const ACCENTS: Record<string, number> = {
  Menthe: 140,
  Émeraude: 155,
  Cyan: 190,
  Saphir: 220,
  Violet: 270,
  Rubis: 350,
  Rouge: 0,
  Ambre: 30,
  Or: 45,
};

const GRAYS = {
  'Nuit profonde': {
    bg: '#070606', c1: '#14120f', c2: '#0d0c0a', line: '#26211a',
    txt: '#e9e2d4', sub: '#8a8070', icon: '#57503f', soft: '#1c1812', chip: '#3a3122',
  },
  Graphite: {
    bg: '#0c0d0f', c1: '#181a1d', c2: '#101214', line: '#2a2d32',
    txt: '#e8eaed', sub: '#9aa0a6', icon: '#5f646b', soft: '#1d2023', chip: '#34383e',
  },
  'Pierre claire': {
    bg: '#121314', c1: '#1f2123', c2: '#171819', line: '#33363a',
    txt: '#f0ede8', sub: '#a8a29a', icon: '#6b665e', soft: '#242628', chip: '#3c3f43',
  },
  Porcelaine: {
    bg: '#f6f4ef', c1: '#ffffff', c2: '#efebe2', line: '#ddd6c8',
    txt: '#1c1a16', sub: '#6b645a', icon: '#a89f8f', soft: '#f0ece3', chip: '#e0d9cb',
  },
};

function buildAccent(hue: number) {
  return {
    base: hsl(hue, 62, 42),
    mid: hsl(hue, 68, 52),
    light: hsl(hue, 80, 74),
    deep: hsl(hue, 62, 30),
    onAccent: '#0d0b08',
    glow: hsla(hue, 68, 52, 0.28),
    text: '',
  };
}

export function useTheme(): UITheme {
  const scheme = useColorScheme();
  const accentName = useAppStore((s) => s.accentName);
  const customHue = useAppStore((s) => s.customHue);
  const grayName = useAppStore((s) => s.grayName);
  const themeAuto = useAppStore((s) => s.themeAuto);

  return useMemo(() => {
    const hue = accentName === 'Custom' ? customHue : ACCENTS[accentName] ?? 45;
    const effectiveGray = themeAuto && scheme === 'light' ? 'Porcelaine' : grayName;
    const dark = effectiveGray !== 'Porcelaine';
    const acc = buildAccent(hue);
    acc.text = dark ? acc.light : acc.deep;
    return {
      a: acc,
      g: GRAYS[effectiveGray as keyof typeof GRAYS] || GRAYS['Nuit profonde'],
      accentName,
      dark,
      hue,
    };
  }, [accentName, customHue, grayName, themeAuto, scheme]);
}
