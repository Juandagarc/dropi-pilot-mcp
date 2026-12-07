import React, { useEffect, useState } from 'react';
import { BookOpen, Lock, Package, ShieldCheck, TrendingUp, Unlock } from 'lucide-react';

type Tab = 'pilar1' | 'pilar2' | 'pilar3' | 'pilar4' | 'pilar5';

interface PreDispatchItem {
  order_id: string;
  status: string;
  city: string;
  carrier: string;
  phone_masked: string;
  total: number;
  fingerprint: { buyer_type: string; risk_label: string; delivery_probability: number; return_probability: number };
  city_delivery_rate: number;
  semaphore: 'RED' | 'YELLOW' | 'GREEN';
  recommendation: string;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('pilar2');
  const [readOnlyLock, setReadOnlyLock] = useState(true);
  const [demoMode, setDemoMode] = useState(true);
  const [token, setToken] = useState('');
  const [connected, setConnected] = useState(false);

  const [preDispatch, setPreDispatch] = useState<PreDispatchItem[]>([]);
  const [phoneInput, setPhoneInput] = useState('3124840195');
  const [phoneResult, setPhoneResult] = useState<any>(null);
  const [pnl, setPnl] = useState<any>(null);
  const [adSpend, setAdSpend] = useState('2850000');
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [untilDate, setUntilDate] = useState('2026-12-07');
  const [stock, setStock] = useState<any[]>([]);
  const [comboQty, setComboQty] = useState(3);
  const [comboPrice, setComboPrice] = useState(279900);
  const [comboCost, setComboCost] = useState(108000);
  const [swaggerTool, setSwaggerTool] = useState('list_orders');
  const [swaggerArgs, setSwaggerArgs] = useState('{\n  "from": "2026-12-01",\n  "until": "2026-12-07",\n  "start": 0,\n  "result_number": 20\n}');
  const [swaggerOut, setSwaggerOut] = useState<string>('');

