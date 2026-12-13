import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BookOpen, Bot, Check, ClipboardList, Copy, Lock, Map as MapIcon, Package, Rocket, ShieldCheck, TrendingUp, Truck, Volume2 } from 'lucide-react';
const MapExplorer = lazy(() => import('./MapExplorer'));
const DeliveryTower = lazy(() => import('./DeliveryTower'));

type Tab = 'tower' | 'pilar0' | 'orders' | 'freight-map' | 'pilar1' | 'pilar2' | 'pilar3' | 'pilar4' | 'pilar5';

interface PreDispatchItem {
  order_id: string;
  status: string;
  city: string;
  carrier: string;
  phone_masked: string;
  total: number;
  fingerprint: { buyer_type: string; risk_label: string; delivery_probability: number | null; return_probability: number | null; has_history?: boolean };
  semaphore: 'RED' | 'YELLOW' | 'GREEN' | 'UNKNOWN';
  recommendation: string;
}

const INK = '#0F172A';
const DROPI_ORANGE = '#FF6B00';

const formatShipmentDate = (value?: string | null) => {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Bogota',
  }).format(date);
};

const shipmentSourceLabel = (source?: string) => ({
  dropi_mcp: 'Dropi MCP',
  dropipilot: 'Observado con Dropi MCP',
  dropi_webhook: 'Webhook Dropi',
  dropi_api: 'API Dropi',
  dropi_web: 'Panel Dropi',
  dropi_csv: 'Archivo Dropi',
  shopify: 'Shopify',
}[source || ''] || source || 'Fuente registrada');

const isoLocalDate = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const daysAgoIso = (days: number) => {
  const value = new Date();
  value.setDate(value.getDate() - days);
  return isoLocalDate(value);
};

const monthStartIso = () => {
  const now = new Date();
  return isoLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
};

const cartoonCard: React.CSSProperties = {
  background: '#FFFFFF',
  border: `3px solid ${INK}`,
  borderRadius: 20,
  padding: 22,
  boxShadow: `6px 6px 0px ${INK}`,
  overflow: 'hidden',
};

const cartoonBtn = (bg: string, color = '#FFFFFF'): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  padding: '10px 16px',
  borderRadius: 14,
  border: `2.5px solid ${INK}`,
  background: bg,
  color,
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
  boxShadow: `3px 3px 0px ${INK}`,
});

const pill = (sem: string): React.CSSProperties => ({
  display: 'inline-block',
  padding: '4px 11px',
  borderRadius: 999,
  border: `2px solid ${INK}`,
  fontSize: 12,
  fontWeight: 800,
  background: sem === 'RED' ? '#FECACA' : sem === 'YELLOW' ? '#FDE68A' : sem === 'GREEN' ? '#BBF7D0' : '#E2E8F0',
  color: INK,
});

const semaphoreLabel = (sem: string) => ({
  RED: 'Riesgo alto', YELLOW: 'Confirmar antes de enviar', GREEN: 'Riesgo histórico bajo', UNKNOWN: 'Sin historial',
} as Record<string, string>)[sem] || 'Sin historial';

const cop = (value: number | null | undefined) => typeof value === 'number'
  ? `$${Math.round(value).toLocaleString('es-CO')} COP` : '—';

const productImageUrl = (product: any): string => {
  const values = [
    product?.image_url, product?.imageUrl, product?.image, product?.thumbnail_url, product?.thumbnail,
    product?.cover, product?.photo, product?.foto, product?.picture, product?.img,
    ...(Array.isArray(product?.images) ? product.images : []),
    ...(Array.isArray(product?.gallery) ? product.gallery : []),
  ];
  for (const value of values) {
    const url = typeof value === 'string' ? value : value && typeof value === 'object'
      ? value.url || value.urlS3 || value.image_url || value.src || '' : '';
    if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) return url.trim();
  }
  return '';
};

function ProductImage({ product, alt, size = 40, imageStyle = {} }: {
  product: any; alt: string; size?: number; imageStyle?: React.CSSProperties;
}) {
  const [failed, setFailed] = useState(false);
  const src = productImageUrl(product);
  if (!src || failed) return <Package size={size} color="#94A3B8" aria-label="Imagen no disponible" />;
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} style={imageStyle} />;
}

const TOOL_DEFAULTS: Record<string, string> = {
  list_orders: '{\n  "from": "2026-12-01",\n  "until": "2026-12-07",\n  "start": 0,\n  "result_number": 20\n}',
  get_order: '{\n  "id": "99758305"\n}',
  get_customer_fingerprint_profile: '{\n  "phone": "3000000000"\n}',
  quote_shipping: '{\n  "city_id": 11001,\n  "with_collection": true,\n  "products": [{ "id": 123456, "quantity": 1 }]\n}',
  search_cities: '{\n  "name": "Medellín"\n}',
  list_products: '{}',
  list_carriers: '{}',
  list_departments: '{}',
  list_statuses: '{}',
  list_categories: '{}',
};

