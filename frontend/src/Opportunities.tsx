import React, { useEffect, useState } from 'react';
import { BarChart2, Calculator, Copy, ExternalLink, Search, Star, TrendingUp, X } from 'lucide-react';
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
  const [histFor, setHistFor] = useState<Item | null>(null);
  const [histData, setHistData] = useState<any>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [saved, setSaved] = useState<Item[]>(() => { try { return JSON.parse(localStorage.getItem('dp_saved_products') || '[]'); } catch { return []; } });
  const [onlySaved, setOnlySaved] = useState(false);
  const toggleSave = (p: Item) => {
    const next = saved.some((x) => x.id === p.id) ? saved.filter((x) => x.id !== p.id) : [...saved, p];
    setSaved(next); localStorage.setItem('dp_saved_products', JSON.stringify(next));
  };
  const openHistory = async (p: Item) => {
    setHistFor(p);
    setHistData(null);
    setHistLoading(true);
    try {
      const r = await fetch(`/api/catalog/products/${p.id}/history?demo=${demo}&days=30`);
      if (r.ok) setHistData(await r.json());
    } finally {
      setHistLoading(false);
    }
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
                  ? <button type="button" onClick={() => void openHistory(p)} title="Ver estadísticas históricas" style={{ border: 'none', cursor: 'pointer', background: C.goodBg, color: C.good, borderRadius: 8, padding: '3px 8px', fontWeight: 900, fontSize: 12 }}>▲ {p.moved.toLocaleString('es-CO')} uds movidas</button>
                  : <span style={{ background: C.tint, color: C.muted, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>{days < 2 && !demo ? 'Movimiento: desde la 2.ª foto' : 'Sin movimiento'}</span>}
                <span style={{ background: C.tint, color: C.inkSoft, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>{p.suppliers} {p.suppliers === 1 ? 'proveedor' : 'proveedores'}</span>
                {p.price_changes > 0 && <button type="button" onClick={() => void openHistory(p)} title="Ver cambios de precio" style={{ border: 'none', cursor: 'pointer', background: C.warnBg, color: C.gold, borderRadius: 8, padding: '3px 8px', fontWeight: 800, fontSize: 12 }}>Cambió de precio</button>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 6, fontSize: 12.5 }}>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Proveedor</div><strong>{cop(p.sale_price)}</strong></div>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Sugerido</div><strong>{cop(p.suggested_price)}</strong></div>
                <div><div style={{ color: C.muted, fontWeight: 800 }}>Stock</div><strong>{p.stock.toLocaleString('es-CO')}</strong></div>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 10, flexWrap: 'wrap' }}>
                <a href={p.ads_url} target="_blank" rel="noopener noreferrer" style={{ ...btn('ghost'), padding: '8px 10px', fontSize: 12 }}><ExternalLink size={13} /> Ads</a>
                <button type="button" title="Estadísticas históricas de stock y precio" onClick={() => void openHistory(p)} style={{ ...btn('soft'), padding: '8px 10px', fontSize: 12 }}>
                  <BarChart2 size={13} /> Historial
                </button>
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(String(p.id)); setCopied(p.id); window.setTimeout(() => setCopied(null), 1200); }} style={{ ...btn('soft'), padding: '8px 10px', fontSize: 12 }}>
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
      {histFor && (
        <HistoryModal
          product={histFor}
          data={histData}
          loading={histLoading}
          onClose={() => { setHistFor(null); setHistData(null); }}
        />
      )}
    </div>
  );
}