  const loadAll = (isDemo: boolean) => {
    const q = `demo=${isDemo}`;
    fetch(`/api/pilar2/pre-dispatch?${q}`).then((r) => r.json()).then((d) => setPreDispatch(d.items || [])).catch(() => {});
    fetch(`/api/pilar3/pnl?${q}&from_date=${fromDate}&until_date=${untilDate}&ad_spend=${Number(adSpend) || 0}`)
      .then((r) => r.json()).then((d) => setPnl(d.pnl || null)).catch(() => {});
    fetch(`/api/pilar4/stock-combos?${q}`).then((r) => r.json()).then((d) => setStock(d.items || [])).catch(() => {});
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const verifier = sessionStorage.getItem('dropi_pkce_verifier');
    const cid = sessionStorage.getItem('dropi_client_id');
    if (code && verifier && cid) {
      sessionStorage.removeItem('dropi_pkce_verifier');
      sessionStorage.removeItem('dropi_client_id');
      window.history.replaceState({}, '', window.location.pathname);
      fetch('/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: verifier, redirect_uri: `${window.location.origin}/`, client_id: cid }),
      })
        .then((r) => {
          if (r.ok) {
            setConnected(true);
            setDemoMode(false);
            loadAll(false);
          }
        })
        .catch(() => {});
    } else {
      loadAll(demoMode);
    }
  }, [demoMode]);

  const loginWithDropi = async () => {
    const redirectUri = `${window.location.origin}/`;
    const res = await fetch(`/api/auth/pkce-url?redirect_uri=${encodeURIComponent(redirectUri)}`);
    const data = await res.json();
    if (data.code_verifier && data.authorize_url && data.client_id) {
      sessionStorage.setItem('dropi_pkce_verifier', data.code_verifier);
      sessionStorage.setItem('dropi_client_id', data.client_id);
      window.location.href = data.authorize_url;
    }
  };

  const toggleLock = async () => {
    const next = !readOnlyLock;
    setReadOnlyLock(next);
    await fetch('/api/security/read-only', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    }).catch(() => {});
  };

  const connectToken = async () => {
    const res = await fetch('/api/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: token }),
    });
    if (res.ok) {
      setConnected(true);
      setDemoMode(false);
    }
  };

  const checkPhone = async () => {
    const res = await fetch('/api/pilar2/check-phone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phoneInput }),
    });
    setPhoneResult(await res.json());
  };

  const card: React.CSSProperties = { background: '#111827', border: '1px solid #1f2937', borderRadius: 14, padding: 20 };
  const pill = (sem: string): React.CSSProperties => ({
    padding: '3px 10px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    background: sem === 'RED' ? '#7f1d1d' : sem === 'YELLOW' ? '#78350f' : '#14532d',
    color: sem === 'RED' ? '#fca5a5' : sem === 'YELLOW' ? '#fde68a' : '#86efac',
  });

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 18px 60px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 22 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>DropiPilot MCP</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#94a3b8' }}>
            Copiloto Operativo, Antifraude y Financiero Open-Source para Dropi MCP (Hackatón 2026)
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={loginWithDropi}
            style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: connected ? '#16a34a' : '#f97316', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 12 }}
          >
            {connected ? 'Dropi MCP Conectado ✓' : 'Iniciar sesión con Dropi MCP'}
          </button>
          <button
            type="button"
            onClick={() => setDemoMode(!demoMode)}
            style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #334155', background: demoMode ? '#1d4ed8' : '#1e293b', color: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}
          >
            {demoMode ? 'Modo Demo Activo' : 'Modo Cuenta Real'}
          </button>
          <button
            type="button"
            onClick={toggleLock}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1px solid #334155', background: readOnlyLock ? '#065f46' : '#991b1b', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 12 }}
          >
            {readOnlyLock ? <Lock size={14} /> : <Unlock size={14} />}
            {readOnlyLock ? 'Read-Only Lock: ON (create_order bloqueado)' : 'Read-Only Lock: OFF'}
          </button>
        </div>
      </header>

      <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        {[
          ['pilar1', '1. Seguridad & OAuth2', ShieldCheck],
          ['pilar2', '2. Semáforo Pre-Despacho', ShieldCheck],
          ['pilar3', '3. P&L Real Post-Devolución', TrendingUp],
          ['pilar4', '4. Stock & Combos', Package],
          ['pilar5', '5. Swagger & Guías', BookOpen],
        ].map(([id, label, Icon]: any) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 10,
              border: '1px solid #1f2937', cursor: 'pointer', fontSize: 13, fontWeight: 600,
              background: tab === id ? '#2563eb' : '#111827', color: tab === id ? '#fff' : '#cbd5e1',
            }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {tab === 'pilar1' && (
        <div style={card}>
          <h2 style={{ marginTop: 0 }}>Pilar 1 · Conexión Segura OAuth2 PKCE + Escudo `create_order`</h2>
          <p style={{ color: '#94a3b8', fontSize: 14 }}>
            Conecta tu cuenta oficial de <code>https://mcp.dropi.co/mcp</code>. El interruptor <strong>Read-Only Lock</strong> impide crear envíos reales accidentalmente.
          </p>
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={loginWithDropi} style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#f97316', color: '#fff', fontWeight: 700, cursor: 'pointer', marginRight: 10 }}>
              {connected ? 'Dropi MCP Conectado ✓' : 'Iniciar sesión con Dropi (OAuth2 PKCE)'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Pega tu Bearer Token OAuth2 de Dropi MCP..."
              style={{ flex: 1, minWidth: 260, padding: '10px 12px', borderRadius: 8, border: '1px solid #334155', background: '#0b1120', color: '#fff' }}
            />
            <button type="button" onClick={connectToken} style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              {connected ? 'Conectado ✓' : 'Conectar en Vivo'}
            </button>
          </div>
        </div>
      )}

      {tab === 'pilar2' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={card}>
            <h2 style={{ marginTop: 0 }}>Pilar 2 · Semáforo Pre-Despacho (Anti-Devoluciones)</h2>
            <p style={{ color: '#94a3b8', fontSize: 13 }}>
              Cruza en vivo <code>get_customer_fingerprint_profile</code> + tasa histórica por ciudad/transportadora antes de generar guía.
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <input
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Celular del comprador (ej. 3124840195)"
                style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid #334155', background: '#0b1120', color: '#fff', width: 240 }}
              />
              <button type="button" onClick={checkPhone} style={{ padding: '9px 16px', borderRadius: 8, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Consultar Huella
              </button>
            </div>
            {phoneResult && (
              <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: '#0b1120', border: '1px solid #1f2937', fontSize: 13 }}>
                <span style={pill(phoneResult.semaphore)}>{phoneResult.semaphore}</span>{' '}
                <strong>{phoneResult.phone}</strong> — {phoneResult.recommendation}
              </div>
            )}
          </div>

          <div style={card}>
            <h3 style={{ marginTop: 0 }}>Órdenes recientes evaluadas</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #1f2937', color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: 8 }}>Pedido</th>
                    <th style={{ padding: 8 }}>Ciudad · Transp.</th>
                    <th style={{ padding: 8 }}>Huella Dropi</th>
                    <th style={{ padding: 8 }}>Semáforo</th>
                    <th style={{ padding: 8 }}>Acción Recomendada</th>
                  </tr>
                </thead>
                <tbody>
                  {preDispatch.map((it) => (
                    <tr key={it.order_id} style={{ borderBottom: '1px solid #1f2937' }}>
                      <td style={{ padding: 8, fontWeight: 700 }}>#{it.order_id} ({it.status})</td>
                      <td style={{ padding: 8 }}>{it.city} · {it.carrier}</td>
                      <td style={{ padding: 8 }}>Entrega {it.fingerprint.delivery_probability}% / Dev {it.fingerprint.return_probability}%</td>
                      <td style={{ padding: 8 }}><span style={pill(it.semaphore)}>{it.semaphore}</span></td>
                      <td style={{ padding: 8, color: '#cbd5e1' }}>{it.recommendation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'pilar3' && pnl && (
        <div style={card}>
          <h2 style={{ marginTop: 0 }}>Pilar 3 · P&L Real Post-Devolución ({pnl.period})</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 14 }}>
            <div style={{ padding: 14, borderRadius: 10, background: '#0b1120' }}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Efectividad Real</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#4ade80' }}>{pnl.effectiveness_pct}%</div>
            </div>
            <div style={{ padding: 14, borderRadius: 10, background: '#0b1120' }}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Utilidad Neta Real</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#60a5fa' }}>${pnl.net_profit_cop.toLocaleString()} COP</div>
            </div>
            <div style={{ padding: 14, borderRadius: 10, background: '#0b1120' }}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>ROAS en Meta Ads</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{pnl.roas_ads}x</div>
            </div>
            <div style={{ padding: 14, borderRadius: 10, background: '#0b1120' }}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Margen Neto Real</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{pnl.real_net_margin_pct}%</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'pilar4' && (
        <div style={card}>
          <h2 style={{ marginTop: 0 }}>Pilar 4 · Radar de Stock y Combos Rentables</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #1f2937', color: '#94a3b8', textAlign: 'left' }}>
                <th style={{ padding: 8 }}>Producto</th>
                <th style={{ padding: 8 }}>Stock</th>
                <th style={{ padding: 8 }}>Velocidad/día</th>
                <th style={{ padding: 8 }}>Días restantes</th>
                <th style={{ padding: 8 }}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.id} style={{ borderBottom: '1px solid #1f2937' }}>
                  <td style={{ padding: 8, fontWeight: 700 }}>{s.name}</td>
                  <td style={{ padding: 8 }}>{s.stock}</td>
                  <td style={{ padding: 8 }}>{s.daily_velocity}</td>
                  <td style={{ padding: 8 }}>{s.days_left} días</td>
                  <td style={{ padding: 8 }}><span style={pill(s.status === 'CRITICAL' ? 'RED' : s.status === 'LOW_STOCK' ? 'YELLOW' : 'GREEN')}>{s.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'pilar5' && (
        <div style={card}>
          <h2 style={{ marginTop: 0 }}>Pilar 5 · Dev Hub Swagger Live & Guías Interactivas</h2>
          <p style={{ color: '#94a3b8', fontSize: 13 }}>
            Endpoint oficial: <code>https://mcp.dropi.co/mcp</code> · Protocolo: <code>MCP Streamable HTTP (2025-03-26)</code> · 11 herramientas + 4 recursos <code>dropi://</code> + prompt <code>analyze_sales</code>.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
            <select
              value={swaggerTool}
              onChange={(e) => setSwaggerTool(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #334155', background: '#0b1120', color: '#fff', fontWeight: 600 }}
            >
              {['list_orders', 'get_order', 'get_customer_fingerprint_profile', 'quote_shipping', 'search_cities', 'list_products', 'list_carriers', 'list_departments', 'list_statuses', 'list_categories', 'create_order'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await fetch('/api/swagger/call', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: swaggerTool, arguments: JSON.parse(swaggerArgs || '{}') }),
                  });
                  const data = await res.json();
                  setSwaggerOut(res.ok ? (data.raw || JSON.stringify(data, null, 2)) : `Error ${res.status}: ${data.detail || JSON.stringify(data)}`);
                } catch (err: any) {
                  setSwaggerOut(String(err));
                }
              }}
              style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              Ejecutar en Vivo
            </button>
          </div>
          <textarea
            value={swaggerArgs}
            onChange={(e) => setSwaggerArgs(e.target.value)}
            rows={5}
            style={{ width: '100%', marginTop: 10, background: '#020617', padding: 12, borderRadius: 10, border: '1px solid #1f2937', color: '#e2e8f0', fontFamily: 'monospace', fontSize: 12 }}
          />
          {swaggerOut && (
            <pre style={{ marginTop: 10, background: '#020617', padding: 14, borderRadius: 10, overflowX: 'auto', fontSize: 12, color: '#86efac', maxHeight: 280 }}>
              {swaggerOut}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
