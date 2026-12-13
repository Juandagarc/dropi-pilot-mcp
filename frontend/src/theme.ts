import type React from 'react';

// Paleta y formas tomadas del sistema visual de resto: paprika sobre crema, café oscuro para el texto.
export const C = {
  brand: '#E0533B',
  brandDark: '#BE3E29',
  brandLight: '#FF6E4E',
  cream: '#FFF3E4',
  creamSoft: '#FFFDFB',
  tint: '#FCEFE7',
  ink: '#2E2117',
  inkSoft: '#6B5744',
  muted: '#8C6B4F',
  line: '#F0DFD2',
  gold: '#D99A2B',
  goldLight: '#F2C879',
  white: '#FFFFFF',
  good: '#2F855A',
  goodBg: '#E9F5EC',
  bad: '#BE3E29',
  badBg: '#FCE7E1',
};

export const shadow = '0 22px 44px -30px rgba(46,33,23,0.45)';
export const shadowStrong = '0 30px 60px -28px rgba(46,33,23,0.55)';

export const card: React.CSSProperties = {
  background: C.white,
  borderRadius: 26,
  padding: 24,
  boxShadow: shadow,
  border: `1px solid ${C.line}`,
};

export const btn = (variant: 'primary' | 'ghost' | 'soft' | 'dark' | 'gold' = 'primary'): React.CSSProperties => {
  const base: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    padding: '11px 18px', borderRadius: 999, fontWeight: 800, fontSize: 14,
    cursor: 'pointer', border: '1px solid transparent', textDecoration: 'none', lineHeight: 1.1,
    transition: 'transform .12s ease, box-shadow .12s ease',
  };
  switch (variant) {
    case 'primary': return { ...base, background: C.brand, color: C.white, boxShadow: '0 10px 22px -12px rgba(224,83,59,0.9)' };
    case 'dark': return { ...base, background: C.ink, color: C.cream };
    case 'gold': return { ...base, background: C.goldLight, color: C.ink };
    case 'soft': return { ...base, background: C.tint, color: C.ink };
    default: return { ...base, background: C.white, color: C.ink, border: `1px solid ${C.line}` };
  }
};

// Etiqueta pequeña y oscura, como las de los posts de resto ("TIP · PRECIOS").
export const eyebrow = (bg: string = C.ink, color: string = C.cream): React.CSSProperties => ({
  display: 'inline-block', background: bg, color, borderRadius: 999, padding: '4px 11px',
  fontSize: 10.5, fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase',
});

export const h1: React.CSSProperties = { margin: 0, fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.02 };
export const muted: React.CSSProperties = { color: C.inkSoft, fontSize: 13.5, lineHeight: 1.5 };