export default function App() {
  const [tab, setTab] = useState<Tab>('tower');
  const [showLanding, setShowLanding] = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotRes, setCopilotRes] = useState<{ answer: string; trace: any[]; total_ms: number } | null>(null);
  const [copiedClaude, setCopiedClaude] = useState(false);
  const [leaksData, setLeaksData] = useState<{ total_at_risk_cop: number; leaks: any[] } | null>(null);
  const [resolvedLeaks, setResolvedLeaks] = useState<Record<string, boolean>>({});
  const [speaking, setSpeaking] = useState(false);
  const [copiedMeta, setCopiedMeta] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [exchanging, setExchanging] = useState(false);
  const [token, setToken] = useState('');
  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [showAccess, setShowAccess] = useState(false);
  const [accessKey, setAccessKey] = useState('');
  const [accessError, setAccessError] = useState('');

  const [preDispatch, setPreDispatch] = useState<PreDispatchItem[]>([]);
  const [preDispatchMode, setPreDispatchMode] = useState('loading');
  const [preDispatchWarning, setPreDispatchWarning] = useState('');
  const [preDispatchLoading, setPreDispatchLoading] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneResult, setPhoneResult] = useState<any>(null);
  const [phoneError, setPhoneError] = useState('');
  const [phoneLoading, setPhoneLoading] = useState(false);

  const [pnl, setPnl] = useState<any>(null);
  const [pnlMode, setPnlMode] = useState('loading');
  const [pnlWarning, setPnlWarning] = useState('');
  const [pnlLoading, setPnlLoading] = useState(false);
  const [fromDate, setFromDate] = useState(() => monthStartIso());
  const [untilDate, setUntilDate] = useState(() => isoLocalDate(new Date()));
  const [adSpend, setAdSpend] = useState('0');
  const [productCostPct, setProductCostPct] = useState('36');
  const [deliveryShipping, setDeliveryShipping] = useState('18000');
  const [returnShipping, setReturnShipping] = useState('19000');

  const [stock, setStock] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [catalogMeta, setCatalogMeta] = useState<any>(null);
  const [prodQuery, setProdQuery] = useState('');
  const [prodById, setProdById] = useState(false);
  const [searchingProds, setSearchingProds] = useState(false);
  const [comboPrice, setComboPrice] = useState(279900);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [selectedImgIdx, setSelectedImgIdx] = useState(0);
  const [prodCat, setProdCat] = useState('');
  const [prodMinPrice, setProdMinPrice] = useState('');
  const [prodMaxPrice, setProdMaxPrice] = useState('');
  const [prodOnlyStock, setProdOnlyStock] = useState(false);
  const [comboCost, setComboCost] = useState(108000);
  const [comboShip, setComboShip] = useState(18000);
  const [comboRetPct, setComboRetPct] = useState(15);
  const [calcCpa, setCalcCpa] = useState(15000);
  const [calcMarginPct, setCalcMarginPct] = useState(25);

  const [swaggerTool, setSwaggerTool] = useState('list_orders');
  const [swaggerArgs, setSwaggerArgs] = useState(TOOL_DEFAULTS.list_orders);
  const [swaggerOut, setSwaggerOut] = useState('');
  const [swaggerViewRaw, setSwaggerViewRaw] = useState(false);
  const [copied, setCopied] = useState(false);

  const [orders, setOrders] = useState<any[]>([]);
  const [ordersFromDate, setOrdersFromDate] = useState(() => daysAgoIso(179));
  const [ordersUntilDate, setOrdersUntilDate] = useState(() => isoLocalDate(new Date()));
  const [ordersPreset, setOrdersPreset] = useState<number | null>(180);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersInfo, setOrdersInfo] = useState<any>(null);
  const [ordersError, setOrdersError] = useState('');
  const ordersRequestId = useRef(0);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('TODOS');
  const [selectedOrder, setSelectedOrder] = useState<{ order_id: string; raw: string; order?: any } | null>(null);
  const [showRawOrder, setShowRawOrder] = useState(false);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [whUrl, setWhUrl] = useState('');
  const [whStatus, setWhStatus] = useState('');
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadPnl = async (isDemo: boolean) => {
    const params = new URLSearchParams({
      demo: String(isDemo), from_date: fromDate, until_date: untilDate,
      ad_spend: String(Number(adSpend) || 0), product_cost_pct: String(Number(productCostPct) || 0),
      delivery_shipping_cop: String(Number(deliveryShipping) || 0), return_shipping_cop: String(Number(returnShipping) || 0),
    });
    setPnlLoading(true);
    setPnlWarning('');
    try {
      const response = await fetch(`/api/pilar3/pnl?${params}`);
      const data = await response.json();
      setPnl(data.pnl || null);
      setPnlMode(data.mode || 'error');
      setPnlWarning(!response.ok ? data.detail || 'No se pudo calcular el periodo.' : data.warning || '');
    } catch {
      setPnl(null);
      setPnlMode('error');
      setPnlWarning('No se pudo consultar Dropi. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setPnlLoading(false);
    }
  };

  const loadOrders = async (isDemo: boolean, from = ordersFromDate, until = ordersUntilDate) => {
    const requestId = ++ordersRequestId.current;
    const params = new URLSearchParams({ demo: String(isDemo), from_date: from, until_date: until });
    setOrdersLoading(true);
    setOrdersError('');
    try {
      const response = await fetch(`/api/orders?${params}`);
      const data = await response.json();
      if (requestId !== ordersRequestId.current) return;
      if (!response.ok) {
        setOrders([]);
        setOrdersInfo(data);
        setOrdersError(data.detail || 'No se pudieron cargar los pedidos.');
        return;
      }
      setOrders(data.items || []);
      setOrdersInfo(data);
      if (data.mode === 'disconnected' || data.mode === 'error' || data.mode === 'partial') {
        setOrdersError(data.warning || 'Dropi no pudo completar la lectura de pedidos.');
      } else if (data.mode === 'demo') {
        setOrdersError(data.warning || 'Se están mostrando pedidos de demostración.');
      }
    } catch {
      if (requestId === ordersRequestId.current) {
        setOrders([]);
        setOrdersError('No se pudo consultar Dropi. Revisa la conexión e inténtalo de nuevo.');
      }
    } finally {
      if (requestId === ordersRequestId.current) setOrdersLoading(false);
    }
  };

  const loadAll = (isDemo: boolean) => {
    const q = `demo=${isDemo}`;
    fetch(`/api/audit/leaks?${q}`).then((r) => r.json()).then((d) => setLeaksData(d)).catch(() => {});
    void loadOrders(isDemo);
    fetch('/api/webhooks').then((r) => r.json()).then((d) => setWebhooks(d.webhooks || [])).catch(() => {});
    setPreDispatchLoading(true);
    setPreDispatchWarning('');
    fetch(`/api/pilar2/pre-dispatch?${q}`).then(async (r) => {
      const d = await r.json();
      setPreDispatch(d.items || []);
      setPreDispatchMode(d.mode || 'error');
      setPreDispatchWarning(!r.ok ? d.detail || 'No se pudieron cargar los pedidos.' : d.warning || '');
    }).catch(() => {
      setPreDispatch([]);
      setPreDispatchMode('error');
      setPreDispatchWarning('No se pudo consultar Dropi. Revisa la conexión e inténtalo de nuevo.');
    }).finally(() => setPreDispatchLoading(false));
    loadPnl(isDemo);
    fetch(`/api/pilar4/stock-combos?${q}`).then((r) => r.json()).then((d) => {
      setStock(d.items || []);
      setCategories(d.categories || []);
      setCatalogMeta(d);
      if (d.connection_revoked) {
        setConnected(false);
        setShowLanding(true);
        setDemoMode(false);
      }
    }).catch(() => {});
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
      setExchanging(true);
      fetch('/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: verifier, redirect_uri: `${window.location.origin}/`, client_id: cid }),
      })
        .then((r) => {
          if (r.ok) {
            setConnected(true);
            setDemoMode(false);
          } else {
            setShowLanding(true);
          }
        })
        .catch(() => setShowLanding(true))
        .finally(() => setExchanging(false));
    } else {
      fetch('/api/health')
        .then((r) => r.json())
        .then((h) => {
          setConnected(Boolean(h.connected));
          setAuthenticated(Boolean(h.authenticated));
          if (h.connected && h.authenticated) {
            setDemoMode(false);
          } else {
            setShowLanding(true);
          }
        })
        .catch(() => setShowLanding(true));
    }
  }, []);

  useEffect(() => {
    if (!exchanging) {
      loadAll(demoMode);
    }
  }, [demoMode]);

  const submitAccessKey = async () => {
    setAccessError('');
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: accessKey }),
    }).catch(() => null);
    if (res?.ok) {
      setAuthenticated(true);
      setShowAccess(false);
      setShowLanding(false);
      setAccessKey('');
      const h = await fetch('/api/health').then((r) => r.json()).catch(() => ({}));
      setConnected(Boolean(h.connected));
      setDemoMode(false);
    } else {
      const data = await res?.json().catch(() => ({}));
      setAccessError(data?.detail || 'No se pudo validar la clave.');
    }
  };

  const loginWithDropi = async () => {
    if (!authenticated) { setShowLanding(false); setShowAccess(true); return; }
    const redirectUri = `${window.location.origin}/`;
    const res = await fetch(`/api/auth/pkce-url?redirect_uri=${encodeURIComponent(redirectUri)}`);
    const data = await res.json();
    if (data.code_verifier && data.authorize_url && data.client_id) {
      sessionStorage.setItem('dropi_pkce_verifier', data.code_verifier);
      sessionStorage.setItem('dropi_client_id', data.client_id);
      window.location.href = data.authorize_url;
    }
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
    setPhoneLoading(true);
    setPhoneError('');
    setPhoneResult(null);
    try {
      const res = await fetch('/api/pilar2/check-phone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhoneError(data.detail || 'No se pudo consultar el historial.');
        return;
      }
      setPhoneResult(data);
    } catch {
      setPhoneError('No se pudo consultar Dropi. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setPhoneLoading(false);
    }
  };

  const redCount = preDispatch.filter((i) => i.semaphore === 'RED').length;
  const yellowCount = preDispatch.filter((i) => i.semaphore === 'YELLOW').length;
  const greenCount = preDispatch.filter((i) => i.semaphore === 'GREEN').length;
  const unknownCount = preDispatch.filter((i) => i.semaphore === 'UNKNOWN').length;

  const retFrac = comboRetPct / 100;
  const delFrac = Math.max(0.1, 1 - retFrac);
  const comboExpectedNet = Math.round(delFrac * (comboPrice - comboCost - comboShip - calcCpa) - retFrac * (comboShip * 1.05 + calcCpa));
  const comboBreakEvenRoas = comboExpectedNet > 0 ? (comboPrice / comboExpectedNet).toFixed(2) : '∞';
  const rawMinPrice = (comboCost + comboShip + (calcCpa / delFrac) + (retFrac / delFrac) * (comboShip * 1.05));
  const minPrice = Math.ceil(rawMinPrice / 1000) * 1000 - 100;
  const recPriceRaw = rawMinPrice / Math.max(0.15, 1 - calcMarginPct / 100);
  const recPrice = Math.ceil(recPriceRaw / 1000) * 1000 - 100;

  if (showLanding) {
    return (
      <div style={{ maxWidth: 680, margin: '60px auto', padding: '0 18px' }}>
        <div style={cartoonCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: DROPI_ORANGE, border: `3px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Rocket size={26} color="#FFFFFF" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900 }}>DropiPilot MCP</h1>
              <span style={{ fontSize: 12, fontWeight: 800, color: DROPI_ORANGE }}>HACKATÓN DROPI 2026 · OPEN SOURCE</span>
            </div>
          </div>
          <p style={{ fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
            Más pedidos <strong>entregados</strong>, menos devoluciones. DropiPilot lee tu cuenta con el <strong>MCP oficial de Dropi</strong>
            y Claude te dice qué hacer hoy para salvar los pedidos que se van a devolver.
          </p>
          <ul style={{ fontSize: 14, color: '#0F172A', lineHeight: 1.7, paddingLeft: 20, marginBottom: 20 }}>
            <li><strong>Torre de entregas:</strong> pedidos en oficina, con novedad o quietos, ordenados por urgencia y con el mensaje listo para el cliente.</li>
            <li><strong>Transportadora por ciudad:</strong> cuál entrega más en cada ciudad, según tus propios pedidos.</li>
            <li><strong>Antes de despachar:</strong> historial de entregas del comprador en Dropi antes de generar la guía.</li>
            <li><strong>Seguro:</strong> solo lectura, nunca crea pedidos y oculta los datos de tus compradores.</li>
          </ul>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" onClick={loginWithDropi} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
              Entrar a la Cuenta Real
            </button>
            <button type="button" onClick={() => { setShowLanding(false); setDemoMode(true); }} style={cartoonBtn('#FDE047', INK)}>
              Probar Modo Demo
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 18px 64px' }}>
      {/* Cartoon Dropi Header */}
      <header style={{
        background: DROPI_ORANGE,
        border: `3px solid ${INK}`,
        borderRadius: 24,
        padding: '20px 24px',
        boxShadow: `7px 7px 0px ${INK}`,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 24,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 52, height: 52, borderRadius: 16, background: '#FFFFFF',
            border: `3px solid ${INK}`, boxShadow: `3px 3px 0px ${INK}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Rocket size={28} color={DROPI_ORANGE} strokeWidth={2.6} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: '#FFFFFF', textShadow: `2px 2px 0px ${INK}` }}>
                DropiPilot MCP
              </h1>
              <span style={{ background: '#FDE047', color: INK, border: `2px solid ${INK}`, borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 900 }}>
                HACKATÓN 2026
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, fontWeight: 700, color: '#FFF7ED' }}>
              Más pedidos entregados con el MCP de Dropi y Claude
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowLanding(true)} style={cartoonBtn('#FFF8EE', INK)}>
            Bienvenida
          </button>
          <button type="button" onClick={loginWithDropi} style={cartoonBtn(connected ? '#22C55E' : '#FFFFFF', INK)}>
            {exchanging ? 'Conectando...' : connected ? 'Dropi Conectado ✓' : 'Conectar con Dropi MCP'}
          </button>
          <button type="button" onClick={() => { if (demoMode && !authenticated) { setShowAccess(true); return; } setDemoMode(!demoMode); }} style={cartoonBtn(demoMode ? '#38BDF8' : '#E2E8F0', INK)}>
            {demoMode ? 'Modo Demo' : 'Cuenta Real'}
          </button>
          <span title="DropiPilot solo consulta Dropi. Los pedidos los crea una persona en Dropi." style={{ ...cartoonBtn('#4ADE80', INK), cursor: 'default' }}>
            <Lock size={15} /> Solo lectura · no crea pedidos
          </span>
        </div>
      </header>

      {showAccess && (
        <form
          onSubmit={(e) => { e.preventDefault(); void submitAccessKey(); }}
          style={{ ...cartoonCard, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 18 }}
        >
          <Lock size={18} />
          <strong>Cuenta Real</strong>
          <span style={{ fontSize: 13, color: '#475569' }}>Solo el dueño de la tienda entra con su clave. El modo demo es público y usa datos ficticios.</span>
          <input type="password" autoFocus value={accessKey} onChange={(e) => setAccessKey(e.target.value)} placeholder="Clave de acceso" aria-label="Clave de acceso" style={{ padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, fontWeight: 700 }} />
          <button type="submit" disabled={!accessKey.trim()} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>Entrar</button>
          <button type="button" onClick={() => { setShowAccess(false); setAccessError(''); }} style={cartoonBtn('#FFFFFF', INK)}>Cancelar</button>
          {accessError && <span role="alert" style={{ color: '#B91C1C', fontSize: 13, fontWeight: 700 }}>{accessError}</span>}
        </form>
      )}

      {/* Cartoon Pill Tabs */}
      <nav style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 22 }}>
        {[
          ['tower', 'Torre de entregas', Truck],
          ['pilar2', 'Antes de despachar', ShieldCheck],
          ['orders', 'Pedidos', ClipboardList],
          ['freight-map', 'Mapa de fletes', MapIcon],
          ['pilar3', 'Rentabilidad', TrendingUp],
          ['pilar0', 'Copiloto', Bot],
          ['pilar4', 'Catálogo y combos', Package],
          ['pilar1', 'Webhooks', ShieldCheck],
          ['pilar5', 'Dev Hub MCP', BookOpen],
        ].map(([id, label, Icon]: any) => {
          const active = tab === id;
          if (showLanding) {
    return (
      <div style={{ maxWidth: 680, margin: '60px auto', padding: '0 18px' }}>
        <div style={cartoonCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: DROPI_ORANGE, border: `3px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Rocket size={26} color="#FFFFFF" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900 }}>DropiPilot MCP</h1>
              <span style={{ fontSize: 12, fontWeight: 800, color: DROPI_ORANGE }}>HACKATÓN DROPI 2026 · OPEN SOURCE</span>
            </div>
          </div>
          <p style={{ fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
            Más pedidos <strong>entregados</strong>, menos devoluciones. DropiPilot lee tu cuenta con el <strong>MCP oficial de Dropi</strong>
            y Claude te dice qué hacer hoy para salvar los pedidos que se van a devolver.
          </p>
          <ul style={{ fontSize: 14, color: '#0F172A', lineHeight: 1.7, paddingLeft: 20, marginBottom: 20 }}>
            <li><strong>Torre de entregas:</strong> pedidos en oficina, con novedad o quietos, ordenados por urgencia y con el mensaje listo para el cliente.</li>
            <li><strong>Transportadora por ciudad:</strong> cuál entrega más en cada ciudad, según tus propios pedidos.</li>
            <li><strong>Antes de despachar:</strong> historial de entregas del comprador en Dropi antes de generar la guía.</li>
            <li><strong>Seguro:</strong> solo lectura, nunca crea pedidos y oculta los datos de tus compradores.</li>
          </ul>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" onClick={loginWithDropi} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
              Entrar a la Cuenta Real
            </button>
            <button type="button" onClick={() => { setShowLanding(false); setDemoMode(true); }} style={cartoonBtn('#FDE047', INK)}>
              Probar Modo Demo
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                ...cartoonBtn(active ? '#FDE047' : '#FFFFFF', INK),
                transform: active ? 'translate(-1px, -1px)' : 'none',
              }}
            >
              <Icon size={16} strokeWidth={2.5} /> {label}
            </button>
          );
        })}
      </nav>

      {tab === 'tower' && <Suspense fallback={<div style={{ padding: 24, color: '#64748B' }}>Cargando Torre de entregas…</div>}><DeliveryTower demo={demoMode} /></Suspense>}

      {tab === 'freight-map' && <Suspense fallback={<div style={{ padding: 24, color: '#64748B' }}>Cargando mapa de fletes…</div>}><MapExplorer demo={demoMode} /></Suspense>}

      {tab === 'pilar0' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Copiloto IA en Vivo · MCP Firewall &amp; Super-Tools</h2>
              <button
                type="button"
                onClick={() => {
                  const cfg = JSON.stringify({ mcpServers: { 'dropi-pilot': { url: `${window.location.origin}/mcp` } } }, null, 2);
                  void navigator.clipboard?.writeText(cfg);
                  setCopiedClaude(true);
                  window.setTimeout(() => setCopiedClaude(false), 1800);
                }}
                style={cartoonBtn('#FDE047', INK)}
              >
                {copiedClaude ? <Check size={14} /> : <Copy size={14} />}
                {copiedClaude ? 'Config Copiada ✓' : 'Copiar claude_desktop_config.json'}
              </button>
            </div>
            <p style={{ color: '#475569', fontSize: 13, marginTop: 8 }}>
              Observa al agente ejecutar nuestras Super-Tools sobre Dropi MCP en tiempo real y frenar envíos riesgosos antes de perder el flete.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {[
                'Audita mis pedidos pendientes hoy',
                '¿Qué ciudad me está haciendo perder plata?',
                'Estima la rentabilidad de mis pedidos este año',
                'Revisa el historial del comprador 3000000000',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={async () => {
                    setCopilotPrompt(preset);
                    setCopilotLoading(true);
                    try {
                      const r = await fetch('/api/copilot/ask', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ prompt: preset }),
                      });
                      setCopilotRes(await r.json());
                    } finally {
                      setCopilotLoading(false);
                    }
                  }}
                  style={cartoonBtn('#FFF8EE', INK)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
              <input
                value={copilotPrompt}
                onChange={(e) => setCopilotPrompt(e.target.value)}
                placeholder="Pregúntale algo al Copiloto (ej. Revisa el comprador 3000000000)..."
                style={{ flex: 1, minWidth: 240, padding: '10px 14px', borderRadius: 12, border: `2.5px solid ${INK}`, background: '#FFF8EE', fontWeight: 600 }}
              />
              <button
                type="button"
                disabled={copilotLoading || !copilotPrompt.trim()}
                onClick={async () => {
                  setCopilotLoading(true);
                  try {
                    const r = await fetch('/api/copilot/ask', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ prompt: copilotPrompt }),
                    });
                    setCopilotRes(await r.json());
                  } finally {
                    setCopilotLoading(false);
                  }
                }}
                style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}
              >
                {copilotLoading ? 'Ejecutando MCP...' : 'Enviar al Copiloto'}
              </button>
            </div>
          </div>

          {copilotRes && (
            <div style={cartoonCard}>
              <div style={{ whiteSpace: 'pre-line', fontSize: 15, fontWeight: 700, lineHeight: 1.5 }}>{copilotRes.answer}</div>
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: `2px dashed #CBD5E1` }}>
                <div style={{ fontSize: 12, fontWeight: 900, marginBottom: 8 }}>
                  TRAZA MCP EN VIVO ({copilotRes.total_ms} ms)
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {copilotRes.trace?.map((t) => (
                    <div key={t.step} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 10, background: '#0F172A', color: '#F8FAFC', fontSize: 12 }}>
                      <span style={{ padding: '2px 8px', borderRadius: 999, fontWeight: 800, background: t.status === 'BLOCKED' ? '#EF4444' : '#22C55E', color: '#0F172A' }}>
                        {t.status}
                      </span>
                      <code style={{ color: '#FDE047', fontWeight: 700 }}>{t.tool}</code>
                      <span style={{ color: '#94A3B8' }}>({t.ms} ms)</span>
                      <span>{t.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Pedidos Contraentrega ({orders.length})</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#475569' }}>
                  Leídos con el MCP de Dropi · {ordersFromDate} → {ordersUntilDate} · {ordersInfo?.complete ? `${ordersInfo.pages_scanned || 0} páginas leídas completas desde Dropi` : 'lectura parcial o sin confirmar'}.
                </p>
              </div>
              <input
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Buscar por #pedido, cliente, celular o ciudad..."
                style={{ padding: '9px 14px', borderRadius: 12, border: `2.5px solid ${INK}`, background: '#FFF8EE', width: 290, maxWidth: '100%', fontWeight: 600 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap', marginTop: 14, padding: 12, border: `2px solid ${INK}`, borderRadius: 14, background: '#FFF8EE' }}>
              {[7, 30, 90, 180].map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={ordersLoading}
                  onClick={() => {
                    const until = isoLocalDate(new Date());
                    const from = daysAgoIso(days - 1);
                    setOrdersPreset(days);
                    setOrdersFromDate(from);
                    setOrdersUntilDate(until);
                    void loadOrders(demoMode, from, until);
                  }}
                  style={cartoonBtn(ordersPreset === days ? '#FDE047' : '#FFFFFF', INK)}
                >
                  {days} días
                </button>
              ))}
              <label style={{ display: 'grid', gap: 4, fontSize: 11, fontWeight: 800, color: '#334155' }}>
                Desde
                <input type="date" value={ordersFromDate} max={ordersUntilDate} onChange={(e) => { setOrdersPreset(null); setOrdersFromDate(e.target.value); }} style={{ padding: '8px 10px', borderRadius: 9, border: `2px solid ${INK}`, background: '#FFFFFF' }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 11, fontWeight: 800, color: '#334155' }}>
                Hasta
                <input type="date" value={ordersUntilDate} min={ordersFromDate} max={isoLocalDate(new Date())} onChange={(e) => { setOrdersPreset(null); setOrdersUntilDate(e.target.value); }} style={{ padding: '8px 10px', borderRadius: 9, border: `2px solid ${INK}`, background: '#FFFFFF' }} />
              </label>
              <button type="button" disabled={ordersLoading || !ordersFromDate || !ordersUntilDate} onClick={() => { setOrdersPreset(null); void loadOrders(demoMode); }} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
                {ordersLoading ? 'Cargando pedidos…' : 'Consultar rango'}
              </button>
            </div>

            {ordersError && (
              <div role="status" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, border: '2px solid #F59E0B', background: '#FFFBEB', color: '#78350F', fontWeight: 700, fontSize: 13 }}>
                {ordersError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              {['TODOS', 'PENDIENTE', 'EN REPARTO', 'NOVEDAD', 'ENTREGADO', 'DEVOLUCION'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  style={cartoonBtn(orderStatusFilter === st ? '#FDE047' : '#FFF8EE', INK)}
                >
                  {st}
                </button>
              ))}
            </div>

            <div style={{ overflowX: 'auto', marginTop: 16, maxHeight: 480, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `2.5px solid ${INK}`, textAlign: 'left' }}>
                    <th style={{ padding: 10 }}>Pedido</th>
                    <th style={{ padding: 10 }}>Estado</th>
                    <th style={{ padding: 10 }}>Cliente · Celular</th>
                    <th style={{ padding: 10 }}>Ciudad · Transp.</th>
                    <th style={{ padding: 10 }}>Recaudo</th>
                    <th style={{ padding: 10 }}>Guía</th>
                    <th style={{ padding: 10 }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {orders
                    .filter((o) => {
                      const st = String(o.status || '').toUpperCase();
                      if (orderStatusFilter !== 'TODOS' && !st.includes(orderStatusFilter)) return false;
                      const q = orderSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${o.order_id} ${o.customer_name} ${o.customer_phone} ${o.city} ${o.shipping_company}`.toLowerCase().includes(q);
                    })
                    .map((o) => {
                      const st = String(o.status || '').toUpperCase();
                      const sem = st.includes('DEVOLUCION') || st.includes('NOVEDAD') ? 'RED' : st === 'ENTREGADO' ? 'GREEN' : 'YELLOW';
                      if (showLanding) {
    return (
      <div style={{ maxWidth: 680, margin: '60px auto', padding: '0 18px' }}>
        <div style={cartoonCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: DROPI_ORANGE, border: `3px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Rocket size={26} color="#FFFFFF" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900 }}>DropiPilot MCP</h1>
              <span style={{ fontSize: 12, fontWeight: 800, color: DROPI_ORANGE }}>HACKATÓN DROPI 2026 · OPEN SOURCE</span>
            </div>
          </div>
          <p style={{ fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
            Más pedidos <strong>entregados</strong>, menos devoluciones. DropiPilot lee tu cuenta con el <strong>MCP oficial de Dropi</strong>
            y Claude te dice qué hacer hoy para salvar los pedidos que se van a devolver.
          </p>
          <ul style={{ fontSize: 14, color: '#0F172A', lineHeight: 1.7, paddingLeft: 20, marginBottom: 20 }}>
            <li><strong>Torre de entregas:</strong> pedidos en oficina, con novedad o quietos, ordenados por urgencia y con el mensaje listo para el cliente.</li>
            <li><strong>Transportadora por ciudad:</strong> cuál entrega más en cada ciudad, según tus propios pedidos.</li>
            <li><strong>Antes de despachar:</strong> historial de entregas del comprador en Dropi antes de generar la guía.</li>
            <li><strong>Seguro:</strong> solo lectura, nunca crea pedidos y oculta los datos de tus compradores.</li>
          </ul>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" onClick={loginWithDropi} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
              Entrar a la Cuenta Real
            </button>
            <button type="button" onClick={() => { setShowLanding(false); setDemoMode(true); }} style={cartoonBtn('#FDE047', INK)}>
              Probar Modo Demo
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
                        <tr key={o.order_id} style={{ borderBottom: '1.5px solid #E2E8F0' }}>
                          <td style={{ padding: 10, fontWeight: 800 }}>
                            #{o.order_id}
                            <div style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>{String(o.created_at || '').slice(0, 10)}</div>
                          </td>
                          <td style={{ padding: 10 }}><span style={pill(sem)}>{o.status}</span></td>
                          <td style={{ padding: 10 }}>
                            <div style={{ fontWeight: 700 }}>{o.customer_name || '—'}</div>
                            <div style={{ fontSize: 11, color: '#475569' }}>{o.customer_phone || '—'}</div>
                          </td>
                          <td style={{ padding: 10 }}>
                            <div>{o.city || '—'}</div>
                            <div style={{ fontSize: 11, color: '#64748B' }}>{o.shipping_company || '—'}</div>
                          </td>
                          <td style={{ padding: 10, fontWeight: 800 }}>
                            ${Number(o.total || 0).toLocaleString()}
                            <div style={{ fontSize: 10, color: '#64748B' }}>{o.rate_type || 'COD'}</div>
                          </td>
                          <td style={{ padding: 10, fontFamily: 'monospace', fontSize: 12 }}>{o.tracking_code || '—'}</td>
                          <td style={{ padding: 10 }}>
                            <button
                              type="button"
                              onClick={async () => {
                                setLoadingDetail(true);
                                setOrdersError('');
                                try {
                                  const r = await fetch(`/api/orders/${o.order_id}?demo=${demoMode}`);
                                  const data = await r.json();
                                  if (!r.ok) {
                                    setSelectedOrder(null);
                                    setOrdersError(data.detail || 'No se pudo leer el detalle del pedido en Dropi.');
                                    return;
                                  }
                                  const detail = data.order;
                                  const hasOrderData = detail && (
                                    detail.status || detail.created_at || detail.customer?.name ||
                                    detail.tracking_code || (Array.isArray(detail.items) && detail.items.length > 0) ||
                                    Number(detail.total) > 0
                                  );
                                  if (!hasOrderData) {
                                    setSelectedOrder(null);
                                    setOrdersError('Dropi no entregó los datos de este pedido. Inténtalo de nuevo y revisa el estado de conexión si continúa.');
                                    return;
                                  }
                                  setSelectedOrder(data);
                                } catch {
                                  setSelectedOrder(null);
                                  setOrdersError('No se pudo consultar el detalle en Dropi. Revisa la conexión e inténtalo de nuevo.');
                                } finally {
                                  setLoadingDetail(false);
                                }
                              }}
                              style={cartoonBtn('#38BDF8', INK)}
                            >
                              {loadingDetail ? '...' : 'Ver Detalle'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {selectedOrder && (
            <div style={cartoonCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>Pedido #{selectedOrder.order_id}</h3>
                  {selectedOrder.order?.status && <span style={pill(selectedOrder.order.status.includes('DEVOLUCION') || selectedOrder.order.status.includes('NOVEDAD') ? 'RED' : selectedOrder.order.status === 'ENTREGADO' ? 'GREEN' : 'YELLOW')}>{selectedOrder.order.status}</span>}
                  {selectedOrder.order?.tracking_code && (
                    <span style={{ fontFamily: 'monospace', fontSize: 12, background: '#FFF8EE', border: `2px solid ${INK}`, borderRadius: 8, padding: '3px 8px', fontWeight: 700 }}>
                      Guía: {selectedOrder.order.tracking_code}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => setSelectedOrder(null)} style={cartoonBtn('#FFFFFF', INK)}>Cerrar ✕</button>
              </div>

              {selectedOrder.order && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginTop: 14 }}>
                  <div style={{ padding: 14, borderRadius: 14, background: '#FFF8EE', border: `2px solid ${INK}` }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: '#64748B', marginBottom: 6 }}>CLIENTE Y ENTREGA</div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{selectedOrder.order.customer?.name || '—'}</div>
                    <div style={{ fontSize: 13, marginTop: 4 }}>📞 {selectedOrder.order.customer?.phone || '—'}</div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>📍 {selectedOrder.order.customer?.address || '—'}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>🏙️ {selectedOrder.order.customer?.city || '—'}</div>
                    <div style={{ fontSize: 11, color: '#64748B', marginTop: 8 }}>Datos del comprador ocultos. Para contactarlo, abre el pedido en Dropi.</div>
                  </div>

                  <div style={{ padding: 14, borderRadius: 14, background: '#FFF8EE', border: `2px solid ${INK}` }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: '#64748B', marginBottom: 6 }}>PRODUCTOS Y RECAUDO</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
                          <th style={{ padding: '4px 0' }}>Producto</th>
                          <th style={{ padding: '4px 6px' }}>Cant.</th>
                          <th style={{ padding: '4px 0', textAlign: 'right' }}>Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedOrder.order.items || []).map((it: any, idx: number) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #E2E8F0' }}>
                            <td style={{ padding: '6px 0', fontWeight: 700 }}>{it.product_name || 'Producto'}</td>
                            <td style={{ padding: '6px 6px' }}>{it.qty || 1}</td>
                            <td style={{ padding: '6px 0', textAlign: 'right', fontWeight: 700 }}>${Number(it.subtotal || it.unit_price || 0).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div style={{ marginTop: 10, textAlign: 'right', fontSize: 16, fontWeight: 900 }}>
                      Total: ${Number(selectedOrder.order.total || 0).toLocaleString()} {selectedOrder.order.currency || 'COP'}
                    </div>
                  </div>
                </div>
              )}

              {selectedOrder.order && (() => {
                const history = Array.isArray(selectedOrder.order.shipment_history)
                  ? selectedOrder.order.shipment_history
                  : [];
                const historyState = selectedOrder.order.shipment_history_state;
                return (
                  <section style={{ marginTop: 14, padding: 16, borderRadius: 14, background: '#F8FAFC', border: `2px solid ${INK}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 900, color: '#64748B' }}>SEGUIMIENTO DEL ENVÍO</div>
                        <div style={{ fontSize: 15, fontWeight: 900, marginTop: 4 }}>Estados observados por DropiPilot</div>
                      </div>
                      {history.length > 0 && (
                        <span style={{ ...pill('GREEN'), fontSize: 11 }}>{history.length} {history.length === 1 ? 'estado' : 'estados'}</span>
                      )}
                    </div>
                    <p style={{ margin: '8px 0 14px', color: '#475569', fontSize: 12, lineHeight: 1.5 }}>
                      Se muestran en orden de registro. DropiPilot guarda cada cambio de estado que observa al leer tus pedidos con el MCP de Dropi; el primer registro usa la fecha de creación del pedido.
                    </p>
                    {history.length > 0 ? (
                      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                        {history.map((event: any, index: number) => {
                          const latest = index === history.length - 1;
                          return (
                            <li key={`${event.status}-${event.occurred_at}-${index}`} style={{ display: 'flex', gap: 12, minHeight: 64 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14, flexShrink: 0 }}>
                                <span style={{ width: 11, height: 11, marginTop: 4, borderRadius: '50%', background: latest ? DROPI_ORANGE : '#94A3B8', border: `2px solid ${INK}` }} />
                                {index < history.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 42, background: '#CBD5E1' }} />}
                              </div>
                              <div style={{ flex: 1, paddingBottom: 14 }}>
                                <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: 13 }}>{event.label || event.status || 'Estado sin nombre'}</strong>
                                  {latest && <span style={{ ...pill('GREEN'), padding: '2px 7px', fontSize: 9 }}>Más reciente</span>}
                                  {event.baseline && <span style={{ ...pill('YELLOW'), padding: '2px 7px', fontSize: 9 }}>Estado inicial</span>}
                                </div>
                                <div style={{ marginTop: 4, color: '#475569', fontSize: 11 }}>
                                  {formatShipmentDate(event.occurred_at)}
                                  {event.carrier && <> · {event.carrier}</>}
                                  {event.tracking_code && <> · Guía {event.tracking_code}</>}
                                </div>
                                <span style={{ display: 'inline-block', marginTop: 5, borderRadius: 999, background: '#E2E8F0', padding: '2px 8px', color: '#334155', fontSize: 9, fontWeight: 800 }}>
                                  {shipmentSourceLabel(event.source)}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <div style={{ borderRadius: 10, background: '#FFFFFF', padding: 12, color: '#475569', fontSize: 12 }}>
                        {historyState === 'unavailable'
                          ? 'No se pudo consultar el historial en este momento.'
                          : historyState === 'demo'
                            ? 'El modo demo no consulta el historial de envíos.'
                            : 'Aún no hay estados sincronizados para este pedido. Cuando se registre un cambio aparecerá aquí.'}
                      </div>
                    )}
                  </section>
                );
              })()}

              <div style={{ marginTop: 12 }}>
                <button type="button" onClick={() => setShowRawOrder((v) => !v)} style={cartoonBtn('#FFFFFF', INK)}>
                  {showRawOrder ? 'Ocultar TOON Raw' : 'Ver TOON Raw'}
                </button>
                {showRawOrder && (
                  <pre style={{ marginTop: 10, background: '#0F172A', padding: 14, borderRadius: 14, border: `2.5px solid ${INK}`, color: '#86EFAC', overflowX: 'auto', fontSize: 12 }}>
                    {selectedOrder.raw}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'pilar1' && (
        <div style={cartoonCard}>
          <h2 style={{ marginTop: 0, fontSize: 20, fontWeight: 900 }}>
            Pilar 1 · Conexión Segura OAuth2 PKCE + Escudo <code>create_order</code>
          </h2>
          <p style={{ color: '#475569', fontSize: 14 }}>
            Conecta tu cuenta oficial de <code>https://mcp.dropi.co/mcp</code>. El interruptor <strong>Read-Only</strong> bloquea la creación accidental de envíos reales.
          </p>
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={loginWithDropi} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
              {connected ? 'Dropi MCP Conectado ✓' : 'Iniciar sesión con Dropi (OAuth2 PKCE)'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="O pega tu Bearer Token OAuth2..."
              style={{ flex: 1, minWidth: 240, padding: '10px 14px', borderRadius: 12, border: `2.5px solid ${INK}`, background: '#FFF8EE', fontWeight: 600 }}
            />
            <button type="button" onClick={connectToken} style={cartoonBtn('#38BDF8', INK)}>
              {connected ? 'Conectado ✓' : 'Conectar Token'}
            </button>
          </div>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: `2.5px dashed #CBD5E1` }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900 }}>Webhooks de Eventos en Tiempo Real</h3>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: '#475569' }}>
              Envía eventos firmados (<code>order.high_risk</code>, <code>order.novedad</code>, <code>stock.critical</code>) a n8n, Make o Zapier.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://tu-webhook.com/dropi-events"
                style={{ flex: 1, minWidth: 240, padding: '9px 12px', borderRadius: 12, border: `2.5px solid ${INK}`, background: '#FFF8EE', fontWeight: 600 }}
              />
              <button
                type="button"
                onClick={async () => {
                  if (!whUrl.trim()) return;
                  await fetch('/api/webhooks', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: whUrl }),
                  });
                  setWhUrl('');
                  const d = await (await fetch('/api/webhooks')).json();
                  setWebhooks(d.webhooks || []);
                }}
                style={cartoonBtn('#4ADE80', INK)}
              >
                Agregar Webhook
              </button>
              <button
                type="button"
                onClick={async () => {
                  const r = await (await fetch('/api/webhooks/test', { method: 'POST' })).json();
                  setWhStatus(`Enviados: ${r.sent}`);
                }}
                style={cartoonBtn('#FDE047', INK)}
              >
                Probar Webhooks
              </button>
            </div>
            {whStatus && <div style={{ marginTop: 8, fontSize: 12, fontWeight: 800 }}>{whStatus}</div>}
            {webhooks.length > 0 && (
              <ul style={{ marginTop: 10, paddingLeft: 18, fontSize: 12 }}>
                {webhooks.map((w) => (
                  <li key={w.id} style={{ marginBottom: 4 }}>
                    <code>{w.url}</code> ({(w.events || []).join(', ')})
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === 'pilar2' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 900 }}>2. Antes de despachar</h2>
            <p style={{ color: '#334155', margin: '6px 0 14px', lineHeight: 1.55 }}>
              Revisa el historial de entregas y devoluciones del comprador antes de generar la guía. El semáforo es una señal para decidir si conviene confirmar el pedido; no predice ni garantiza el resultado.
            </p>
            <div role="status" style={{ padding: 12, borderRadius: 12, border: '2px solid #CBD5E1', background: preDispatchMode === 'demo' ? '#FEF3C7' : '#F8FAFC', fontSize: 13 }}>
              {preDispatchMode === 'demo' ? 'Demostración: los datos que ves son ejemplos, no pedidos de tu cuenta.' : preDispatchMode === 'live' ? 'Cuenta Dropi: solo aparecen pedidos que siguen en estado Pendiente.' : preDispatchMode === 'loading' ? 'Consultando pedidos pendientes en Dropi…' : preDispatchWarning || 'No hay datos disponibles.'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, marginTop: 14 }}>
              {[
                ['Pendientes revisados', preDispatch.length, '#E2E8F0'],
                ['Riesgo alto', redCount, '#FECACA'],
                ['Confirmar primero', yellowCount, '#FDE68A'],
                ['Riesgo histórico bajo', greenCount, '#BBF7D0'],
                ['Sin historial', unknownCount, '#CBD5E1'],
              ].map(([label, value, bg]) => (
                <div key={String(label)} style={{ padding: 12, borderRadius: 14, background: String(bg), border: `2px solid ${INK}` }}>
                  <div style={{ fontSize: 11, fontWeight: 800 }}>{label}</div>
                  <div style={{ fontSize: 22, fontWeight: 900, marginTop: 3 }}>{value}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={cartoonCard}>
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Consultar historial de un celular</h3>
            <p style={{ color: '#475569', fontSize: 13, marginTop: 0 }}>Dropi busca pedidos anteriores asociados al número. Si no encuentra historial, se mostrará como “Sin historial”, nunca como riesgo bajo.</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <input
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Celular del comprador"
                aria-label="Celular del comprador"
                style={{ padding: '10px 14px', borderRadius: 12, border: `2.5px solid ${INK}`, background: '#FFF8EE', width: 240, maxWidth: '100%', fontWeight: 700 }}
              />
              <button type="button" onClick={checkPhone} disabled={phoneLoading || phoneInput.trim().length < 7 || !connected} style={{ ...cartoonBtn('#4ADE80', INK), opacity: phoneLoading || phoneInput.trim().length < 7 || !connected ? 0.65 : 1 }}>
                {phoneLoading ? 'Consultando…' : connected ? 'Consultar historial' : 'Conecta Dropi para consultar'}
              </button>
            </div>
            {phoneError && <p role="alert" style={{ color: '#B91C1C', fontSize: 13, fontWeight: 700 }}>{phoneError}</p>}
            {phoneResult && (
              <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: '#FFF8EE', border: `2.5px solid ${INK}`, fontSize: 13 }}>
                <span style={pill(phoneResult.semaphore)}>{semaphoreLabel(phoneResult.semaphore)}</span>{' '}
                <strong>{phoneResult.phone_masked}</strong>
                {phoneResult.has_history ? (
                  <div style={{ marginTop: 8 }}>Historial Dropi: {phoneResult.fingerprint?.delivery_probability}% entregas · {phoneResult.fingerprint?.return_probability}% devoluciones.</div>
                ) : <div style={{ marginTop: 8 }}>Dropi no reportó un historial suficiente para calcular porcentajes.</div>}
                <div style={{ marginTop: 7 }}>{phoneResult.recommendation}</div>
              </div>
            )}
          </div>

          <div style={cartoonCard}>
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Pedidos que todavía puedes revisar</h3>
            {preDispatchLoading ? <p>Consultando los pedidos de Dropi…</p> : preDispatch.length === 0 ? (
              <p style={{ color: '#475569' }}>{preDispatchMode === 'demo' ? 'La demostración no tiene pedidos pendientes para mostrar.' : preDispatchMode === 'live' ? 'No hay pedidos en estado Pendiente en la consulta reciente de Dropi.' : preDispatchWarning || 'Conecta Dropi para consultar pedidos pendientes.'}</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `2.5px solid ${INK}`, textAlign: 'left' }}>
                      <th style={{ padding: 10 }}>Pedido</th>
                      <th style={{ padding: 10 }}>Destino · transportadora</th>
                      <th style={{ padding: 10 }}>Historial del comprador</th>
                      <th style={{ padding: 10 }}>Lectura</th>
                      <th style={{ padding: 10 }}>Qué hacer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preDispatch.map((it) => (
                      <tr key={it.order_id} style={{ borderBottom: '1.5px solid #E2E8F0' }}>
                        <td style={{ padding: 10, fontWeight: 800 }}>#{it.order_id}<div style={{ fontWeight: 500, color: '#64748B' }}>{it.status}</div></td>
                        <td style={{ padding: 10 }}>{it.city} · {it.carrier}</td>
                        <td style={{ padding: 10 }}>{it.fingerprint.has_history ? `${it.fingerprint.delivery_probability}% entregas · ${it.fingerprint.return_probability}% devoluciones` : 'Sin historial registrado'}</td>
                        <td style={{ padding: 10 }}><span style={pill(it.semaphore)}>{semaphoreLabel(it.semaphore)}</span></td>
                        <td style={{ padding: 10 }}>{it.recommendation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'pilar3' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 900 }}>3. Rentabilidad estimada {pnl?.period ? `· ${pnl.period}` : ''}</h2>
            <p style={{ color: '#334155', margin: '6px 0 14px', lineHeight: 1.55 }}>
              Los pedidos y sus estados vienen de Dropi. Para estimar el resultado usamos supuestos iniciales editables: producto 36%, flete entregado $18.000 y devuelto $19.000 por pedido. Dropi no entrega aquí los costos reales por pedido. El cálculo tampoco incluye impuestos, comisiones ni otros gastos. La pauta la ingresas tú; no está sincronizada con Meta Ads.
            </p>
            <div role="status" style={{ padding: 12, borderRadius: 12, border: '2px solid #CBD5E1', background: pnlMode === 'demo' ? '#FEF3C7' : '#F8FAFC', fontSize: 13, marginBottom: 14 }}>
              {pnlMode === 'demo' ? 'Demostración: pedidos y cifras fijas de ejemplo; no corresponden a ventas reales. Los filtros y costos editables se aplican al consultar la Cuenta Dropi.' : pnlMode === 'live' ? 'Cuenta Dropi: se cuentan pedidos entregados y devueltos. Los demás estados quedan fuera de la tasa de entrega.' : pnlMode === 'partial' ? pnlWarning || 'Dropi devolvió solo una parte del periodo consultado.' : pnlMode === 'loading' ? 'Cargando pedidos y calculando el periodo…' : pnlWarning || 'No hay resultados para mostrar.'}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Desde<br /><input disabled={demoMode || pnlLoading} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Hasta<br /><input disabled={demoMode || pnlLoading} type="date" value={untilDate} onChange={(e) => setUntilDate(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Gasto en anuncios (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={adSpend} onChange={(e) => setAdSpend(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700, width: 150 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Costo producto (% de venta)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" max="100" value={productCostPct} onChange={(e) => setProductCostPct(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700, width: 145 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Flete promedio entregado (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={deliveryShipping} onChange={(e) => setDeliveryShipping(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700, width: 165 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Flete promedio devuelto (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={returnShipping} onChange={(e) => setReturnShipping(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700, width: 165 }} /></label>
              <button type="button" disabled={demoMode || pnlLoading} onClick={() => loadPnl(demoMode)} style={{ ...cartoonBtn(DROPI_ORANGE, '#FFFFFF'), opacity: demoMode || pnlLoading ? 0.65 : 1 }}>
                {pnlLoading ? 'Calculando…' : 'Actualizar cálculo'}
              </button>
            </div>
            {pnl && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  {[
                    ['Entregados / devueltos', `${pnl.delivered} / ${pnl.returned}`, '#E2E8F0'],
                    ['Entrega entre pedidos cerrados', (pnl.closed_orders ?? (Number(pnl.delivered || 0) + Number(pnl.returned || 0))) > 0 ? `${pnl.effectiveness_pct}%` : 'Sin pedidos cerrados', '#BBF7D0'],
                    ['Ventas entregadas (brutas)', cop(pnl.gross_revenue_cop), '#BAE6FD'],
                    ['Resultado estimado', cop(pnl.estimated_net_profit_cop ?? pnl.net_profit_cop), '#FDE68A'],
                    ['ROAS indicativo', pnl.roas_ads == null ? 'Ingresa la pauta' : `${pnl.roas_ads}x`, '#E9D5FF'],
                    ['Margen estimado', pnl.estimated_net_margin_pct == null && pnl.real_net_margin_pct == null ? '—' : `${pnl.estimated_net_margin_pct ?? pnl.real_net_margin_pct}%`, '#FCE7F3'],
                  ].map(([label, value, bg]) => (
                    <div key={String(label)} style={{ padding: 14, borderRadius: 16, background: String(bg), border: `2px solid ${INK}` }}>
                      <div style={{ fontSize: 11, fontWeight: 800 }}>{label}</div>
                      <div style={{ fontSize: 18, fontWeight: 900, marginTop: 5 }}>{value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: '#F8FAFC', color: '#334155', fontSize: 12, lineHeight: 1.55 }}>
                  {pnlMode === 'demo' ? <><strong>Ejemplo fijo:</strong> estos resultados de demostración no se recalculan con los campos de arriba.</> : <>
                    <strong>Cómo se calcula:</strong> ventas entregadas − costo supuesto del producto ({pnl.assumptions?.product_cost_pct ?? productCostPct}%) − flete entregado ({cop(pnl.assumptions?.delivery_shipping_cop_per_order ?? Number(deliveryShipping))} por pedido) − flete devuelto ({cop(pnl.assumptions?.return_shipping_cop_per_order ?? Number(returnShipping))} por pedido) − gasto en anuncios ({cop(pnl.ad_spend_cop)}).
                    <br />Pedidos consultados: {pnl.orders_total ?? '—'} · En otros estados (no cuentan como entregados ni devueltos): {pnl.other_status_orders ?? pnl.in_process ?? '—'}.
                    <br />ROAS indicativo = ventas entregadas ÷ gasto en anuncios; no demuestra qué ventas fueron atribuidas a anuncios.
                  </>}
                </div>
              </>
            )}
          </div>

          {pnl?.top_cities?.length > 0 && (
            <div style={cartoonCard}>
              <h3 style={{ marginTop: 0, fontWeight: 900 }}>5 segmentos con más pedidos · resultado estimado</h3>
              <p style={{ color: '#475569', fontSize: 12, marginTop: -6 }}>{pnlMode === 'demo' ? 'Valores fijos de demostración; no se recalculan con los campos de costo.' : 'Usa los mismos supuestos de producto y flete. No reparte la pauta entre ciudades.'}</p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `2.5px solid ${INK}`, textAlign: 'left' }}>
                      <th style={{ padding: 10 }}>Ciudad</th><th style={{ padding: 10 }}>Transportadora</th><th style={{ padding: 10 }}>Entregados</th><th style={{ padding: 10 }}>Devueltos</th><th style={{ padding: 10 }}>Resultado estimado*</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pnl.top_cities.map((c: any) => {
                      const cityNet = c.estimated_net_cop ?? c.net_cop;
                      return <tr key={`${c.city}-${c.carrier}`} style={{ borderBottom: '1.5px solid #E2E8F0' }}>
                        <td style={{ padding: 10, fontWeight: 800 }}>{c.city}</td><td style={{ padding: 10 }}>{c.carrier}</td><td style={{ padding: 10 }}>{c.delivered}</td><td style={{ padding: 10 }}>{c.returned}</td>
                        <td style={{ padding: 10, fontWeight: 800, color: cityNet >= 0 ? '#15803D' : '#B91C1C' }}>{cop(cityNet)}</td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
              {pnlMode !== 'demo' && <p style={{ color: '#64748B', fontSize: 11 }}>*Antes de descontar pauta y otros gastos.</p>}
            </div>
          )}
        </div>
      )}

      {tab === 'pilar4' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Pilar 4 · Catálogo Dropi ({stock.length})</h2>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: '#475569' }}>
                    Busca por nombre, SKU o ID y filtra por categoría, rango de precio o stock disponible.
                  </p>
                  {catalogMeta?.warning && <p style={{ margin: '6px 0 0', fontSize: 12, color: catalogMeta.mode === 'catalog_stale' || catalogMeta.mode === 'unavailable' ? '#9A3412' : '#475569', fontWeight: catalogMeta.mode === 'catalog_stale' ? 700 : 500 }}>{catalogMeta.warning}</p>}
              {stock.length > 0 && stock.every((product) => !productImageUrl(product)) && catalogMeta?.mode !== 'demo' && <p role="status" style={{ margin: '6px 0 0', fontSize: 12, color: '#9A3412', fontWeight: 700 }}>Esta copia del catálogo no contiene fotos. Las imágenes aparecerán cuando Dropi vuelva a entregar las imágenes del catálogo.</p>}
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSearchingProds(true);
                  try {
                    const params = new URLSearchParams({
                      q: prodQuery,
                      by_id: String(prodById),
                      category: prodCat,
                      only_stock: String(prodOnlyStock),
                    });
                    if (prodMinPrice) params.set('min_price', prodMinPrice);
                    if (prodMaxPrice) params.set('max_price', prodMaxPrice);
                    const r = await fetch(`/api/products/search?${params.toString()}`);
                    const d = await r.json();
                    setStock(d.items || []);
                    setCatalogMeta(d);
                  } finally {
                    setSearchingProds(false);
                  }
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#FFF8EE', border: `2px solid ${INK}`, borderRadius: 14, padding: 12 }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    value={prodQuery}
                    onChange={(e) => setProdQuery(e.target.value)}
                    placeholder="Buscar por nombre, SKU o ID (ej: her loss, triciclo, 2024557)..."
                    style={{ flex: 1, minWidth: 220, padding: '9px 12px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFFFFF', fontWeight: 600 }}
                  />
                  <div style={{ display: 'inline-flex', border: `2px solid ${INK}`, borderRadius: 10, overflow: 'hidden', background: '#FFFFFF' }}>
                    <button
                      type="button"
                      onClick={() => setProdById(false)}
                      style={{
                        padding: '8px 12px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12,
                        background: !prodById ? '#FDE047' : '#FFFFFF',
                        color: !prodById ? INK : '#64748B',
                        borderRight: `2px solid ${INK}`,
                      }}
                    >
                      Nombre / SKU
                    </button>
                    <button
                      type="button"
                      onClick={() => setProdById(true)}
                      style={{
                        padding: '8px 12px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12,
                        background: prodById ? '#FDE047' : '#FFFFFF',
                        color: prodById ? INK : '#64748B',
                      }}
                    >
                      Solo ID
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={searchingProds}
                    style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}
                  >
                    {searchingProds ? 'Buscando...' : 'Buscar'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={prodCat}
                    onChange={(e) => setProdCat(e.target.value)}
                    style={{ padding: '7px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFFFFF', fontWeight: 600, fontSize: 12 }}
                  >
                    <option value="">Todas las categorías</option>
                    {['Belleza', 'Hogar', 'Tecnologia', 'Moda', 'Salud', 'Bienestar', 'Deportes', 'Jugueteria', 'Cocina', 'Herramientas', 'Sex Shop', 'Vehículos', 'Mascotas'].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={prodMinPrice}
                    onChange={(e) => setProdMinPrice(e.target.value)}
                    placeholder="Precio mín ($)"
                    style={{ width: 125, padding: '7px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFFFFF', fontWeight: 600, fontSize: 12 }}
                  />
                  <input
                    type="number"
                    value={prodMaxPrice}
                    onChange={(e) => setProdMaxPrice(e.target.value)}
                    placeholder="Precio máx ($)"
                    style={{ width: 125, padding: '7px 10px', borderRadius: 10, border: `2px solid ${INK}`, background: '#FFFFFF', fontWeight: 600, fontSize: 12 }}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: '4px 8px' }}>
                    <input
                      type="checkbox"
                      checked={prodOnlyStock}
                      onChange={(e) => setProdOnlyStock(e.target.checked)}
                    />
                    Solo con stock (&gt;0)
                  </label>
                  {(prodQuery || prodCat || prodMinPrice || prodMaxPrice || prodOnlyStock) && (
                    <button
                      type="button"
                      onClick={() => {
                        setProdQuery('');
                        setProdCat('');
                        setProdMinPrice('');
                        setProdMaxPrice('');
                        setProdOnlyStock(false);
                        setProdById(false);
                      }}
                      style={{ ...cartoonBtn('#FFFFFF', INK), padding: '6px 10px', fontSize: 12 }}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </form>
            </div>
            {categories.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                {categories.map((c) => (
                  <span key={c} style={{ padding: '4px 10px', borderRadius: 999, background: '#FFF8EE', border: `2px solid ${INK}`, fontSize: 11, fontWeight: 800 }}>
                    {c}
                  </span>
                ))}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 14, maxHeight: 560, overflowY: 'auto', padding: 4 }}>
              {stock.map((s) => {
                const sp = Number(s.sale_price || 0);
                const sug = Number(s.suggested_price || sp * 1.6);
                const margin = Math.max(0, sug - sp);
                return (
                  <div
                    key={s.id || s.name}
                    onClick={() => {
                      setSelectedImgIdx(0);
                      setSelectedProduct(s);
                    }}
                    style={{ border: `2.5px solid ${INK}`, borderRadius: 16, background: '#FFF8EE', boxShadow: `4px 4px 0px ${INK}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', cursor: 'pointer' }}
                  >
                    <div>
                      <div style={{ height: 150, background: '#FFFFFF', borderBottom: `2px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
                        <ProductImage product={s} alt={s.name} size={40} imageStyle={{ width: '100%', height: '100%', objectFit: 'contain', padding: 8 }} />
                        <span style={{ ...pill(s.status === 'CRITICAL' ? 'RED' : s.status === 'LOW_STOCK' ? 'YELLOW' : 'GREEN'), position: 'absolute', top: 8, right: 8 }}>
                          {s.stock} uds
                        </span>
                      </div>
                      <div style={{ padding: 12 }}>
                        <div style={{ fontSize: 10, fontWeight: 900, color: DROPI_ORANGE, textTransform: 'uppercase' }}>
                          {s.category || 'Dropi'} {s.id ? `· #${s.id}` : ''}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 900, marginTop: 2, lineHeight: 1.3 }}>{s.name}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12 }}>
                          <span>Prov: <strong>${sp.toLocaleString()}</strong></span>
                          <span>Sug: <strong>${sug.toLocaleString()}</strong></span>
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#15803D', marginTop: 4 }}>
                          Margen bruto: +${margin.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <div style={{ padding: '0 12px 12px' }}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setComboPrice(sug || sp);
                          setComboCost(sp);
                        }}
                        style={{ ...cartoonBtn('#FDE047', INK), width: '100%', justifyContent: 'center', padding: '7px 10px', fontSize: 12 }}
                      >
                        Simular en Combo
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {selectedProduct && (() => {
              const sp = Number(selectedProduct.sale_price || 0);
              const sug = Number(selectedProduct.suggested_price || sp * 1.6);
              const margin = Math.max(0, sug - sp);
              const marginPct = sug > 0 ? Math.round((margin / sug) * 100) : 0;
              const imgs: string[] = (selectedProduct.images && selectedProduct.images.length > 0)
                ? selectedProduct.images
                : (selectedProduct.image_url ? [selectedProduct.image_url] : []);
              const activeImg = imgs[selectedImgIdx] || imgs[0] || '';
              return (
                <div
                  onClick={() => setSelectedProduct(null)}
                  style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{ width: '100%', maxWidth: 520, background: '#FFF8EE', border: `3px solid ${INK}`, borderRadius: 20, boxShadow: `8px 8px 0px ${INK}`, overflow: 'hidden' }}
                  >
                    <div style={{ height: 240, background: '#FFFFFF', borderBottom: `2.5px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', padding: 16 }}>
                      <ProductImage product={{ image_url: activeImg }} alt={selectedProduct.name} size={56} imageStyle={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                      <span style={{ ...pill(selectedProduct.status === 'CRITICAL' ? 'RED' : selectedProduct.status === 'LOW_STOCK' ? 'YELLOW' : 'GREEN'), position: 'absolute', top: 12, left: 12 }}>
                        {selectedProduct.stock} uds disponibles
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(null)}
                        style={{ ...cartoonBtn('#FFFFFF', INK), position: 'absolute', top: 12, right: 12, padding: '4px 10px', fontSize: 13 }}
                      >
                        ✕
                      </button>
                    </div>
                    {imgs.length > 1 && (
                      <div style={{ display: 'flex', gap: 8, padding: '10px 16px', background: '#FFFFFF', borderBottom: `2px solid ${INK}`, overflowX: 'auto' }}>
                        {imgs.map((url, idx) => (
                          <button
                            key={url + idx}
                            type="button"
                            onClick={() => setSelectedImgIdx(idx)}
                            style={{
                              width: 52, height: 52, padding: 2, borderRadius: 10, cursor: 'pointer', flexShrink: 0,
                              border: idx === selectedImgIdx ? `3px solid ${DROPI_ORANGE}` : `2px solid ${INK}`,
                              background: '#FFFFFF', overflow: 'hidden'
                            }}
                          >
                            <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ padding: 20 }}>
                      <div style={{ fontSize: 11, fontWeight: 900, color: DROPI_ORANGE, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                        {selectedProduct.category || 'Dropi'} {selectedProduct.id ? `· ID #${selectedProduct.id}` : ''}
                      </div>
                      <h3 style={{ margin: '6px 0 14px', fontSize: 20, fontWeight: 900, lineHeight: 1.25 }}>
                        {selectedProduct.name}
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                        <div style={{ background: '#FFFFFF', border: `2px solid ${INK}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: '#64748B' }}>PRECIO PROVEEDOR</div>
                          <div style={{ fontSize: 18, fontWeight: 900 }}>${sp.toLocaleString()} COP</div>
                        </div>
                        <div style={{ background: '#FFFFFF', border: `2px solid ${INK}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: '#64748B' }}>PRECIO SUGERIDO</div>
                          <div style={{ fontSize: 18, fontWeight: 900 }}>${sug.toLocaleString()} COP</div>
                        </div>
                        <div style={{ background: '#DCFCE7', border: `2px solid ${INK}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: '#166534' }}>MARGEN BRUTO</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: '#15803D' }}>+${margin.toLocaleString()} ({marginPct}%)</div>
                        </div>
                        <div style={{ background: '#FEF9C3', border: `2px solid ${INK}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: '#854D0E' }}>ESTADO STOCK</div>
                          <div style={{ fontSize: 16, fontWeight: 900 }}>{selectedProduct.status || 'OK'}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setComboPrice(sug || sp);
                            setComboCost(sp);
                            setSelectedProduct(null);
                          }}
                          style={{ ...cartoonBtn('#FDE047', INK), flex: 1, justifyContent: 'center', padding: '10px 14px', fontSize: 13 }}
                        >
                          Simular en Calculadora Pro
                        </button>
                        {selectedProduct.id && (
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(String(selectedProduct.id))}
                            style={{ ...cartoonBtn('#FFFFFF', INK), padding: '10px 14px', fontSize: 13 }}
                          >
                            Copiar ID
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          <div style={cartoonCard}>
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Calculadora Pro de Precios COD &amp; Combos</h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#475569' }}>
              Calcula el <strong>Precio Psicológico Recomendado (.900)</strong>, punto de equilibrio y utilidad real incluyendo pauta (CPA) y devoluciones.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Costo Proveedor (COP)</div>
                <input type="number" value={comboCost} onChange={(e) => setComboCost(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Flete Ida (COP)</div>
                <input type="number" value={comboShip} onChange={(e) => setComboShip(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>CPA / Pauta (COP)</div>
                <input type="number" value={calcCpa} onChange={(e) => setCalcCpa(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>% Devolución</div>
                <input type="number" value={comboRetPct} onChange={(e) => setComboRetPct(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>% Margen Deseado</div>
                <input type="number" value={calcMarginPct} onChange={(e) => setCalcMarginPct(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Tu Precio Actual (COP)</div>
                <input type="number" value={comboPrice} onChange={(e) => setComboPrice(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `2px solid ${INK}`, background: '#FFF8EE', fontWeight: 700 }} />
              </div>
            </div>
            <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#BAE6FD', border: `2px solid ${INK}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>PRECIO RECOMENDADO</div>
                <div style={{ fontSize: 20 }}>${recPrice.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#FECACA', border: `2px solid ${INK}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>PRECIO MÍNIMO (BREAK-EVEN)</div>
                <div style={{ fontSize: 20 }}>${minPrice.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: comboExpectedNet >= 0 ? '#BBF7D0' : '#FECACA', border: `2px solid ${INK}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>UTILIDAD NETA / PEDIDO</div>
                <div style={{ fontSize: 20 }}>${comboExpectedNet.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: '#FDE68A', border: `2px solid ${INK}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>ROAS BREAK-EVEN</div>
                <div style={{ fontSize: 20 }}>{comboBreakEvenRoas}x</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'pilar5' && (() => {
        const TOOL_NOTES: Record<string, string> = {
          list_orders: 'Lista órdenes por rango de fechas (máx. 30 días por llamada en Dropi).',
          get_order: 'Consulta la ficha completa de un pedido por su ID.',
          get_customer_fingerprint_profile: 'Huella digital del comprador por celular (probabilidad de entrega y devolución).',
          quote_shipping: 'Cotiza flete contraentrega por ciudad y productos.',
          search_cities: 'Busca ciudades por nombre en Dropi.',
          list_products: 'Lista productos del catálogo de Dropi (precio proveedor, precio sugerido, stock, categoría e imagen; requiere permiso de catálogo en la cuenta).',
          list_carriers: 'Lista transportadoras disponibles en Dropi.',
          list_departments: 'Lista departamentos/estados soportados.',
          list_statuses: 'Catálogo oficial de estados de pedido.',
          list_categories: 'Lista las categorías de productos en Dropi.',
        };

        // Parse tabular TOON `items[N]{col1,col2,...}:` into table if possible
        const parseTable = (raw: string): { cols: string[]; rows: string[][] } | null => {
          const lines = raw.split('\n');
          const hdrIdx = lines.findIndex((l) => /^\s*[a-zA-Z0-9_]+\[\d+\]\{[^}]+\}:\s*$/.test(l));
          if (hdrIdx === -1) return null;
          const m = lines[hdrIdx].match(/\{([^}]+)\}/);
          if (!m) return null;
          const cols = m[1].split(',').map((c) => c.trim());
          const rows: string[][] = [];
          for (let i = hdrIdx + 1; i < lines.length; i++) {
            const s = lines[i].trim();
            if (!s) continue;
            const vals = s.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
            if (vals.length >= cols.length) rows.push(vals.slice(0, cols.length));
          }
          return rows.length ? { cols, rows } : null;
        };

        const parsedTbl = swaggerOut ? parseTable(swaggerOut) : null;

        const parseProductCards = (raw: string) => {
          const blocks = raw.split(/\n-\s+id:\s*/).slice(1);
          if (!blocks.length) return null;
          return blocks
            .map((b) => {
              const name = (b.match(/\nname:\s*(.+)/) || [])[1]?.trim() || '';
              const sale = (b.match(/\nsale_price:\s*(\d+)/) || [])[1] || '0';
              const sug = (b.match(/\nsuggested_price:\s*(\d+)/) || [])[1] || sale;
              const stk = (b.match(/\nstock:\s*(\d+)/) || [])[1] || '0';
              const img = (b.match(/gallery\[\d+\]\{urlS3\}:\s*[\r\n]+\s*(https?:\/\/\S+)/) || [])[1]?.trim() || '';
              return name ? { name, sale: Number(sale), sug: Number(sug), stk: Number(stk), img } : null;
            })
            .filter(Boolean) as { name: string; sale: number; sug: number; stk: number; img: string }[];
        };
        const productCards = swaggerOut && swaggerTool === 'list_products' ? parseProductCards(swaggerOut) : null;

        return (
          <div style={cartoonCard}>
            <h2 style={{ marginTop: 0, fontSize: 20, fontWeight: 900 }}>Pilar 5 · Dev Hub Swagger Live &amp; MCP Wrapper</h2>
            <div style={{ padding: 12, borderRadius: 12, background: '#FFF8EE', border: `2px solid ${INK}`, marginBottom: 14, fontSize: 13 }}>
              <strong>Endpoint MCP Wrapper (Claude / Cursor / ChatGPT):</strong>{' '}
              <code>{`${window.location.origin}/mcp`}</code>
              <div style={{ marginTop: 4, color: '#475569', fontSize: 12 }}>
                Expone 4 herramientas propias (<code>check_buyer_before_order</code>, <code>analyze_real_pnl</code>, <code>pre_dispatch_audit</code>, <code>carrier_city_blacklist</code>) y las herramientas de lectura de Dropi, con los datos de compradores ocultos. Requiere la clave de acceso (cabecera <code>Authorization: Bearer</code>). Nunca crea pedidos.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              {Object.keys(TOOL_DEFAULTS).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setSwaggerTool(t);
                    setSwaggerArgs(TOOL_DEFAULTS[t] || '{}');
                  }}
                  style={cartoonBtn(swaggerTool === t ? '#FDE047' : '#FFF8EE', INK)}
                >
                  {t}
                </button>
              ))}
            </div>

            {TOOL_NOTES[swaggerTool] && (
              <div style={{
                padding: '8px 12px', borderRadius: 10, marginBottom: 12, fontSize: 12, fontWeight: 700,
                background: swaggerTool === 'list_products' ? '#FEF3C7' : '#EFF6FF',
                border: `2px solid ${INK}`,
              }}>
                {TOOL_NOTES[swaggerTool]}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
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
                style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}
              >
                Ejecutar en Vivo
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(swaggerArgs);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
                style={cartoonBtn('#FFFFFF', INK)}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copiado' : 'Copiar JSON'}
              </button>
              {parsedTbl && (
                <button type="button" onClick={() => setSwaggerViewRaw((v) => !v)} style={cartoonBtn('#38BDF8', INK)}>
                  {swaggerViewRaw ? 'Ver Tabla' : 'Ver Raw TOON'}
                </button>
              )}
            </div>

            <textarea
              value={swaggerArgs}
              onChange={(e) => setSwaggerArgs(e.target.value)}
              rows={5}
              style={{ width: '100%', marginTop: 12, background: '#0F172A', padding: 14, borderRadius: 14, border: `2.5px solid ${INK}`, color: '#F8FAFC', fontFamily: 'monospace', fontSize: 12 }}
            />

            {swaggerOut && parsedTbl && !swaggerViewRaw && (
              <div style={{ marginTop: 12, overflowX: 'auto', maxHeight: 340, overflowY: 'auto', border: `2.5px solid ${INK}`, borderRadius: 14 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#FFF8EE', borderBottom: `2px solid ${INK}`, textAlign: 'left' }}>
                      {parsedTbl.cols.map((c) => <th key={c} style={{ padding: 8, fontWeight: 900 }}>{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedTbl.rows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #E2E8F0' }}>
                        {r.map((val, j) => <td key={j} style={{ padding: 8 }}>{val}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {swaggerOut && productCards && !swaggerViewRaw && (
              <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12, maxHeight: 460, overflowY: 'auto', padding: 4 }}>
                {productCards.map((pc, idx) => (
                  <div key={idx} style={{ border: `2px solid ${INK}`, borderRadius: 14, background: '#FFF8EE', overflow: 'hidden' }}>
                    <div style={{ height: 120, background: '#FFFFFF', borderBottom: `2px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {pc.img ? <img src={pc.img} alt={pc.name} style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 6 }} /> : <Package size={32} color="#94A3B8" />}
                    </div>
                    <div style={{ padding: 10, fontSize: 12 }}>
                      <div style={{ fontWeight: 900, lineHeight: 1.25 }}>{pc.name}</div>
                      <div style={{ marginTop: 6 }}>Prov: <strong>${pc.sale.toLocaleString()}</strong> · Sug: <strong>${pc.sug.toLocaleString()}</strong></div>
                      <div style={{ marginTop: 2, color: '#15803D', fontWeight: 800 }}>Stock: {pc.stk}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {swaggerOut && (!parsedTbl && !productCards || swaggerViewRaw) && (
              <pre style={{ marginTop: 12, background: '#0F172A', padding: 14, borderRadius: 14, border: `2.5px solid ${INK}`, overflowX: 'auto', fontSize: 12, color: '#86EFAC', maxHeight: 300 }}>
                {swaggerOut}
              </pre>
            )}
          </div>
        );
      })()}
    </div>
  );
}
