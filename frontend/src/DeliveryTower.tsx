import React, { useEffect, useState } from 'react';
import { Bot, Check, Copy, Download, ExternalLink, PackageCheck, RefreshCw, Truck } from 'lucide-react';

const INK = '#0F172A';
const ORANGE = '#FF6B00';
const card: React.CSSProperties = { background: '#FFFFFF', border: `3px solid ${INK}`, borderRadius: 20, padding: 22, boxShadow: `6px 6px 0px ${INK}` };
const btn = (bg: string, color = INK): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 14px', borderRadius: 14, border: `2.5px solid ${INK}`,
  background: bg, color, fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: `3px 3px 0px ${INK}`,
});
const cop = (n?: number | null) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const pct = (n?: number | null) => (n === null || n === undefined ? '—' : `${n.toLocaleString('es-CO')}%`);

type Tower = {
  mode: string;
  claude_api?: boolean;
  claude_handoff?: string | null;
  warning?: string | null;
  kpis: null | {
    orders: number; delivered: number; returned: number; rate: number | null;
    last30: { delivered: number; returned: number; rate: number | null; open: number };
    prev30: { delivered: number; returned: number; rate: number | null };
    rescue_count: number; rescue_value_cop: number;
    rescue_by_status?: Record<string, number>; as_of?: string;
  };
  rescue: Array<{ order_id: string; status_label: string; city: string; carrier: string; total: number; age: number; priority: number; action: string; whatsapp_message: string; contacted?: boolean }>;
  carriers: Array<{ carrier: string; delivered: number; returned: number; rate: number | null }>;
  recommendations: Array<{ city: string; use: string; instead_of: string; best_rate: number; current_rate: number; gap_pts: number; sample: string; extra_delivered_estimate: number }>;
  projection: null | { at_risk: number; rate_if_none: number; rate_if_half: number; rate_if_all: number; extra_delivered_half: number; gain_pts_half: number };
  impact: null | {
    since: string | null; tracked: number;
    all: { delivered: number; returned: number; open: number; rate: number | null };
    contacted: { delivered: number; returned: number; open: number; rate: number | null };
    not_contacted: { delivered: number; returned: number; open: number; rate: number | null };
  };
};

// Markdown mínimo para el plan de Claude: negritas y listas.
function PlanText({ text }: { text: string }) {
  const inline = (line: string) => line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <React.Fragment key={i}>{part}</React.Fragment>);
  return (
    <div style={{ display: 'grid', gap: 6, fontSize: 14, lineHeight: 1.55 }}>
      {text.split('\n').filter((l) => l.trim()).map((raw, i) => {
        const line = raw.replace(/^#+\s*/, '');
        const bullet = /^\s*([-*•]|\d+[.)])\s+/.exec(line);
        const heading = /^#+\s/.test(raw) || /^\*\*[^*]+\*\*:?$/.test(line.trim());
        return (
          <div key={i} style={{ paddingLeft: bullet ? 14 : 0, fontWeight: heading ? 900 : 500, marginTop: heading ? 6 : 0 }}>
            {bullet ? <>{/\d/.test(bullet[1]) ? `${bullet[1]} ` : '• '}{inline(line.slice(bullet[0].length))}</> : inline(line)}
          </div>
        );
      })}
    </div>
  );
}

