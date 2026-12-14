import React, { useEffect, useState } from 'react';
import { PackageSearch, RefreshCw } from 'lucide-react';
import { C, card, btn, eyebrow, h1, muted } from './theme';
import { Live } from './Pili';

type Prod = {
  product_id: number; name: string; units_30: number; units_7: number; orders: number; per_day: number; stock: number | null;
  days_left: number | null; sale_price: number | null; prev_price: number | null; suggested_price: number | null; image_url: string;
  in_catalog: boolean; alternatives: Array<{ id: number; name: string; sale_price: number; stock: number }>; alerts: string[];
};
type Data = { mode: string; warning?: string | null; history_days: number; products: Prod[]; sync: { running: boolean; done: number; pending: number } };

const cop = (n?: number | null) => (n == null ? '—' : `$${Math.round(n).toLocaleString('es-CO')}`);
const dec = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });

export default function MyProducts({ demo }: { demo: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try { setData(await (await fetch(`/api/my-products?demo=${demo}`)).json()); } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [demo]);
  useEffect(() => {
    if (!data?.sync?.running && !(data?.sync?.pending)) return;
    const t = window.setTimeout(() => void load(), 15000);
    return () => window.clearTimeout(t);
  }, [data]);

  const alerts = (data?.products || []).filter((p) => p.alerts.length).length;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section data-tour="myproducts" className="dp-rise" style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <span style={eyebrow()}>Tus productos · últimos 30 días</span>
            <h2 style={{ ...h1, fontSize: 30, marginTop: 10 }}>Que no se te acabe ni te suban el precio</h2>
            <p style={{ ...muted, margin: '6px 0 0', maxWidth: 720 }}>
              Lo que vendes cruzado con la foto diaria del catálogo de Dropi: cuántos días de stock le quedan al proveedor, si te subió el precio y si otro proveedor tiene el mismo producto más barato.
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} style={{ ...btn('ghost'), padding: '8px 14px', fontSize: 13 }}>
            <Live kind={loading ? 'spin' : 'none'}><RefreshCw size={14} /></Live> Actualizar
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <span style={eyebrow(C.tint, C.ink)}>{(data?.products || []).length} productos vendidos</span>
          <span style={eyebrow(alerts ? C.badBg : C.goodBg, alerts ? C.bad : C.good)}>{alerts} con alerta</span>
          <span style={eyebrow(C.tint, C.muted)}>Historial de precios: {data?.history_days || 0} {data?.history_days === 1 ? 'día' : 'días'}</span>
          {data?.sync?.running && <span style={eyebrow(C.goodBg, C.good)}>Leyendo tus pedidos… {data.sync.done}/{data.sync.pending}</span>}
        </div>
        {data?.warning && data.mode !== 'demo' && <p style={{ ...muted, marginTop: 10 }}>{data.warning}</p>}
      </section>

      <div style={{ display: 'grid', gap: 12 }}>
        {(data?.products || []).map((p) => {
          const low = p.alerts.includes('stock');
          const up = p.alerts.includes('subio');
          const cheaper = p.alerts.includes('mas_barato');
          return (
            <article key={p.product_id} className="dp-row" style={{ ...card, padding: '16px 18px', display: 'grid', gridTemplateColumns: 'minmax(220px,1.4fr) repeat(3, minmax(120px,0.7fr)) minmax(240px,1.4fr)', gap: 14, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div style={{ width: 52, height: 52, borderRadius: 10, background: C.creamSoft, overflow: 'hidden', display: 'grid', placeItems: 'center', flex: 'none' }}>
                  {p.image_url ? <img src={p.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <PackageSearch size={22} color={C.muted} />}
                </div>
                <div>
                  <div style={{ fontWeight: 900, lineHeight: 1.2 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>ID {p.product_id} · {p.orders} pedidos</div>
                </div>
              </div>
              <Metric label="Vendes" value={`${dec(p.per_day)}/día`} sub={`${p.units_7} esta semana`} />
              <Metric label="Stock proveedor" value={p.stock == null ? '—' : p.stock.toLocaleString('es-CO')} sub={p.days_left == null ? (p.in_catalog ? 'sin ventas' : 'aún no está en la foto') : `${dec(p.days_left)} días`} color={low ? C.bad : C.ink} />
              <Metric label="Precio proveedor" value={cop(p.sale_price)} sub={up && p.prev_price ? `antes ${cop(p.prev_price)}` : 'sin cambios'} color={up ? C.bad : C.ink} />
              <div style={{ display: 'grid', gap: 6 }}>
                {low && <Alert color={C.bad} bg={C.badBg} text={`Se acaba en ${dec(p.days_left || 0)} días: consigue stock o baja la pauta antes de vender sin producto.`} />}
                {up && <Alert color={C.gold} bg={C.warnBg} text={`Te subió ${cop((p.sale_price || 0) - (p.prev_price || 0))}: revisa tu margen o negocia.`} />}
                {cheaper && <Alert color={C.good} bg={C.goodBg} text={`Otro proveedor lo tiene a ${cop(p.alternatives[0].sale_price)} (ID ${p.alternatives[0].id}, ${p.alternatives[0].stock} uds).`} />}
                {!p.alerts.length && <span style={{ ...muted, fontSize: 13 }}>Todo en orden.</span>}
              </div>
            </article>
          );
        })}
        {data && !data.products.length && <div style={{ ...card, color: C.muted }}>{data.sync?.running || data.sync?.pending ? 'Leyendo los productos de tus pedidos en Dropi… vuelve en unos minutos.' : 'No hay ventas en los últimos 30 días.'}</div>}
      </div>
    </div>
  );
}

function Metric({ label, value, sub, color = C.ink }: { label: string; value: string; sub: string; color?: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 900, color }}>{value}</div>
      <div style={{ fontSize: 12, color: C.inkSoft, fontWeight: 700 }}>{sub}</div>
    </div>
  );
}

function Alert({ text, color, bg }: { text: string; color: string; bg: string }) {
  return <div style={{ background: bg, color, borderRadius: 10, padding: '7px 10px', fontSize: 12.5, fontWeight: 800, lineHeight: 1.35 }}>{text}</div>;
}
