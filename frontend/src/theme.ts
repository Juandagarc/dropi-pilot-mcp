import type React from 'react';

// Tema oscuro: naranja sobre negro cálido. Formas y gramática visual de resto (píldoras, etiquetas oscuras, sombras suaves).
export const C = {
  brand: '#FF7A1A',
  brandDark: '#D9620B',
  brandLight: '#FFA552',
  bg: '#0B0907',
  card: '#17120E',
  cream: '#FFF3E4',
  creamSoft: '#1F1813',
  tint: '#2A2019',
  ink: '#FFF3E4',
  inkSoft: '#C9AE96',
  muted: '#9A7F69',
  line: '#33281F',
  gold: '#F2B84B',
  goldLight: 'rgba(242,184,75,0.16)',
  white: '#17120E',
  onBrand: '#FFFFFF',
  good: '#5BD08A',
  goodBg: 'rgba(91,208,138,0.12)',
  bad: '#FF6B4A',
  badBg: 'rgba(255,107,74,0.14)',
  warnBg: 'rgba(242,184,75,0.14)',
};

export const shadow = '0 24px 48px -30px rgba(0,0,0,0.9)';
export const shadowStrong = '0 34px 70px -30px rgba(255,122,26,0.45)';
export const glow = '0 12px 28px -12px rgba(255,122,26,0.75)';

export const card: React.CSSProperties = {
  background: C.card,
  borderRadius: 16,
  padding: 24,
  boxShadow: shadow,
  border: `1px solid ${C.line}`,
  color: C.ink,
};

export const btn = (variant: 'primary' | 'ghost' | 'soft' | 'dark' | 'gold' = 'primary'): React.CSSProperties => {
  const base: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    padding: '11px 18px', borderRadius: 12, fontWeight: 800, fontSize: 14,
    cursor: 'pointer', border: '1px solid transparent', textDecoration: 'none', lineHeight: 1.1,
    transition: 'transform .12s ease, box-shadow .12s ease, background .12s ease',
  };
  switch (variant) {
    case 'primary': return { ...base, background: C.brand, color: C.onBrand, boxShadow: glow };
    case 'dark': return { ...base, background: C.cream, color: '#1A120C' };
    case 'gold': return { ...base, background: C.gold, color: '#1A120C' };
    case 'soft': return { ...base, background: C.tint, color: C.ink };
    default: return { ...base, background: 'transparent', color: C.ink, border: `1px solid ${C.line}` };
  }
};

// Etiqueta pequeña, como las de los posts de resto ("TIP · PRECIOS").
export const eyebrow = (bg: string = C.tint, color: string = C.brandLight): React.CSSProperties => ({
  display: 'inline-block', background: bg, color, borderRadius: 6, padding: '4px 11px',
  fontSize: 10.5, fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase',
});

export const h1: React.CSSProperties = { margin: 0, fontWeight: 900, letterSpacing: '-0.02em', lineHeight: 1.02 };
export const muted: React.CSSProperties = { color: C.inkSoft, fontSize: 13.5, lineHeight: 1.5 };