export default function DeliveryTower({ demo }: { demo: boolean }) {
  const [tower, setTower] = useState<Tower | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<{ plan: string; model: string; generated_at: string } | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [copied, setCopied] = useState('');
  const [showHandoff, setShowHandoff] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await fetch(`/api/delivery-tower?demo=${demo}`);
      const d = await r.json();
      if (!r.ok) { setTower(null); setError(d.detail || 'No se pudo cargar la Torre de entregas.'); return; }
      setTower(d);
      if (!d.kpis) setError(d.warning || 'Dropi no devolvió pedidos para este periodo.');
    } catch {
      setError('No se pudo consultar Dropi. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { setPlan(null); setPlanError(''); void load(); }, [demo]);

  const askClaude = async () => {
    setPlanLoading(true);
    setPlanError('');
    try {
      const r = await fetch(`/api/delivery-tower/plan?demo=${demo}`);
      const d = await r.json();
      if (!r.ok) { setPlanError(d.detail || 'Claude no pudo armar el plan.'); return; }
      setPlan(d);
    } catch {
      setPlanError('No se pudo contactar a Claude.');
    } finally {
      setPlanLoading(false);
    }
  };

  const toggleContacted = async (orderId: string, contacted: boolean) => {
    if (demo || !tower) return;
    const r = await fetch('/api/delivery-tower/contacted', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: orderId, contacted }),
    }).catch(() => null);
    if (r?.ok) setTower({ ...tower, rescue: tower.rescue.map((i) => (i.order_id === orderId ? { ...i, contacted } : i)) });
  };

  const copy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(id);
    window.setTimeout(() => setCopied(''), 1500);
  };

  const k = tower?.kpis;
  const p = tower?.projection;
  const trend = k && k.last30.rate !== null && k.prev30.rate !== null ? Math.round((k.last30.rate - k.prev30.rate) * 10) / 10 : null;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>Torre de entregas</h2>
            <p style={{ margin: '4px 0 0', color: '#475569', fontSize: 13 }}>
              Pedidos que hoy se pueden salvar antes de volverse devolución, con datos leídos del MCP oficial de Dropi{k?.as_of ? ` (corte ${k.as_of}, hora de Colombia)` : ''}. {tower?.mode === 'demo' ? 'Modo demo: datos ficticios.' : 'Datos de compradores ocultos.'}
            </p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} style={btn('#FFFFFF')}>
            <RefreshCw size={15} /> {loading ? 'Leyendo Dropi…' : 'Actualizar'}
          </button>
        </div>
        {error && <p role="alert" style={{ color: '#B91C1C', fontWeight: 700, fontSize: 13 }}>{error}</p>}

        {k && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginTop: 16 }}>
            <Kpi label="Efectividad (90 días)" value={pct(k.rate)} sub={`${k.delivered} entregados · ${k.returned} devueltos`} />
            <Kpi label="Últimos 30 días" value={pct(k.last30.rate)} sub={trend === null ? 'Sin comparación' : `${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend)} pts vs. 30 días anteriores · ${k.last30.open} aún abiertos`} tone={trend !== null && trend < 0 ? '#FEE2E2' : '#DCFCE7'} />
            <Kpi label="En riesgo hoy" value={String(k.rescue_count)} sub={`${cop(k.rescue_value_cop)} en recaudo por salvar${k.rescue_by_status && Object.keys(k.rescue_by_status).length ? ` · ${Object.entries(k.rescue_by_status).map(([st, n]) => `${n} ${st.toLowerCase()}`).join(' · ')}` : ''}`} tone="#FEF3C7" />
            {p && <Kpi label="Si rescatas la mitad" value={`+${p.extra_delivered_half} entregados`} sub={`Últimos 30 días: ${pct(p.rate_if_none)} si no haces nada → ${pct(p.rate_if_half)} (todos: ${pct(p.rate_if_all)}). Estimación.`} tone="#E0F2FE" />}
          </div>
        )}
      </div>

      {k && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}><Bot size={20} /> Plan de hoy con tu Claude</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={!tower?.claude_handoff} onClick={() => tower?.claude_handoff && copy('handoff', tower.claude_handoff)} style={btn(ORANGE, '#FFFFFF')}>
                {copied === 'handoff' ? <Check size={15} /> : <Copy size={15} />} {copied === 'handoff' ? 'Copiado: pégalo en Claude' : 'Llévalo a tu Claude'}
              </button>
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" style={{ ...btn('#FFFFFF'), textDecoration: 'none' }}>
                <ExternalLink size={15} /> Abrir claude.ai
              </a>
              {tower?.claude_api && (
                <button type="button" onClick={() => void askClaude()} disabled={planLoading} style={btn('#FFFFFF')}>
                  {planLoading ? 'Claude está leyendo tus pedidos…' : plan ? 'Volver a generar aquí' : 'Generar aquí'}
                </button>
              )}
            </div>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#334155' }}>
            Copia el resumen de hoy con las instrucciones y pégalo en tu propio Claude: te devuelve el plan por urgencia, el WhatsApp para cada pedido según su novedad y transportadora, y la transportadora recomendada por ciudad.
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748B' }}>
            El texto lleva estados, ciudades, transportadoras, días, valores y números de pedido. Nunca nombres, teléfonos ni direcciones. Claude no crea pedidos ni envía mensajes: tú decides.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
            <a href="/api/skill/torre-de-entregas.zip" download style={{ ...btn('#FDE047'), textDecoration: 'none' }}><Download size={15} /> Skill «Torre de entregas» para Claude</a>
            <a href="/api/skill/prompt-torre-de-entregas.txt" download style={{ ...btn('#FFFFFF'), textDecoration: 'none' }}><Download size={15} /> Prompt para Claude con el conector de Dropi</a>
            <button type="button" onClick={() => setShowHandoff(!showHandoff)} disabled={!tower?.claude_handoff} style={{ ...btn('#FFFFFF'), boxShadow: 'none' }}>
              {showHandoff ? 'Ocultar texto' : 'Ver el texto que se copia'}
            </button>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748B' }}>
            Con la skill y el conector oficial de Dropi (mcp.dropi.co), tu Claude lee los pedidos por su cuenta, arma la Torre y lleva el registro de contactados.
          </p>
          {showHandoff && tower?.claude_handoff && (
            <pre style={{ marginTop: 12, maxHeight: 260, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 11, padding: 12, borderRadius: 12, background: '#F8FAFC', border: `2px solid ${INK}` }}>{tower.claude_handoff}</pre>
          )}
          {planError && <p role="alert" style={{ color: '#B91C1C', fontWeight: 700, fontSize: 13 }}>{planError}</p>}
          {plan && (
            <div style={{ marginTop: 12, padding: 16, borderRadius: 14, background: '#FFF8EE', border: `2px solid ${INK}` }}>
              <PlanText text={plan.plan} />
              <div style={{ marginTop: 10, fontSize: 11, color: '#64748B' }}>Generado por {plan.model} · {new Date(plan.generated_at).toLocaleString('es-CO')}</div>
            </div>
          )}
        </div>
      )}

      {tower && tower.rescue.length > 0 && (
        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}><PackageCheck size={20} /> Pedidos para rescatar hoy ({tower.rescue.length})</h3>
          <p style={{ margin: '6px 0 12px', fontSize: 12, color: '#64748B' }}>Ordenados por urgencia. Copia el mensaje, escríbele al cliente desde Dropi o tu WhatsApp y márcalo como contactado: así medimos cuántos se salvan.</p>
          <div style={{ display: 'grid', gap: 10 }}>
            {tower.rescue.map((item) => (
              <div key={item.order_id} style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1.1fr) minmax(220px, 2fr) auto', gap: 12, alignItems: 'center', padding: 12, borderRadius: 14, border: `2px solid ${INK}`, background: item.priority === 1 ? '#FFF1F2' : '#FFFBEB' }}>
                <div>
                  <div style={{ fontWeight: 900 }}>#{item.order_id}</div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: item.priority === 1 ? '#B91C1C' : '#92400E' }}>{item.status_label} · hace {item.age} días</div>
                  <div style={{ fontSize: 12, color: '#475569' }}>{item.city} · {item.carrier} · {cop(item.total)}</div>
                </div>
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 700 }}>{item.action}</div>
                  <div style={{ marginTop: 4, color: '#475569', fontStyle: 'italic' }}>“{item.whatsapp_message}”</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button type="button" onClick={() => copy(item.order_id, item.whatsapp_message)} style={btn('#4ADE80')}>
                    {copied === item.order_id ? <Check size={14} /> : <Copy size={14} />} {copied === item.order_id ? 'Copiado' : 'Copiar mensaje'}
                  </button>
                  {!demo && (
                    <label style={{ fontSize: 12, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                      <input type="checkbox" checked={Boolean(item.contacted)} onChange={(e) => void toggleContacted(item.order_id, e.target.checked)} /> Contactado
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tower && (tower.recommendations.length > 0 || tower.carriers.length > 0) && (
        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8 }}><Truck size={20} /> Transportadora que más entrega en cada ciudad</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginTop: 12 }}>
            {tower.recommendations.map((r) => (
              <div key={r.city} style={{ padding: 14, borderRadius: 14, border: `2px solid ${INK}`, background: '#F0FDF4' }}>
                <div style={{ fontSize: 12, fontWeight: 900, color: '#64748B' }}>{r.city}</div>
                <div style={{ fontWeight: 900, fontSize: 16, marginTop: 2 }}>Usa {r.use}: {pct(r.best_rate)}</div>
                <div style={{ fontSize: 13 }}>en vez de {r.instead_of}: {pct(r.current_rate)} (+{r.gap_pts} pts)</div>
                <div style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>Muestra: {r.sample} · ≈ +{r.extra_delivered_estimate} entregados con el mismo volumen</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {tower.carriers.map((c) => (
              <span key={c.carrier} style={{ fontSize: 12, fontWeight: 800, padding: '5px 10px', borderRadius: 999, border: `2px solid ${INK}`, background: '#FFF8EE' }}>
                {c.carrier}: {pct(c.rate)} ({c.delivered}/{c.delivered + c.returned})
              </span>
            ))}
          </div>
        </div>
      )}

      {tower?.impact && (
        <div style={card}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Medición de impacto {tower.mode === 'demo' ? '(ejemplo)' : ''}</h3>
          <p style={{ margin: '6px 0 12px', fontSize: 12, color: '#64748B' }}>
            {tower.mode === 'demo'
              ? 'Ejemplo de cómo se ve la medición. En la cuenta real se calcula con los pedidos que la Torre vigila.'
              : `Desde ${tower.impact.since}: ${tower.impact.tracked} pedidos en riesgo vigilados. Compara cómo terminan los contactados frente a los que no.`}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <Kpi label="Contactados" value={pct(tower.impact.contacted.rate)} sub={`${tower.impact.contacted.delivered} entregados · ${tower.impact.contacted.returned} devueltos · ${tower.impact.contacted.open} abiertos`} tone="#DCFCE7" />
            <Kpi label="Sin contactar" value={pct(tower.impact.not_contacted.rate)} sub={`${tower.impact.not_contacted.delivered} entregados · ${tower.impact.not_contacted.returned} devueltos · ${tower.impact.not_contacted.open} abiertos`} tone="#FEE2E2" />
            <Kpi label="Pedidos rescatados" value={String(tower.impact.all.delivered)} sub="Estaban en riesgo y terminaron entregados" tone="#E0F2FE" />
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, tone = '#FFF8EE' }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div style={{ padding: 14, borderRadius: 14, border: `2px solid ${INK}`, background: tone }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: '#475569', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, marginTop: 2 }}>{value}</div>
      <div style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>{sub}</div>
    </div>
  );
}