function HistoryModal({ product, data, loading, onClose }: { product: Item; data: any; loading: boolean; onClose: () => void }) {
  const sum = data?.summary;
  const series: Array<{ day: string; stock: number; sale_price: number; stock_delta: number; moved: number; restocked: number; price_delta: number }> = data?.series || [];
  const alts: Array<{ id: number; name: string; supplier_id: number | null; sale_price: number; stock: number }> = data?.alternatives || [];
  const maxStock = Math.max(1, ...series.map((s) => s.stock));

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.72)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} className="dp-rise" style={{ ...card, maxWidth: 820, width: '100%', maxHeight: '88vh', overflowY: 'auto', display: 'grid', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span style={eyebrow()}>Estadísticas históricas · ID {product.id}</span>
            <h3 style={{ ...h1, fontSize: 22, marginTop: 8 }}>{product.name}</h3>
          </div>
          <button type="button" onClick={onClose} style={{ ...btn('soft'), padding: 8 }} aria-label="Cerrar"><X size={16} /></button>
        </div>

        {loading && <div style={{ color: C.muted, fontWeight: 800 }}>Cargando historial de fotos diarias…</div>}

        {!loading && sum && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: C.muted }}>VENDIDAS ({sum.days}d)</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: C.good, marginTop: 4 }}>{Number(sum.total_moved || 0).toLocaleString('es-CO')} uds</div>
                <div style={{ fontSize: 12, color: C.inkSoft }}>{sum.avg_daily_moved} uds/día</div>
              </div>
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: C.muted }}>REPOSICIONES</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: C.ink, marginTop: 4 }}>+{Number(sum.total_restocked || 0).toLocaleString('es-CO')} uds</div>
                <div style={{ fontSize: 12, color: C.inkSoft }}>entradas de stock</div>
              </div>
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: C.muted }}>PRECIO PROVEEDOR</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: sum.price_changes > 0 ? C.gold : C.ink, marginTop: 4 }}>
                  {sum.min_price === sum.max_price ? cop(sum.min_price) : `${cop(sum.min_price)} – ${cop(sum.max_price)}`}
                </div>
                <div style={{ fontSize: 12, color: C.inkSoft }}>{sum.price_changes} {sum.price_changes === 1 ? 'cambio' : 'cambios'}</div>
              </div>
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: C.muted }}>RANGO DE STOCK</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: C.ink, marginTop: 4 }}>
                  {Number(sum.min_stock || 0).toLocaleString('es-CO')} – {Number(sum.max_stock || 0).toLocaleString('es-CO')}
                </div>
                <div style={{ fontSize: 12, color: C.inkSoft }}>Actual: {product.stock.toLocaleString('es-CO')}</div>
              </div>
            </div>

            {series.length > 0 && (
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 900, color: C.muted, marginBottom: 10, textTransform: 'uppercase' }}>Evolución diaria del stock</div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110 }}>
                  {series.map((s) => {
                    const hPct = Math.max(6, Math.round((s.stock / maxStock) * 100));
                    const barColor = s.moved > 0 ? C.good : s.restocked > 0 ? C.gold : C.brand;
                    return (
                      <div key={s.day} title={`${s.day}: ${s.stock} uds · ${cop(s.sale_price)}`} style={{ flex: 1, minWidth: 16, display: 'grid', justifyItems: 'center', gap: 4 }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: C.inkSoft }}>{s.stock}</div>
                        <div style={{ width: '100%', maxWidth: 34, height: `${hPct}%`, minHeight: 8, borderRadius: 6, background: barColor }} />
                        <div style={{ fontSize: 10, color: C.muted }}>{s.day.slice(5)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: C.muted, borderBottom: `1px solid ${C.line}` }}>
                    <th style={{ padding: '8px 6px' }}>Fecha</th>
                    <th style={{ padding: '8px 6px' }}>Stock</th>
                    <th style={{ padding: '8px 6px' }}>Cambio stock</th>
                    <th style={{ padding: '8px 6px' }}>Precio proveedor</th>
                    <th style={{ padding: '8px 6px' }}>Cambio precio</th>
                  </tr>
                </thead>
                <tbody>
                  {[...series].reverse().map((s) => (
                    <tr key={s.day} style={{ borderBottom: `1px solid ${C.line}` }}>
                      <td style={{ padding: '8px 6px', fontWeight: 800 }}>{s.day}</td>
                      <td style={{ padding: '8px 6px' }}>{s.stock.toLocaleString('es-CO')}</td>
                      <td style={{ padding: '8px 6px', fontWeight: 800, color: s.moved > 0 ? C.good : s.restocked > 0 ? C.gold : C.muted }}>
                        {s.moved > 0 ? `▼ -${s.moved.toLocaleString('es-CO')} vendidas` : s.restocked > 0 ? `▲ +${s.restocked.toLocaleString('es-CO')} reposición` : '—'}
                      </td>
                      <td style={{ padding: '8px 6px', fontWeight: 800 }}>{cop(s.sale_price)}</td>
                      <td style={{ padding: '8px 6px', fontWeight: 800, color: s.price_delta > 0 ? C.bad : s.price_delta < 0 ? C.good : C.muted }}>
                        {s.price_delta > 0 ? `+${cop(s.price_delta)}` : s.price_delta < 0 ? `-${cop(Math.abs(s.price_delta))}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {alts.length > 0 && (
              <div style={{ background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 900, color: C.muted, marginBottom: 8, textTransform: 'uppercase' }}>Otros proveedores del mismo producto ({alts.length})</div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {alts.map((a) => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, padding: '6px 8px', borderRadius: 8, background: C.bg }}>
                      <span>ID <strong>{a.id}</strong> · {a.name}</span>
                      <span><strong>{cop(a.sale_price)}</strong> · Stock {Number(a.stock || 0).toLocaleString('es-CO')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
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
