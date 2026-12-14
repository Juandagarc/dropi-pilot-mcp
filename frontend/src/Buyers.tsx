import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, RefreshCw, Users } from 'lucide-react';
import { C, card, btn, eyebrow, h1, muted } from './theme';
import { Live } from './Pili';

type Buyer = {
  id: string; name: string; phone: string; cities: string[]; orders: number; delivered: number; returned: number;
  open: number; cancelled: number; delivered_value: number; last_order: string; segment: string; advice: string;
  history: Array<{ order_id: string; status: string; date: string; carrier: string; city: string }>;
};
type Data = {
  mode: string; warning?: string | null; days: number;
  summary: null | { buyers: number; repeat: number; repeat_pct: number; loyal: number; returners: number; new: number; repeat_delivered_value: number; delivered_value: number };
  buyers: Buyer[];
};

const cop = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const SEG: Record<string, { label: string; color: string; bg: string }> = {
  devuelve: { label: 'Ya devolvió', color: C.bad, bg: C.badBg },
  mixto: { label: 'Entrega y devuelve', color: C.gold, bg: C.warnBg },
  fiel: { label: 'Recibe siempre', color: C.good, bg: C.goodBg },
  recibio: { label: 'Recibió una vez', color: C.good, bg: 'rgba(91,208,138,0.07)' },
  repite: { label: 'Pide seguido', color: C.brandLight, bg: 'rgba(255,122,26,0.1)' },
  nuevo: { label: 'Nuevo', color: C.inkSoft, bg: C.tint },
};

