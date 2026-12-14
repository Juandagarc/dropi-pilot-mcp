import React, { useEffect, useState } from 'react';
import { Calculator, Copy, ExternalLink, Search, Star, TrendingUp } from 'lucide-react';
import { C, card, btn, eyebrow, h1, muted } from './theme';
import { Live } from './Pili';

type Item = {
  id: number; name: string; categories: string; sale_price: number; suggested_price: number; image_url: string;
  stock: number; moved: number; price_changes: number; suppliers: number; margin: number; ads_url: string; points: number;
};
type Data = {
  mode: string; warning?: string; history_days: number; since: string | null; last_day?: string; items: Item[]; categories: string[];
  status: { running?: boolean; progress?: { pages: number; products: number }; products?: number; last_run?: { day: string; status: string; products: number } | null };
};

const cop = (n: number) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const input: React.CSSProperties = { padding: '10px 12px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, color: C.ink, fontWeight: 700, fontSize: 14 };

export default function Opportunities({ demo }: { demo: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [include, setInclude] = useState('');
  const [exclude, setExclude] = useState<string[]>([]);
  const [maxSup, setMaxSup] = useState('');
  const [minStock, setMinStock] = useState('20');
  const [onlyMoving, setOnlyMoving] = useState(false);
  const [sort, setSort] = useState('moved');
  const [copied, setCopied] = useState<number | null>(null);
  const [calcFor, setCalcFor] = useState<number | null>(null);
  const [saved, setSaved] = useState<Item[]>(() => { try { return JSON.parse(localStorage.getItem('dp_saved_products') || '[]'); } catch { return []; } });
  const [onlySaved, setOnlySaved] = useState(false);
  const toggleSave = (p: Item) => {
    const next = saved.some((x) => x.id === p.id) ? saved.filter((x) => x.id !== p.id) : [...saved, p];
    setSaved(next); localStorage.setItem('dp_saved_products', JSON.stringify(next));
  };

  const load = async () => {
    setLoading(true);
    const p = new URLSearchParams({ demo: String(demo), q, include, exclude: exclude.join(','), min_stock: minStock || '0', only_moving: String(onlyMoving), sort, days: '7' });
    if (maxSup) p.set('max_suppliers', maxSup);
    try {
      const r = await fetch(`/api/catalog/opportunities?${p}`);
      setData(await r.json());
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [demo, include, exclude.join(','), maxSup, onlyMoving, sort]);

  const st = data?.status;
  const days = data?.history_days || 0;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section data-tour="opps" className="dp-rise" style={card}>
        <span style={eyebrow()}>Oportunidades · catálogo de Dropi con el MCP</span>
        <h2 style={{ ...h1, fontSize: 30, marginTop: 10 }}>Qué se está vendiendo en Dropi</h2>
        <p style={{ ...muted, margin: '6px 0 0', maxWidth: 760 }}>
          Cada madrugada DropiPilot toma una foto del catálogo completo con el MCP oficial y la compara con la anterior: cuando el stock baja, alguien vendió. Así ves qué se mueve, cuántos proveedores lo tienen y el margen, sin pagar otra herramienta.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
          <span style={{ ...eyebrow(C.tint, C.ink) }}>{days ? `Historial: ${days} ${days === 1 ? 'día' : 'días'}${data?.since ? ` desde ${data.since}` : ''}` : 'Historial: empezando'}</span>
          {st?.products ? <span style={eyebrow(C.tint, C.ink)}>{st.products.toLocaleString('es-CO')} productos</span> : null}
          {st?.running && <span style={eyebrow('rgba(91,208,138,0.14)', C.good)}>Tomando la foto de hoy… {st.progress?.products?.toLocaleString('es-CO')} productos</span>}
          <span style={eyebrow(C.tint, C.muted)}>Próxima foto: 1:30 a. m.</span>
        </div>
        {!demo && days < 2 && (
          <p style={{ marginTop: 12, background: C.warnBg, color: C.gold, borderRadius: 10, padding: '10px 12px', fontWeight: 800, fontSize: 13.5 }}>
            El movimiento aparece desde la segunda foto. Mientras tanto ya puedes buscar en todo el catálogo por nombre (sin tildes) o ID, filtrar por categoría, proveedores, stock y margen.
          </p>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void load(); }} style={{ display: 'grid', gridTemplateColumns: 'minmax(220px,2fr) repeat(4, minmax(130px,1fr)) auto', gap: 10, marginTop: 16, alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: 5, fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>Buscar (nombre o ID)
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ej. limpiador facial, 2312293" style={input} />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>Categoría
            <select value={include} onChange={(e) => setInclude(e.target.value)} style={input}>
              <option value="">Todas</option>
              {(data?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>Proveedores
            <select value={maxSup} onChange={(e) => setMaxSup(e.target.value)} style={input}>
              <option value="">Cualquiera</option><option value="1">Solo 1</option><option value="2">Hasta 2</option><option value="3">Hasta 3</option><option value="5">Hasta 5</option>
            </select>
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>Stock mínimo
            <input value={minStock} onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))} style={input} />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>Ordenar
            <select value={sort} onChange={(e) => setSort(e.target.value)} style={input}>
              <option value="moved">Más vendidos</option><option value="margin">Mayor margen</option><option value="stock">Más stock</option><option value="price">Menor precio</option>
            </select>
          </label>
          <button type="submit" style={{ ...btn('primary'), padding: '11px 16px' }}><Live kind={loading ? 'spin' : 'none'}><Search size={15} /></Live> Buscar</button>
        </form>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 800, fontSize: 13, color: C.inkSoft, cursor: 'pointer' }}>
            <input type="checkbox" checked={onlyMoving} onChange={(e) => setOnlyMoving(e.target.checked)} style={{ accentColor: C.brand }} /> Solo con movimiento
          </label>
          <button type="button" onClick={() => setOnlySaved(!onlySaved)} style={{ border: `1px solid ${onlySaved ? C.gold : C.line}`, background: onlySaved ? C.warnBg : 'transparent', color: onlySaved ? C.gold : C.inkSoft, borderRadius: 8, padding: '5px 10px', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', display: 'inline-flex', gap: 5, alignItems: 'center' }}>
            <Star size={13} fill={onlySaved ? C.gold : 'none'} /> Guardados ({saved.length})
          </button>
          <span style={{ color: C.muted, fontSize: 13, fontWeight: 800, marginLeft: 8 }}>Excluir:</span>
          {['Sexual', 'Bebés', 'Juguetes', 'Mascotas', 'Ropa', 'Zapatos', 'Decoración'].map((c) => {
            const on = exclude.includes(c);
            return (
              <button key={c} type="button" onClick={() => setExclude(on ? exclude.filter((x) => x !== c) : [...exclude, c])} style={{ border: `1px solid ${on ? C.bad : C.line}`, background: on ? C.badBg : 'transparent', color: on ? C.bad : C.inkSoft, borderRadius: 8, padding: '5px 10px', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                {on ? '✕ ' : ''}{c}
              </button>
            );
          })}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
        {(onlySaved ? saved : (data?.items || [])).map((p) => (
          <article key={p.id} className="dp-rise" style={{ ...card, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 150, background: C.creamSoft, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
              {p.image_url ? <img src={p.image_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <TrendingUp size={34} color={C.muted} />}
            </div>
            <div style={{ padding: '14px 16px', display: 'grid', gap: 6, flex: 1 }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>{(p.categories || '').split(',').slice(0, 2).join(' · ')} · ID {p.id}</div>
              <div style={{ fontWeight: 900, lineHeight: 1.2 }}>{p.name}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                {p.moved > 0
                  ? <span style={{ background: C.goodBg, color: C.good, borderRadius: 8, padding: '3px 8px', fontWeight: 900, fontSize: 12 }}>▲ {p.moved.toLocaleString('es-CO')} uds movidas</span>
                  : <span style={{ background: C.tint, color: C.muted, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>{days < 2 && !demo ? 'Movimiento: desde la 2.ª foto' : 'Sin movimiento'}</span>}
                <span style={{ background: C.tint, color: C.inkSoft, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>{p.suppliers} {p.suppliers === 1 ? 'proveedor' : 'proveedores'}</span>
                {p.price_changes > 0 && <span style={{ background: C.warnBg, color: C.gold, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>Cambió de precio</span>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6, fontSize: 12.5 }}>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Proveedor</div><strong>{cop(p.sale_price)}</strong></div>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Sugerido</div><strong>{cop(p.suggested_price)}</strong></div>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Stock</div><strong>{p.stock.toLocaleString('es-CO')}</strong></div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 10 }}>
                <a href={p.ads_url} target="_blank" rel="noopener noreferrer" style={{ ...btn('ghost'), padding: '8px 12px', fontSize: 12.5 }}><ExternalLink size={13} /> Anuncios en Meta</a>
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(String(p.id)); setCopied(p.id); window.setTimeout(() => setCopied(null), 1200); }} style={{ ...btn('soft'), padding: '8px 10px', fontSize: 12.5 }}>
                  <Copy size={13} /> {copied === p.id ? 'Copiado' : 'ID'}
                </button>
                <button type="button" title="Calcular precio" onClick={() => setCalcFor(calcFor === p.id ? null : p.id)} style={{ ...btn(calcFor === p.id ? 'gold' : 'soft'), padding: '8px 10px' }}><Calculator size={14} /></button>
                <button type="button" title="Guardar" onClick={() => toggleSave(p)} style={{ ...btn('soft'), padding: '8px 10px' }}><Star size={14} color={C.gold} fill={saved.some((x) => x.id === p.id) ? C.gold : 'none'} /></button>
              </div>
              {calcFor === p.id && <PriceCalc cost={p.sale_price} suggested={p.suggested_price} />}
            </div>
          </article>
        ))}
      </div>
      {data && data.items.length === 0 && <div style={{ ...card, color: C.muted }}>{days ? 'No hay productos con esos filtros.' : 'La primera foto del catálogo se está tomando. Vuelve en unos minutos.'}</div>}
    </div>
  );
}

function PriceCalc({ cost, suggested }: { cost: number; suggested: number }) {
  const [price, setPrice] = useState(String(Math.round(suggested || cost * 2)));
  const [freight, setFreight] = useState('15000');
  const [cpa, setCpa] = useState('18000');
  const [eff, setEff] = useState('58');
  const n = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const e = Math.min(100, Math.max(1, n(eff))) / 100;
  const perDelivered = n(price) - cost - n(freight);
  const expected = e * perDelivered - (1 - e) * n(freight) * 1.05 - n(cpa);
  const breakEven = perDelivered + n(freight) * 1.05 > 0 ? Math.min(100, ((n(cpa) + n(freight) * 1.05) / (perDelivered + n(freight) * 1.05)) * 100) : 100;
  const field = (label: string, v: string, set: (x: string) => void) => (
    <label style={{ display: 'grid', gap: 3, fontSize: 10.5, fontWeight: 900, color: C.muted, textTransform: 'uppercase' }}>{label}
      <input value={v} onChange={(ev) => set(ev.target.value.replace(/\D/g, ''))} style={{ padding: '7px 8px', borderRadius: 8, border: `1px solid ${C.line}`, background: C.bg, color: C.ink, fontWeight: 800, fontSize: 13 }} />
    </label>
  );
  return (
    <div className="dp-rise" style={{ marginTop: 10, padding: 12, borderRadius: 12, background: C.creamSoft, border: `1px solid ${C.line}`, display: 'grid', gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {field('Precio de venta', price, setPrice)}{field('Flete', freight, setFreight)}{field('CPA (pauta por pedido)', cpa, setCpa)}{field('Efectividad %', eff, setEff)}
      </div>
      <div style={{ fontSize: 13, color: C.inkSoft }}>Si se entrega ganas <strong style={{ color: C.ink }}>${Math.round(perDelivered).toLocaleString('es-CO')}</strong>; si se devuelve pierdes el flete de ida y vuelta.</div>
      <div style={{ fontSize: 15, fontWeight: 900, color: expected >= 0 ? C.good : C.bad }}>Ganancia esperada por pedido: ${Math.round(expected).toLocaleString('es-CO')}</div>
      <div style={{ fontSize: 12.5, color: C.muted }}>Necesitas entregar al menos el {Math.ceil(breakEven)} % de los pedidos para no perder.</div>
    </div>
  );
}
