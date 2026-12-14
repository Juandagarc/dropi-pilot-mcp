import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { C, card, btn, eyebrow, h1, muted, shadowStrong } from './theme';
import Pili, { Live } from './Pili';

const cop = (n?: number | null) => `$${Math.round(n || 0).toLocaleString('es-CO')}`;
const pct = (n?: number | null) => (n === null || n === undefined ? '—' : `${n.toLocaleString('es-CO')}%`);
const dec = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fecha = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return m && d ? `${d} ${MESES[m - 1]}` : iso; };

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

export default function DeliveryTower({ demo, canMark = false }: { demo: boolean; canMark?: boolean }) {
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
    if (demo || !canMark || !tower) return;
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
  const statusChips = k?.rescue_by_status ? Object.entries(k.rescue_by_status).sort((a, b) => b[1] - a[1]) : [];
  const nice = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Héroe: lo único que hay que entender en 3 segundos */}
      <section data-tour="hero" className="dp-rise" style={{ background: `radial-gradient(120% 140% at 0% 0%, ${C.brandLight} 0%, ${C.brand} 45%, ${C.brandDark} 100%)`, color: '#FFFFFF', borderRadius: 20, padding: '30px 32px', boxShadow: shadowStrong, position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span style={eyebrow('rgba(26,12,4,0.35)', '#FFFFFF')}>Torre de entregas</span>
              {k?.as_of && <span style={eyebrow('rgba(255,255,255,0.18)', '#FFFFFF')}>Corte {fecha(k.as_of)}</span>}
              {tower?.mode === 'demo' && <span style={eyebrow('#1A0C04', C.gold)}>Datos ficticios</span>}
            </div>
            {k ? (
              <>
                <h2 style={{ ...h1, fontSize: 'clamp(34px, 5vw, 54px)', marginTop: 16 }}>
                  Hoy puedes salvar<br />{k.rescue_count} {k.rescue_count === 1 ? 'pedido' : 'pedidos'}
                </h2>
                <p style={{ margin: '12px 0 0', fontSize: 17, fontWeight: 700, color: 'rgba(255,255,255,0.92)' }}>
                  {cop(k.rescue_value_cop)} en recaudo que se devuelve si nadie actúa.
                </p>
              </>
            ) : (
              <h2 style={{ ...h1, fontSize: 38, marginTop: 16 }}>{loading ? 'Leyendo tus pedidos en Dropi…' : 'Torre de entregas'}</h2>
            )}
            {statusChips.length > 0 && (
              <div data-tour="chips" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
                {statusChips.map(([st, n]) => (
                  <span key={st} style={{ background: 'rgba(26,12,4,0.22)', border: '1px solid rgba(255,255,255,0.25)', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 800 }}>
                    {n} {nice(st)}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gap: 10, justifyItems: 'end', alignContent: 'start' }}>
            <div className="dp-bob" style={{ marginBottom: -6 }}><Pili size={92} mood={k && k.rescue_count > 0 ? 'pensando' : 'orgulloso'} /></div>
            <button data-tour="claude" type="button" disabled={!tower?.claude_handoff} onClick={() => tower?.claude_handoff && copy('handoff', tower.claude_handoff)} style={{ ...btn('ghost'), background: '#1A0C04', color: '#FFFFFF', border: 'none', fontSize: 15, padding: '14px 22px' }}>
              {copied === 'handoff' ? <Check size={17} /> : <Live kind="twinkle"><Sparkles size={17} color={C.gold} /></Live>} {copied === 'handoff' ? 'Copiado: pégalo en Claude' : 'Llévalo a tu Claude'}
            </button>
            <button type="button" onClick={() => void load()} disabled={loading} style={{ ...btn('ghost'), background: 'transparent', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.45)', padding: '8px 14px', fontSize: 13 }}>
              <Live kind={loading ? 'spin' : 'none'}><RefreshCw size={14} /></Live> {loading ? 'Leyendo Dropi…' : 'Actualizar'}
            </button>
          </div>
        </div>
        {error && <p role="alert" style={{ margin: '14px 0 0', fontWeight: 800, background: 'rgba(26,12,4,0.35)', padding: '8px 12px', borderRadius: 12 }}>{error}</p>}
      </section>

      {k && (
        <div data-tour="kpis" className="dp-rise" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <Kpi label="Efectividad · 90 días" value={pct(k.rate)} sub={`${k.delivered} entregados · ${k.returned} devueltos`} />
          <Kpi label="Últimos 30 días" value={pct(k.last30.rate)} sub={trend === null ? `${k.last30.open} aún abiertos` : `${trend >= 0 ? '▲' : '▼'} ${dec(Math.abs(trend))} pts vs. mes anterior`} accent={trend !== null && trend < 0 ? C.bad : C.good} />
          {p && <Kpi label="Si rescatas la mitad" value={`+${p.extra_delivered_half}`} unit="entregados" sub={`${pct(p.rate_if_none)} → ${pct(p.rate_if_half)} en 30 días`} accent={C.good} />}
        </div>
      )}

      {tower && tower.rescue.length > 0 && (
        <section data-tour="rescue" className="dp-rise" style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <h3 style={{ ...h1, fontSize: 24 }}>Pedidos para rescatar</h3>
            <span style={muted}>Por urgencia · copia el mensaje y márcalo al contactar</span>
          </div>
          <div style={{ display: 'grid', marginTop: 14 }}>
            {tower.rescue.map((item, i) => {
              const urgent = item.priority === 1;
              return (
                <div key={item.order_id} className="dp-row" title={item.whatsapp_message} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 1fr) minmax(200px, 1.6fr) auto', gap: 14, alignItems: 'center', padding: '14px 4px', borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={urgent ? 'dp-live-dot' : undefined} style={{ width: 9, height: 9, borderRadius: 99, background: urgent ? C.brand : C.gold, flex: 'none' }} />
                      <span style={{ fontWeight: 900, fontSize: 16 }}>#{item.order_id}</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: urgent ? C.brandDark : C.muted, marginTop: 3, marginLeft: 17 }}>
                      {nice(item.status_label)} · {item.age} {item.age === 1 ? 'día' : 'días'}
                    </div>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{item.action}</div>
                    <div style={{ ...muted, fontSize: 12.5, marginTop: 2 }}>{nice(item.city)} · {nice(item.carrier)} · {cop(item.total)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button data-tour={i === 0 ? 'whatsapp' : undefined} type="button" onClick={() => copy(item.order_id, item.whatsapp_message)} style={{ ...btn(copied === item.order_id ? 'dark' : 'soft'), padding: '9px 14px', fontSize: 13 }}>
                      {copied === item.order_id ? <Check size={14} /> : <Live kind="none"><Copy size={14} /></Live>} {copied === item.order_id ? 'Copiado' : 'WhatsApp'}
                    </button>
                    {!demo && canMark && (
                      <label style={{ ...btn(item.contacted ? 'dark' : 'ghost'), padding: '9px 14px', fontSize: 13 }}>
                        <input type="checkbox" checked={Boolean(item.contacted)} onChange={(e) => void toggleContacted(item.order_id, e.target.checked)} style={{ accentColor: C.brand, margin: 0 }} />
                        {item.contacted ? 'Contactado' : 'Contactar'}
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tower && (tower.recommendations.length > 0 || tower.impact) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          {tower.recommendations.length > 0 && (
            <section data-tour="carrier" style={card}>
              <span style={eyebrow()}>Transportadora por ciudad</span>
              <h3 style={{ ...h1, fontSize: 22, marginTop: 10 }}>Quién entrega más, según tus pedidos</h3>
              <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
                {tower.recommendations.slice(0, 3).map((r) => (
                  <div key={r.city} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, background: C.creamSoft, border: `1px solid ${C.line}` }}>
                    <div>
                      <div style={{ fontWeight: 900 }}>{nice(r.city)}: usa {nice(r.use)}</div>
                      <div style={{ ...muted, fontSize: 12.5 }}>{pct(r.best_rate)} vs. {pct(r.current_rate)} con {nice(r.instead_of)} · muestra {r.sample}</div>
                    </div>
                    <span style={{ fontWeight: 900, color: C.good, fontSize: 18, whiteSpace: 'nowrap' }}>+{dec(r.gap_pts)} pts</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {tower.impact && (
            <section data-tour="impact" style={card}>
              <span style={eyebrow()}>Medición de impacto{tower.mode === 'demo' ? ' · ejemplo' : ''}</span>
              <h3 style={{ ...h1, fontSize: 22, marginTop: 10 }}>¿Cuántos se salvan si les escribes?</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
                <Mini label="Contactados" value={pct(tower.impact.contacted.rate)} sub={`${tower.impact.contacted.delivered} entregados`} color={C.good} bg={C.goodBg} />
                <Mini label="Sin contactar" value={pct(tower.impact.not_contacted.rate)} sub={`${tower.impact.not_contacted.delivered} entregados`} color={C.bad} bg={C.badBg} />
              </div>
              <p style={{ ...muted, fontSize: 12.5, margin: '10px 0 0' }}>
                {tower.mode === 'demo' ? 'Así se ve la medición en la cuenta real.' : !tower.impact.since ? 'Aún no hay pedidos vigilados.' : `Desde ${tower.impact.since} · ${tower.impact.tracked} pedidos vigilados · ${tower.impact.all.delivered} rescatados.`}
              </p>
            </section>
          )}
        </div>
      )}

      {k && <DailySummary demo={demo} />}

      {k && (
        <section data-tour="skill" style={{ ...card, background: `linear-gradient(135deg, ${C.creamSoft}, ${C.card})` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ flex: '1 1 380px' }}>
              <span style={eyebrow()}>Con tu propio Claude</span>
              <h3 style={{ ...h1, fontSize: 22, marginTop: 10 }}>El plan del día y el WhatsApp de cada pedido</h3>
              <p style={{ ...muted, margin: '6px 0 0' }}>Instala la Skill con el conector oficial de Dropi, o copia el resumen. Nunca lleva nombres, teléfonos ni direcciones.</p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a href="/api/skill/torre-de-entregas.zip" download style={btn('primary')}><Live kind="bob"><Download size={15} /></Live> Skill para Claude</a>
              <a href="/api/skill/prompt-torre-de-entregas.txt" download style={btn('ghost')}><Download size={15} /> Prompt</a>
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" style={btn('ghost')}><ExternalLink size={15} /> claude.ai</a>
              {tower?.claude_api && (
                <button type="button" onClick={() => void askClaude()} disabled={planLoading} style={btn('dark')}>
                  {planLoading ? 'Claude está leyendo…' : plan ? 'Volver a generar' : 'Generar aquí'}
                </button>
              )}
            </div>
          </div>
          <button type="button" onClick={() => setShowHandoff(!showHandoff)} disabled={!tower?.claude_handoff} style={{ background: 'none', border: 'none', padding: 0, marginTop: 12, color: C.brandLight, fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
            {showHandoff ? 'Ocultar el texto que se copia' : 'Ver el texto que se copia'}
          </button>
          {showHandoff && tower?.claude_handoff && (
            <pre style={{ marginTop: 10, maxHeight: 260, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 11.5, padding: 14, borderRadius: 10, background: C.bg, border: `1px solid ${C.line}`, fontFamily: 'ui-monospace, Menlo, monospace' }}>{tower.claude_handoff}</pre>
          )}
          {planError && <p role="alert" style={{ color: C.bad, fontWeight: 800, fontSize: 13 }}>{planError}</p>}
          {plan && (
            <div style={{ marginTop: 12, padding: 18, borderRadius: 12, background: C.bg, border: `1px solid ${C.line}` }}>
              <PlanText text={plan.plan} />
              <div style={{ marginTop: 10, fontSize: 11, color: C.muted }}>Generado por {plan.model} · {new Date(plan.generated_at).toLocaleString('es-CO')}</div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value, unit, sub, accent = C.inkSoft }: { label: string; value: string; unit?: string; sub: string; accent?: string }) {
  return (
    <div style={{ ...card, padding: '18px 20px' }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
        <span style={{ fontSize: 36, fontWeight: 900, letterSpacing: '-0.02em' }}>{value}</span>
        {unit && <span style={{ fontWeight: 800, color: C.inkSoft }}>{unit}</span>}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, color: accent, marginTop: 2 }}>{sub}</div>
    </div>
  );
}

function Mini({ label, value, sub, color, bg }: { label: string; value: string; sub: string; color: string; bg: string }) {
  return (
    <div style={{ background: bg, borderRadius: 12, padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 900, color, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 900, color: C.ink }}>{value}</div>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: C.inkSoft }}>{sub}</div>
    </div>
  );
}

function DailySummary({ demo }: { demo: boolean }) {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try { const d = await (await fetch(`/api/daily-summary?demo=${demo}`)).json(); setText(d.text || ''); } finally { setLoading(false); }
  };
  return (
    <section data-tour="summary" style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 380px' }}>
          <span style={eyebrow()}>Rutina de cada mañana</span>
          <h3 style={{ ...h1, fontSize: 22, marginTop: 10 }}>El resumen del día, listo para tu WhatsApp</h3>
          <p style={{ ...muted, margin: '6px 0 0' }}>Pedidos para salvar, qué sale hoy y qué se frena, y alertas de stock y precio en un solo mensaje.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => void load()} disabled={loading} style={btn('ghost')}>{loading ? 'Armando…' : text ? 'Actualizar' : 'Ver el resumen de hoy'}</button>
          <button type="button" disabled={!text} onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1500); }} style={btn('primary')}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </div>
      {text && <pre style={{ marginTop: 12, whiteSpace: 'pre-wrap', fontSize: 13.5, padding: 14, borderRadius: 12, background: C.bg, border: `1px solid ${C.line}`, fontFamily: 'inherit', lineHeight: 1.5 }}>{text}</pre>}
      <p style={{ ...muted, fontSize: 12.5, margin: '10px 0 0' }}>
        Para que llegue solo cada mañana: en claude.ai entra a <strong>Programadas</strong>, crea una tarea diaria a las 8:00 a. m. y escribe «/torre-de-entregas Arma mi torre de entregas de hoy». Tu Claude lo arma con el conector de Dropi.
      </p>
    </section>
  );
}
