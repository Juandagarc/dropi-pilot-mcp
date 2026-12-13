import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import Pili, { PiliMood } from './Pili';
import { C, btn } from './theme';

export type TourStep = {
  target?: string; // valor de data-tour del elemento a resaltar; sin target, la tarjeta va al centro
  title: string;
  body: React.ReactNode;
  mood?: PiliMood;
  before?: () => void; // p. ej. cambiar de pestaña antes de mostrar el paso
};

type Rect = { top: number; left: number; width: number; height: number };

export default function Tour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vw, setVw] = useState(window.innerWidth);
  const [vh, setVh] = useState(window.innerHeight);
  const step = steps[i];

  useEffect(() => { if (open) setI(0); }, [open]);

  const measure = useCallback(() => {
    setVw(window.innerWidth); setVh(window.innerHeight);
    if (!step?.target) { setRect(null); return; }
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useLayoutEffect(() => {
    if (!open || !step) return;
    step.before?.();
    let tries = 0;
    const t = window.setInterval(() => {
      const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
      if (el || !step.target || tries > 25) {
        window.clearInterval(t);
        if (el) { const tall = el.getBoundingClientRect().height > window.innerHeight * 0.5; el.scrollIntoView({ behavior: 'smooth', block: tall ? 'start' : 'center' }); }
        window.setTimeout(measure, 380);
      }
      tries += 1;
    }, 80);
    return () => window.clearInterval(t);
  }, [open, i]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const on = () => measure();
    window.addEventListener('resize', on);
    window.addEventListener('scroll', on, true);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('scroll', on, true); window.removeEventListener('keydown', key); };
  }, [open, measure, onClose, steps.length]);

  if (!open || !step) return null;

  const pad = 10;
  const cardW = Math.min(420, vw - 32);
  let cardTop: number; let cardLeft: number;
  if (rect && rect.height > vh * 0.5) {
    // Elemento alto: la tarjeta va a la esquina inferior derecha para no tapar el contenido.
    cardTop = vh - 250;
    cardLeft = vw - cardW - 24;
  } else if (rect) {
    const below = rect.top + rect.height + pad + 18;
    const fitsBelow = below + 260 < vh;
    cardTop = fitsBelow ? below : Math.max(16, rect.top - pad - 18 - 260);
    cardLeft = Math.min(Math.max(16, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 16);
  } else {
    cardTop = Math.max(24, vh / 2 - 170);
    cardLeft = vw / 2 - cardW / 2;
  }
  const last = i === steps.length - 1;

  return (
    <div role="dialog" aria-modal="true" aria-label="Recorrido guiado" style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
      {rect ? (
        <div style={{
          position: 'fixed', top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2,
          borderRadius: 14, boxShadow: '0 0 0 9999px rgba(5,3,2,0.78)', border: `2px solid ${C.brand}`,
          transition: 'all .35s cubic-bezier(.2,.8,.2,1)', pointerEvents: 'none',
        }} className="dp-live-dot" />
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(5,3,2,0.82)' }} />
      )}
      <div key={i} className="dp-pop" style={{
        position: 'fixed', top: cardTop, left: cardLeft, width: cardW, background: C.card, color: C.ink,
        border: `1px solid ${C.line}`, borderRadius: 16, padding: '18px 20px 16px', boxShadow: '0 30px 80px -20px rgba(0,0,0,0.9)',
        transition: 'top .35s ease, left .35s ease',
      }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <div style={{ flex: 'none', marginTop: -4 }}><Pili size={68} mood={step.mood || 'feliz'} /></div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.08em', color: C.brandLight, textTransform: 'uppercase' }}>Paso {i + 1} de {steps.length}</div>
            <div style={{ fontSize: 19, fontWeight: 900, marginTop: 3, lineHeight: 1.15 }}>{step.title}</div>
            <div style={{ fontSize: 14.5, color: C.inkSoft, marginTop: 6, lineHeight: 1.5 }}>{step.body}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 14 }}>
          {steps.map((_, n) => (
            <button key={n} type="button" aria-label={`Ir al paso ${n + 1}`} onClick={() => setI(n)} style={{ flex: 1, height: 5, borderRadius: 99, border: 'none', padding: 0, cursor: 'pointer', background: n <= i ? C.brand : C.tint }} />
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, gap: 8 }}>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: C.muted, fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
            <X size={14} /> Salir
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {i > 0 && <button type="button" onClick={() => setI(i - 1)} style={{ ...btn('ghost'), padding: '9px 14px' }}><ArrowLeft size={15} /> Atrás</button>}
            <button type="button" onClick={() => (last ? onClose() : setI(i + 1))} style={{ ...btn('primary'), padding: '9px 16px' }}>
              {last ? '¡Listo!' : <>Siguiente <ArrowRight size={15} /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