export default function Buyers({ demo }: { demo: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [seg, setSeg] = useState('todos');
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/buyers?demo=${demo}&days=180`);
      const d = await r.json();
      if (!r.ok) { setError(d.detail || 'No se pudo cargar el directorio.'); setData(null); return; }
      setData(d);
      if (!d.summary) setError(d.warning || 'Dropi no devolvió pedidos.');
    } catch { setError('No se pudo consultar Dropi.'); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [demo]);

  const list = useMemo(() => (data?.buyers || []).filter((b) => seg === 'todos' || b.segment === seg), [data, seg]);
  const s = data?.summary;
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    (data?.buyers || []).forEach((b) => { c[b.segment] = (c[b.segment] || 0) + 1; });
    return c;
  }, [data]);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section data-tour="buyers" className="dp-rise" style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <span style={eyebrow()}>Directorio de compradores · últimos {data?.days || 180} días</span>
            <h2 style={{ ...h1, fontSize: 30, marginTop: 10 }}>Quién recibe y quién devuelve</h2>
            <p style={{ ...muted, margin: '6px 0 0', maxWidth: 680 }}>
              Tus compradores según cómo terminaron sus pedidos en Dropi. A quien siempre recibe, despáchale tranquilo y ofrécele recompra; a quien ya devolvió, confírmale antes. Nombres y teléfonos ocultos.
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} style={{ ...btn('ghost'), padding: '8px 14px', fontSize: 13 }}>
            <Live kind={loading ? 'spin' : 'none'}><RefreshCw size={14} /></Live> {loading ? 'Leyendo Dropi…' : 'Actualizar'}
          </button>
        </div>
        {error && <p role="alert" style={{ color: C.bad, fontWeight: 800, marginTop: 12 }}>{error}</p>}
        {s && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginTop: 16 }}>
            <Stat label="Compradores" value={s.buyers.toLocaleString('es-CO')} sub={`${s.new} con un solo pedido`} />
            <Stat label="Repiten" value={`${s.repeat_pct.toLocaleString('es-CO')} %`} sub={`${s.repeat} compraron 2 o más veces`} color={C.brandLight} />
            <Stat label="Reciben siempre" value={String(s.loyal)} sub="2+ entregas, cero devoluciones" color={C.good} />
            <Stat label="Ya devolvieron" value={String(s.returners)} sub="Confirmar antes de despachar" color={C.bad} />
            <Stat label="Recaudo de los que repiten" value={cop(s.repeat_delivered_value)} sub={`de ${cop(s.delivered_value)} entregado`} />
          </div>
        )}
      </section>

      {s && (
        <section style={card}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {['todos', 'devuelve', 'mixto', 'fiel', 'recibio', 'repite', 'nuevo'].map((k) => {
              const active = seg === k;
              const meta = SEG[k];
              return (
                <button key={k} type="button" onClick={() => setSeg(k)} style={{ border: `1px solid ${active ? C.brand : C.line}`, background: active ? 'rgba(255,122,26,0.14)' : 'transparent', color: active ? C.ink : C.inkSoft, borderRadius: 10, padding: '7px 12px', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {k === 'todos' ? 'Todos' : meta.label} <span style={{ color: C.muted }}>{k === 'todos' ? data?.buyers.length : counts[k] || 0}</span>
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 10 }}>
            {list.slice(0, 120).map((b, i) => {
              const meta = SEG[b.segment] || SEG.nuevo;
              const isOpen = open === b.id;
              return (
                <div key={b.id} style={{ borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}>
                  <button type="button" className="dp-row" onClick={() => setOpen(isOpen ? null : b.id)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: C.ink, cursor: 'pointer', display: 'grid', gridTemplateColumns: 'minmax(150px,1fr) minmax(150px,1fr) auto minmax(220px,1.6fr) 20px', gap: 14, alignItems: 'center', padding: '12px 6px' }}>
                    <div>
                      <div style={{ fontWeight: 900 }}>{b.name}</div>
                      <div style={{ ...muted, fontSize: 12.5 }}>{b.phone} · {b.cities.join(', ') || '—'}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Pill n={b.delivered} label="entregados" color={C.good} />
                      {b.returned > 0 && <Pill n={b.returned} label="devueltos" color={C.bad} />}
                      {b.open > 0 && <Pill n={b.open} label="en curso" color={C.gold} />}
                    </div>
                    <span style={{ background: meta.bg, color: meta.color, borderRadius: 8, padding: '5px 10px', fontWeight: 900, fontSize: 12, whiteSpace: 'nowrap' }}>{meta.label}</span>
                    <div style={{ fontSize: 13, color: C.inkSoft }}>{b.advice}<div style={{ fontSize: 12, color: C.muted }}>Último pedido {b.last_order} · {b.orders} {b.orders === 1 ? 'pedido' : 'pedidos'}</div></div>
                    <ChevronDown size={16} color={C.muted} style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
                  </button>
                  {isOpen && (
                    <div className="dp-rise" style={{ padding: '0 6px 14px', display: 'grid', gap: 6 }}>
                      {b.history.map((h) => (
                        <div key={h.order_id} style={{ display: 'flex', gap: 12, fontSize: 13, color: C.inkSoft, flexWrap: 'wrap' }}>
                          <strong style={{ color: C.ink }}>#{h.order_id}</strong><span>{h.date}</span><span>{h.status}</span><span>{h.carrier}</span><span>{h.city}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {list.length === 0 && <p style={{ ...muted, padding: 12 }}>No hay compradores en este grupo.</p>}
          </div>
        </section>
      )}
      {!s && !error && <div style={{ ...card, color: C.muted }}><Users size={16} /> Leyendo tus pedidos…</div>}
    </div>
  );
}

function Stat({ label, value, sub, color = C.ink }: { label: string; value: string; sub: string; color?: string }) {
  return (
    <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 900, color, marginTop: 2 }}>{value}</div>
      <div style={{ fontSize: 12.5, color: C.inkSoft, fontWeight: 700 }}>{sub}</div>
    </div>
  );
}

function Pill({ n, label, color }: { n: number; label: string; color: string }) {
  return <span style={{ fontSize: 12, fontWeight: 800, color, border: `1px solid ${C.line}`, borderRadius: 8, padding: '3px 8px' }}>{n} {label}</span>;
}
