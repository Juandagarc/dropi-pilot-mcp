import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BookOpen, Bot, Boxes, Check, ChevronDown, ClipboardList, Compass, Copy, Lock, Map as MapIcon, Package, ShieldCheck, Sparkles, TrendingUp, Truck, Users, Volume2 } from 'lucide-react';
import Pili, { Live } from './Pili';
import Tour, { TourStep } from './Tour';
import { C, card as themeCard, btn as themeBtn, eyebrow, h1, shadow } from './theme';
const MapExplorer = lazy(() => import('./MapExplorer'));
const DeliveryTower = lazy(() => import('./DeliveryTower'));
const Buyers = lazy(() => import('./Buyers'));
const Opportunities = lazy(() => import('./Opportunities'));
const MyProducts = lazy(() => import('./MyProducts'));

type Tab = 'tower' | 'buyers' | 'opps' | 'myproducts' | 'pilar0' | 'orders' | 'freight-map' | 'pilar1' | 'pilar2' | 'pilar3' | 'pilar4' | 'pilar5';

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
  decision?: 'sale' | 'confirmar' | 'frenar';
  action?: string;
  reasons?: string[];
  address_check?: { level: string; flags: string[] };
  buyer_segment?: string | null;
}

const INK = C.ink;
const DROPI_ORANGE = C.brand;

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

const cartoonCard: React.CSSProperties = { ...themeCard, overflow: 'hidden' };

const cartoonBtn = (bg: string, color = '#FFFFFF'): React.CSSProperties => ({
  ...themeBtn('ghost'),
  padding: '9px 16px',
  fontSize: 13,
  borderRadius: 10,
  background: bg === '#FFFFFF' ? 'transparent' : bg,
  color: bg === '#FFFFFF' || color === INK ? C.ink : color,
  border: bg === '#FFFFFF' ? `1px solid ${C.line}` : '1px solid transparent',
  boxShadow: bg === DROPI_ORANGE ? '0 12px 26px -12px rgba(255,122,26,0.8)' : 'none',
});

const pill = (sem: string): React.CSSProperties => ({
  display: 'inline-block',
  padding: '4px 11px',
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 800,
  background: sem === 'RED' ? C.badBg : sem === 'YELLOW' ? C.warnBg : sem === 'GREEN' ? C.goodBg : C.tint,
  color: sem === 'RED' ? C.brandDark : sem === 'GREEN' ? C.good : INK,
});

const semaphoreLabel = (sem: string) => ({
  RED: 'Riesgo alto', YELLOW: 'Confirmar antes de enviar', GREEN: 'Riesgo histórico bajo', UNKNOWN: 'Sin historial',
} as Record<string, string>)[sem] || 'Sin historial';

const pctEs = (v: number | null | undefined) => (typeof v === 'number' ? `${Math.round(v * 10) / 10}`.replace('.', ',') : '—');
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
  list_products: '{\n  "search": "her loss",\n  "page_size": 10\n}',
  list_carriers: '{}',
  list_departments: '{}',
  list_statuses: '{}',
  list_categories: '{}',
};

export default function App() {
  const [tab, setTab] = useState<Tab>('tower');
  const [showLanding, setShowLanding] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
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
  const [account, setAccount] = useState<'store' | 'visitor'>('store');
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
      const flow = sessionStorage.getItem('dropi_flow');
      sessionStorage.removeItem('dropi_pkce_verifier');
      sessionStorage.removeItem('dropi_client_id');
      sessionStorage.removeItem('dropi_flow');
      window.history.replaceState({}, '', window.location.pathname);
      setExchanging(true);
      fetch(flow === 'visitor' ? '/api/visitor/exchange' : '/api/auth/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: verifier, redirect_uri: `${window.location.origin}/`, client_id: cid }),
      })
        .then((r) => {
          if (r.ok) {
            setConnected(true);
            if (flow === 'visitor') setAccount('visitor');
            setShowLanding(false);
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
          setAccount(h.account === 'visitor' ? 'visitor' : 'store');
          if (h.account === 'visitor' || (h.authenticated && h.connected)) {
            setDemoMode(false);
            setShowLanding(false);
          } else {
            setDemoMode(true);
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

  const connectMyDropi = async () => {
    const redirectUri = `${window.location.origin}/`;
    const res = await fetch(`/api/visitor/pkce-url?redirect_uri=${encodeURIComponent(redirectUri)}`).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (data?.code_verifier && data.authorize_url && data.client_id) {
      sessionStorage.setItem('dropi_pkce_verifier', data.code_verifier);
      sessionStorage.setItem('dropi_client_id', data.client_id);
      sessionStorage.setItem('dropi_flow', 'visitor');
      window.location.href = data.authorize_url;
    }
  };

  const leaveMyDropi = async () => {
    await fetch('/api/visitor/logout', { method: 'POST' }).catch(() => null);
    setAccount('store');
    setDemoMode(false);
    loadAll(false);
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


  const tourSteps: TourStep[] = [
    { title: '¡Hola! Soy Pili', mood: 'guino', body: <>Te muestro DropiPilot en un minuto. No necesitas saber de programación: solo dale <strong>Siguiente</strong>. Puedes salir cuando quieras.</> },
    { target: 'modo', title: 'Tienda en vivo o demo', body: <><strong>En vivo</strong> muestra una tienda real leída con Dropi, con los clientes ocultos. <strong>Demo</strong> muestra pedidos de ejemplo. Con <strong>Conectar mi Dropi</strong> ves tu propia tienda, solo en tu navegador.</> },
    { target: 'lectura', title: 'Solo mira, no toca', mood: 'orgulloso', body: 'DropiPilot solo lee tu cuenta de Dropi. Nunca crea pedidos, no mueve dinero y oculta los nombres y teléfonos de tus clientes.' },
    { target: 'hero', title: 'Lo más importante del día', mood: 'sorprendido', before: () => setTab('tower'), body: 'Cuántos pedidos puedes salvar hoy y cuánta plata se devuelve si nadie hace nada. Es lo primero que debes mirar cada mañana.' },
    { target: 'chips', title: 'Por qué están en riesgo', mood: 'pensando', body: 'Cada etiqueta es un motivo: el pedido espera en la oficina, tiene una novedad, la transportadora no pudo entregar o lleva días quieto.' },
    { target: 'kpis', title: '¿Cómo te va?', body: 'De cada 100 pedidos que cierran, cuántos llegan al cliente. Y cuántos más entregarías si rescatas la mitad de los que están en riesgo.' },
    { target: 'rescue', title: 'Tu lista de tareas', body: 'Cada fila es un pedido, ordenado por urgencia. Dice qué hacer: escribirle al cliente, reclamar a la transportadora o confirmar antes de despachar.' },
    { target: 'whatsapp', title: 'El mensaje ya está escrito', mood: 'feliz', body: <>Toca <strong>WhatsApp</strong> y el mensaje queda copiado, listo para pegarlo en el chat con tu cliente.</> },
    { target: 'carrier', title: 'Qué transportadora usar', mood: 'pensando', body: 'Según tus propios pedidos, cuál transportadora entrega más en cada ciudad. Si cambias, entregas más con las mismas ventas.' },
    { target: 'claude', title: 'Tu Claude te ayuda', mood: 'guino', body: <>Toca <strong>Llévalo a tu Claude</strong> y pega el texto en tu Claude. Te devuelve el plan del día y un mensaje distinto para cada pedido. Sin datos de tus clientes.</> },
    { target: 'skill', title: 'O instálalo una vez', body: 'Descarga la Skill, súbela a tu Claude con el conector de Dropi y pídele: “Arma mi torre de entregas de hoy”. Él lee tus pedidos solo.' },
    { target: 'buyers', title: 'Tus compradores', mood: 'pensando', before: () => setTab('buyers'), body: 'Quién recibe siempre y quién ya devolvió, con nombres y teléfonos ocultos. A los fieles les despachas tranquilo y les ofreces recompra; a los que devolvieron, confírmales antes.' },
    { target: 'myproducts', title: 'Tus productos', mood: 'sorprendido', before: () => setTab('myproducts'), body: 'Lo que vendes cruzado con el catálogo de Dropi: cuántos días de stock le quedan al proveedor, si te subió el precio y si otro proveedor lo tiene más barato.' },
    { target: 'opps', title: 'Qué se vende en Dropi', mood: 'sorprendido', before: () => setTab('opps'), body: 'Cada madrugada DropiPilot toma una foto del catálogo completo con el MCP. Si el stock baja, alguien vendió: así ves qué se mueve, cuántos proveedores lo tienen y el margen.' },
    { target: 'dispatch', title: '¿Sale hoy, confirmar o frenar?', mood: 'pensando', before: () => setTab('pilar2'), body: 'Cada pedido pendiente trae una decisión: sale hoy, confirmar por WhatsApp o frenar. Mira si el comprador ya devolvió, si la dirección está incompleta y qué transportadora entrega más en esa ciudad.' },
    { target: 'tab-freight-map', title: 'Mapa de fletes', before: () => setTab('freight-map'), body: 'Cuánto cuesta enviar a cada ciudad y qué transportadoras llegan con pago contraentrega.' },
    { title: '¡Listo, ya sabes usarlo!', mood: 'orgulloso', before: () => setTab('tower'), body: 'Cada mañana: mira cuántos pedidos puedes salvar, escríbeles con el mensaje listo y márcalos. Repite el recorrido cuando quieras desde “Recorrido guiado”.' },
  ];

  if (showLanding) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '40px 18px' }}>
        <div style={{ maxWidth: 760, width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
            <Wordmark />
            <div className="dp-bob" style={{ marginRight: 8 }}><Pili size={120} mood="feliz" /></div>
          </div>
          <h1 style={{ ...h1, fontSize: 'clamp(40px, 7vw, 68px)', marginTop: 12 }}>
            Salva los pedidos<br /><span style={{ color: C.brand }}>que se iban a devolver.</span>
          </h1>
          <p style={{ fontSize: 19, fontWeight: 700, color: C.inkSoft, lineHeight: 1.45, margin: '18px 0 0', maxWidth: 600 }}>
            DropiPilot lee tus pedidos con el MCP oficial de Dropi y te dice a quién escribirle hoy. Tu Claude te da el mensaje.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 28 }}>
            <button type="button" onClick={() => void connectMyDropi()} style={{ ...themeBtn('primary'), fontSize: 16, padding: '15px 26px' }}>
              <Lock size={16} /> Conectar mi Dropi
            </button>
            <button type="button" onClick={() => { setShowLanding(false); setDemoMode(!(authenticated && connected) && account !== 'visitor'); setTab('tower'); setTourOpen(true); }} style={{ ...themeBtn('ghost'), fontSize: 16, padding: '15px 26px' }}>
              <Live kind="twinkle"><Compass size={18} /></Live> Hacer el recorrido guiado
            </button>
            <button type="button" onClick={() => { setShowLanding(false); setDemoMode(!(authenticated && connected) && account !== 'visitor'); }} style={{ ...themeBtn('ghost'), fontSize: 16, padding: '15px 26px' }}>
              {(authenticated && connected) || account === 'visitor' ? 'Ver mi tienda en vivo' : 'Ver la demo'}
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 40 }}>
            {[
              ['Torre de entregas', 'Pedidos en oficina, con novedad o quietos, por urgencia.'],
              ['Transportadora por ciudad', 'La que más te entrega, según tus propios pedidos.'],
              ['Seguro', 'Solo lectura. Nunca crea pedidos ni muestra a tus compradores.'],
            ].map(([t, d]) => (
              <div key={t} style={{ ...themeCard, padding: '16px 18px' }}>
                <div style={{ fontWeight: 900 }}>{t}</div>
                <div style={{ fontSize: 13.5, color: C.inkSoft, marginTop: 4, lineHeight: 1.45 }}>{d}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 18px 64px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 22 }}>
        <button type="button" onClick={() => setShowLanding(true)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }} title="Inicio">
          <Wordmark />
        </button>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span title={connected ? 'Conectado al MCP oficial de Dropi' : 'Sin conexión a Dropi'} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 800, color: C.inkSoft }}>
            <span className={connected ? 'dp-live-dot-good' : undefined} style={{ width: 8, height: 8, borderRadius: 99, background: connected ? C.good : C.gold }} /> {exchanging ? 'Conectando…' : connected ? 'Dropi conectado' : 'Dropi sin conectar'}
          </span>
          <span data-tour="lectura" title="DropiPilot solo consulta Dropi. Los pedidos los crea una persona en Dropi." style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: C.inkSoft }}>
            <Lock size={13} /> Solo lectura
          </span>
          <button type="button" onClick={() => { setTab('tower'); setTourOpen(true); }} style={{ ...themeBtn('soft'), padding: '8px 14px', fontSize: 13 }}>
            <Live kind="twinkle"><Compass size={15} color={C.brandLight} /></Live> Recorrido guiado
          </button>
          <div data-tour="modo" role="group" aria-label="Modo" style={{ display: 'inline-flex', background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: 4 }}>
            {[['real', account === 'visitor' ? 'Mi cuenta' : 'En vivo'], ['demo', 'Demo']].map(([id, label]) => {
              const active = (id === 'demo') === demoMode;
              return (
                <button key={id} type="button" onClick={() => {
                  setDemoMode(id === 'demo');
                }} style={{ border: 'none', cursor: 'pointer', borderRadius: 9, padding: '7px 14px', fontWeight: 800, fontSize: 13, background: active ? C.brand : 'transparent', color: active ? '#FFFFFF' : C.inkSoft }}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </header>
      <Tour steps={tourSteps} open={tourOpen} onClose={() => setTourOpen(false)} />
      {!showAccess && (
        <div className="dp-rise" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', background: demoMode ? C.warnBg : account === 'visitor' ? C.goodBg : C.tint, border: `1px solid ${demoMode ? 'rgba(242,184,75,0.35)' : account === 'visitor' ? 'rgba(91,208,138,0.35)' : C.line}`, borderRadius: 12, padding: '10px 14px', marginBottom: 16 }}>
          <span style={{ fontWeight: 800, color: demoMode ? C.gold : account === 'visitor' ? C.good : C.inkSoft, fontSize: 14 }}>
            {demoMode
              ? 'Estás viendo datos de ejemplo.'
              : account === 'visitor'
                ? 'Estás viendo tu propia cuenta de Dropi. Solo tú la ves, desde este navegador.'
                : 'Tienda real en vivo, leída con el MCP de Dropi. Los datos de los clientes están ocultos.'}
          </span>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {demoMode && connected && (
              <button type="button" onClick={() => setDemoMode(false)} style={{ ...themeBtn('primary'), padding: '8px 14px', fontSize: 13 }}>Ver la tienda en vivo</button>
            )}
            {account === 'visitor' ? (
              <button type="button" onClick={() => void leaveMyDropi()} style={{ ...themeBtn('ghost'), padding: '8px 14px', fontSize: 13 }}>Salir de mi cuenta</button>
            ) : (
              <button type="button" onClick={() => void connectMyDropi()} style={{ ...themeBtn(demoMode ? 'ghost' : 'primary'), padding: '8px 14px', fontSize: 13 }}>
                <Lock size={14} /> Conectar mi Dropi
              </button>
            )}
            {account === 'store' && !authenticated && !demoMode && (
              <button type="button" onClick={() => setShowAccess(true)} style={{ background: 'none', border: 'none', color: C.muted, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>¿Eres el dueño?</button>
            )}
          </span>
        </div>
      )}

      {showAccess && (
        <form
          onSubmit={(e) => { e.preventDefault(); void submitAccessKey(); }}
          style={{ ...cartoonCard, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 18 }}
        >
          <Lock size={18} />
          <strong>Cuenta Real</strong>
          <span style={{ fontSize: 13, color: C.inkSoft }}>Clave de acceso del dueño: habilita el catálogo y las cotizaciones reales de Dropi, además de las acciones privadas.</span>
          <input type="password" autoFocus value={accessKey} onChange={(e) => setAccessKey(e.target.value)} placeholder="Clave de acceso" aria-label="Clave de acceso" style={{ padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, fontWeight: 700 }} />
          <button type="submit" disabled={!accessKey.trim()} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>Entrar</button>
          <button type="button" onClick={() => { setShowAccess(false); setAccessError(''); }} style={cartoonBtn('#FFFFFF', INK)}>Cancelar</button>
          {accessError && <span role="alert" style={{ color: C.brandDark, fontSize: 13, fontWeight: 700 }}>{accessError}</span>}
        </form>
      )}

      <nav data-tour="tabs" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 22, alignItems: 'center' }}>
        {([
          ['tower', 'Torre de entregas', Truck, true],
          ['pilar2', 'Antes de despachar', ShieldCheck, true],
          ['buyers', 'Compradores', Users, true],
          ['myproducts', 'Tus productos', Boxes, true],
          ['opps', 'Oportunidades', Sparkles, true],
          ['freight-map', 'Mapa de fletes', MapIcon, true],
          ['orders', 'Pedidos', ClipboardList, false],
          ['pilar3', 'Rentabilidad', TrendingUp, false],
          ['pilar0', 'Copiloto', Bot, false],
          ['pilar4', 'Catálogo y combos', Package, false],
          ['pilar1', 'Webhooks', ShieldCheck, false],
          ['pilar5', 'Dev Hub MCP', BookOpen, false],
        ] as Array<[Tab, string, any, boolean]>).filter(([id, , , primary]) => primary || showMore || tab === id).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button key={id} data-tour={`tab-${id}`} type="button" onClick={() => setTab(id)} style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', borderRadius: 12, padding: '9px 16px', fontWeight: 800, fontSize: 14,
              border: active ? '1px solid transparent' : `1px solid ${C.line}`, background: active ? C.brand : C.card, color: active ? '#FFFFFF' : C.ink,
              boxShadow: active ? '0 12px 26px -12px rgba(255,122,26,0.8)' : 'none',
            }}>
              <Live kind={active ? (id === 'tower' ? 'drive' : 'bob') : 'none'}><Icon size={15} strokeWidth={2.4} /></Live> {label}
            </button>
          );
        })}
        <button type="button" onClick={() => setShowMore(!showMore)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 13.5, color: C.inkSoft, padding: '9px 6px' }}>
          {showMore ? 'Menos' : 'Más herramientas'} <ChevronDown size={15} style={{ transform: showMore ? 'rotate(180deg)' : 'none' }} />
        </button>
      </nav>

      {tab === 'tower' && <Suspense fallback={<div style={{ padding: 24, color: C.muted }}>Cargando Torre de entregas…</div>}><DeliveryTower key={account} demo={demoMode} canMark={authenticated && account === 'store'} /></Suspense>}

      {tab === 'buyers' && <Suspense fallback={<div style={{ padding: 24, color: C.muted }}>Cargando compradores…</div>}><Buyers key={account} demo={demoMode} /></Suspense>}
      {tab === 'myproducts' && <Suspense fallback={<div style={{ padding: 24, color: C.muted }}>Cargando tus productos…</div>}><MyProducts demo={demoMode} /></Suspense>}
      {tab === 'opps' && <Suspense fallback={<div style={{ padding: 24, color: C.muted }}>Cargando oportunidades…</div>}><Opportunities demo={demoMode} /></Suspense>}

      {tab === 'freight-map' && <Suspense fallback={<div style={{ padding: 24, color: C.muted }}>Cargando mapa de fletes…</div>}><MapExplorer demo={demoMode} authenticated={authenticated || account === 'visitor'} onRequestAccess={() => { if (account === 'store') { setShowLanding(false); setShowAccess(true); } }} /></Suspense>}

      {tab === 'pilar0' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Copiloto · preguntas rápidas sobre tus pedidos</h2>
              <button
                type="button"
                onClick={() => {
                  const cfg = JSON.stringify({ mcpServers: { 'dropi-pilot': { url: `${window.location.origin}/mcp` } } }, null, 2);
                  void navigator.clipboard?.writeText(cfg);
                  setCopiedClaude(true);
                  window.setTimeout(() => setCopiedClaude(false), 1800);
                }}
                style={cartoonBtn(C.goldLight, INK)}
              >
                {copiedClaude ? <Check size={14} /> : <Copy size={14} />}
                {copiedClaude ? 'Config Copiada ✓' : 'Copiar claude_desktop_config.json'}
              </button>
            </div>
            <p style={{ color: C.inkSoft, fontSize: 13, marginTop: 8 }}>
              Pregunta por una ciudad, la rentabilidad o los pedidos pendientes. Responde con datos leídos del MCP de Dropi y muestra cada consulta que hizo.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {[
                'Audita mis pedidos pendientes hoy',
                '¿Qué ciudad me está haciendo perder plata?',
                'Estima la rentabilidad de mis pedidos este año',
                '¿Cómo van mis pedidos en Bogotá?',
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
                      const d = await r.json().catch(() => ({}));
                      setCopilotRes(r.ok ? d : { answer: `⚠️ ${d.detail || 'El Copiloto no pudo responder. Intenta de nuevo.'}`, trace: [], total_ms: 0 });
                    } catch {
                      setCopilotRes({ answer: '⚠️ No se pudo contactar al Copiloto. Revisa tu conexión.', trace: [], total_ms: 0 });
                    } finally {
                      setCopilotLoading(false);
                    }
                  }}
                  style={cartoonBtn(C.creamSoft, INK)}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
              <input
                value={copilotPrompt}
                onChange={(e) => setCopilotPrompt(e.target.value)}
                placeholder="Pregúntale algo (ej. ¿Cómo van mis pedidos en Florencia?)"
                style={{ flex: 1, minWidth: 240, padding: '10px 14px', borderRadius: 12, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 600 }}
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
                    const d = await r.json().catch(() => ({}));
                    setCopilotRes(r.ok ? d : { answer: `⚠️ ${d.detail || 'El Copiloto no pudo responder. Intenta de nuevo.'}`, trace: [], total_ms: 0 });
                  } catch {
                    setCopilotRes({ answer: '⚠️ No se pudo contactar al Copiloto. Revisa tu conexión.', trace: [], total_ms: 0 });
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
                    <div key={t.step} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 10, background: C.bg, color: C.ink, fontSize: 12 }}>
                      <span style={{ padding: '2px 8px', borderRadius: 999, fontWeight: 800, background: t.status === 'BLOCKED' ? C.brand : C.goodBg, color: C.ink }}>
                        {t.status}
                      </span>
                      <code style={{ color: C.goldLight, fontWeight: 700 }}>{t.tool}</code>
                      <span style={{ color: C.muted }}>({t.ms} ms)</span>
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
                <p style={{ margin: '4px 0 0', fontSize: 13, color: C.inkSoft }}>
                  Como se usa en el software privado · {ordersFromDate} → {ordersUntilDate} · {ordersInfo?.complete ? `${ordersInfo.pages_scanned || 0} páginas leídas completas desde Dropi` : 'lectura parcial o sin confirmar'}.
                </p>
              </div>
              <input
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Buscar por #pedido, cliente, celular o ciudad..."
                style={{ padding: '9px 14px', borderRadius: 12, border: `1px solid ${C.line}`, background: C.creamSoft, width: 290, maxWidth: '100%', fontWeight: 600 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap', marginTop: 14, padding: 12, border: `1px solid ${C.line}`, borderRadius: 10, background: C.creamSoft }}>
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
                  style={cartoonBtn(ordersPreset === days ? C.goldLight : '#FFFFFF', INK)}
                >
                  {days} días
                </button>
              ))}
              <label style={{ display: 'grid', gap: 4, fontSize: 11, fontWeight: 800, color: C.inkSoft }}>
                Desde
                <input type="date" value={ordersFromDate} max={ordersUntilDate} onChange={(e) => { setOrdersPreset(null); setOrdersFromDate(e.target.value); }} style={{ padding: '8px 10px', borderRadius: 9, border: `1px solid ${C.line}`, background: C.card }} />
              </label>
              <label style={{ display: 'grid', gap: 4, fontSize: 11, fontWeight: 800, color: C.inkSoft }}>
                Hasta
                <input type="date" value={ordersUntilDate} min={ordersFromDate} max={isoLocalDate(new Date())} onChange={(e) => { setOrdersPreset(null); setOrdersUntilDate(e.target.value); }} style={{ padding: '8px 10px', borderRadius: 9, border: `1px solid ${C.line}`, background: C.card }} />
              </label>
              <button type="button" disabled={ordersLoading || !ordersFromDate || !ordersUntilDate} onClick={() => { setOrdersPreset(null); void loadOrders(demoMode); }} style={cartoonBtn(DROPI_ORANGE, '#FFFFFF')}>
                {ordersLoading ? 'Cargando pedidos…' : 'Consultar rango'}
              </button>
            </div>

            {ordersError && (
              <div role="status" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, border: `1px solid ${C.gold}`, background: C.warnBg, color: C.gold, fontWeight: 700, fontSize: 13 }}>
                {ordersError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              {['TODOS', 'PENDIENTE', 'EN REPARTO', 'NOVEDAD', 'ENTREGADO', 'DEVOLUCION'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  style={cartoonBtn(orderStatusFilter === st ? C.goldLight : C.creamSoft, INK)}
                >
                  {st}
                </button>
              ))}
            </div>

            <div style={{ overflowX: 'auto', marginTop: 16, maxHeight: 480, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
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
                      return (
                        <tr key={o.order_id} style={{ borderBottom: `1px solid ${C.line}` }}>
                          <td style={{ padding: 10, fontWeight: 800 }}>
                            #{o.order_id}
                            <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>{String(o.created_at || '').slice(0, 10)}</div>
                          </td>
                          <td style={{ padding: 10 }}><span style={pill(sem)}>{o.status}</span></td>
                          <td style={{ padding: 10 }}>
                            <div style={{ fontWeight: 700 }}>{o.customer_name || '—'}</div>
                            <div style={{ fontSize: 11, color: C.inkSoft }}>{o.customer_phone || '—'}</div>
                          </td>
                          <td style={{ padding: 10 }}>
                            <div>{o.city || '—'}</div>
                            <div style={{ fontSize: 11, color: C.muted }}>{o.shipping_company || '—'}</div>
                          </td>
                          <td style={{ padding: 10, fontWeight: 800 }}>
                            ${Number(o.total || 0).toLocaleString()}
                            <div style={{ fontSize: 10, color: C.muted }}>{o.rate_type || 'COD'}</div>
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
                              style={cartoonBtn(C.tint, INK)}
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
                    <span style={{ fontFamily: 'monospace', fontSize: 12, background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 8, padding: '3px 8px', fontWeight: 700 }}>
                      Guía: {selectedOrder.order.tracking_code}
                    </span>
                  )}
                </div>
                <button type="button" onClick={() => setSelectedOrder(null)} style={cartoonBtn('#FFFFFF', INK)}>Cerrar ✕</button>
              </div>

              {selectedOrder.order && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginTop: 14 }}>
                  <div style={{ padding: 14, borderRadius: 10, background: C.creamSoft, border: `1px solid ${C.line}` }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, marginBottom: 6 }}>CLIENTE Y ENTREGA</div>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{selectedOrder.order.customer?.name || '—'}</div>
                    <div style={{ fontSize: 13, marginTop: 4 }}>📞 {selectedOrder.order.customer?.phone || '—'}</div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>📍 {selectedOrder.order.customer?.address || '—'}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>🏙️ {selectedOrder.order.customer?.city || '—'}</div>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>Datos del comprador ocultos. Para contactarlo, abre el pedido en Dropi.</div>
                  </div>

                  <div style={{ padding: 14, borderRadius: 10, background: C.creamSoft, border: `1px solid ${C.line}` }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color: C.muted, marginBottom: 6 }}>PRODUCTOS Y RECAUDO</div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
                          <th style={{ padding: '4px 0' }}>Producto</th>
                          <th style={{ padding: '4px 6px' }}>Cant.</th>
                          <th style={{ padding: '4px 0', textAlign: 'right' }}>Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedOrder.order.items || []).map((it: any, idx: number) => (
                          <tr key={idx} style={{ borderBottom: `1px solid ${C.line}` }}>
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
                  <section style={{ marginTop: 14, padding: 16, borderRadius: 10, background: C.creamSoft, border: `1px solid ${C.line}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 900, color: C.muted }}>SEGUIMIENTO DEL ENVÍO</div>
                        <div style={{ fontSize: 15, fontWeight: 900, marginTop: 4 }}>Estados guardados en el software privado</div>
                      </div>
                      {history.length > 0 && (
                        <span style={{ ...pill('GREEN'), fontSize: 11 }}>{history.length} {history.length === 1 ? 'estado' : 'estados'}</span>
                      )}
                    </div>
                    <p style={{ margin: '8px 0 14px', color: C.inkSoft, fontSize: 12, lineHeight: 1.5 }}>
                      Se muestran en orden de registro. Para Dropi MCP, la hora indica cuándo el sistema observó el estado; el primer registro usa la fecha de creación del pedido.
                    </p>
                    {history.length > 0 ? (
                      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                        {history.map((event: any, index: number) => {
                          const latest = index === history.length - 1;
                          return (
                            <li key={`${event.status}-${event.occurred_at}-${index}`} style={{ display: 'flex', gap: 12, minHeight: 64 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14, flexShrink: 0 }}>
                                <span style={{ width: 11, height: 11, marginTop: 4, borderRadius: '50%', background: latest ? DROPI_ORANGE : C.muted, border: `1px solid ${C.line}` }} />
                                {index < history.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 42, background: C.line }} />}
                              </div>
                              <div style={{ flex: 1, paddingBottom: 14 }}>
                                <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: 13 }}>{event.label || event.status || 'Estado sin nombre'}</strong>
                                  {latest && <span style={{ ...pill('GREEN'), padding: '2px 7px', fontSize: 9 }}>Más reciente</span>}
                                  {event.baseline && <span style={{ ...pill('YELLOW'), padding: '2px 7px', fontSize: 9 }}>Estado inicial</span>}
                                </div>
                                <div style={{ marginTop: 4, color: C.inkSoft, fontSize: 11 }}>
                                  {formatShipmentDate(event.occurred_at)}
                                  {event.carrier && <> · {event.carrier}</>}
                                  {event.tracking_code && <> · Guía {event.tracking_code}</>}
                                </div>
                                <span style={{ display: 'inline-block', marginTop: 5, borderRadius: 999, background: C.tint, padding: '2px 8px', color: C.inkSoft, fontSize: 9, fontWeight: 800 }}>
                                  {shipmentSourceLabel(event.source)}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <div style={{ borderRadius: 10, background: C.card, padding: 12, color: C.inkSoft, fontSize: 12 }}>
                        {historyState === 'unavailable'
                          ? 'No se pudo consultar el historial persistido en este momento.'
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
                  <pre style={{ marginTop: 10, background: C.bg, padding: 14, borderRadius: 10, border: `1px solid ${C.line}`, color: C.good, overflowX: 'auto', fontSize: 12 }}>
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
          <p style={{ color: C.inkSoft, fontSize: 14 }}>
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
              style={{ flex: 1, minWidth: 240, padding: '10px 14px', borderRadius: 12, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 600 }}
            />
            <button type="button" onClick={connectToken} style={cartoonBtn(C.tint, INK)}>
              {connected ? 'Conectado ✓' : 'Conectar Token'}
            </button>
          </div>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: `2.5px dashed #CBD5E1` }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900 }}>Webhooks de Eventos en Tiempo Real</h3>
            <p style={{ margin: '0 0 10px', fontSize: 13, color: C.inkSoft }}>
              Envía eventos firmados (<code>order.high_risk</code>, <code>order.novedad</code>, <code>stock.critical</code>) a n8n, Make, Zapier o Marketia.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://tu-webhook.com/dropi-events"
                style={{ flex: 1, minWidth: 240, padding: '9px 12px', borderRadius: 12, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 600 }}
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
                style={cartoonBtn(C.goodBg, INK)}
              >
                Agregar Webhook
              </button>
              <button
                type="button"
                onClick={async () => {
                  const r = await (await fetch('/api/webhooks/test', { method: 'POST' })).json();
                  setWhStatus(`Enviados: ${r.sent}`);
                }}
                style={cartoonBtn(C.goldLight, INK)}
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
            <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 900 }}>Antes de despachar</h2>
            <p style={{ color: C.inkSoft, margin: '6px 0 14px', lineHeight: 1.55 }}>
              Revisa el historial de entregas y devoluciones del comprador antes de generar la guía. El semáforo es una señal para decidir si conviene confirmar el pedido; no predice ni garantiza el resultado.
            </p>
            <div role="status" style={{ padding: 12, borderRadius: 12, border: '2px solid #CBD5E1', background: preDispatchMode === 'demo' ? C.warnBg : C.creamSoft, fontSize: 13 }}>
              {preDispatchMode === 'demo' ? 'Demostración: los datos que ves son ejemplos, no pedidos de tu cuenta.' : preDispatchMode === 'live' ? 'Cuenta Dropi: solo aparecen pedidos que siguen en estado Pendiente.' : preDispatchMode === 'loading' ? 'Consultando pedidos pendientes en Dropi…' : preDispatchWarning || 'No hay datos disponibles.'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, marginTop: 14 }}>
              {[
                ['Pendientes revisados', preDispatch.length, C.tint],
                ['Riesgo alto', redCount, C.badBg],
                ['Confirmar primero', yellowCount, C.warnBg],
                ['Riesgo histórico bajo', greenCount, C.goodBg],
                ['Sin historial', unknownCount, C.line],
              ].map(([label, value, bg]) => (
                <div key={String(label)} style={{ padding: 12, borderRadius: 10, background: String(bg), border: `1px solid ${C.line}` }}>
                  <div style={{ fontSize: 11, fontWeight: 800 }}>{label}</div>
                  <div style={{ fontSize: 22, fontWeight: 900, marginTop: 3 }}>{value}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={cartoonCard}>
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Consultar historial de un celular</h3>
            <p style={{ color: C.inkSoft, fontSize: 13, marginTop: 0 }}>Dropi busca pedidos anteriores asociados al número. Si no encuentra historial, se mostrará como “Sin historial”, nunca como riesgo bajo.</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              <input
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="Celular del comprador"
                aria-label="Celular del comprador"
                style={{ padding: '10px 14px', borderRadius: 12, border: `1px solid ${C.line}`, background: C.creamSoft, width: 240, maxWidth: '100%', fontWeight: 700 }}
              />
              <button type="button" onClick={checkPhone} disabled={phoneLoading || phoneInput.trim().length < 7 || !connected} style={{ ...cartoonBtn(C.goodBg, INK), opacity: phoneLoading || phoneInput.trim().length < 7 || !connected ? 0.65 : 1 }}>
                {phoneLoading ? 'Consultando…' : connected ? 'Consultar historial' : 'Conecta Dropi para consultar'}
              </button>
            </div>
            {phoneError && <p role="alert" style={{ color: C.brandDark, fontSize: 13, fontWeight: 700 }}>{phoneError}</p>}
            {phoneResult && (
              <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: C.creamSoft, border: `1px solid ${C.line}`, fontSize: 13 }}>
                <span style={pill(phoneResult.semaphore)}>{semaphoreLabel(phoneResult.semaphore)}</span>{' '}
                <strong>{phoneResult.phone_masked}</strong>
                {phoneResult.has_history ? (
                  <div style={{ marginTop: 8 }}>Historial Dropi: {pctEs(phoneResult.fingerprint?.delivery_probability)}% entregas · {pctEs(phoneResult.fingerprint?.return_probability)}% devoluciones.</div>
                ) : <div style={{ marginTop: 8 }}>Dropi no reportó un historial suficiente para calcular porcentajes.</div>}
                <div style={{ marginTop: 7 }}>{phoneResult.recommendation}</div>
              </div>
            )}
          </div>

          <div style={cartoonCard}>
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Pedidos pendientes: ¿sale hoy, confirmar o frenar?</h3>
            <p style={{ color: C.inkSoft, fontSize: 13, margin: '-6px 0 12px' }}>Junta cómo terminaron los pedidos anteriores del comprador, la huella de Dropi, la dirección (se revisa sin mostrarla) y la transportadora que más entrega en esa ciudad.</p>
            {preDispatch.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {([['sale', 'Sale hoy', C.good, C.goodBg], ['confirmar', 'Confirmar', C.gold, C.warnBg], ['frenar', 'Frenar', C.bad, C.badBg]] as const).map(([k, label, color, bg]) => (
                  <span key={k} style={{ background: bg, color, borderRadius: 10, padding: '8px 14px', fontWeight: 900, fontSize: 14 }}>{preDispatch.filter((i) => i.decision === k).length} {label}</span>
                ))}
              </div>
            )}
            {preDispatchLoading ? <p>Consultando los pedidos de Dropi…</p> : preDispatch.length === 0 ? (
              <p style={{ color: C.inkSoft }}>{preDispatchMode === 'demo' ? 'La demostración no tiene pedidos pendientes para mostrar.' : preDispatchMode === 'live' ? 'No hay pedidos en estado Pendiente en la consulta reciente de Dropi.' : preDispatchWarning || 'Conecta Dropi para consultar pedidos pendientes.'}</p>
            ) : (
              <div data-tour="dispatch" style={{ display: 'grid' }}>
                {[...preDispatch].sort((a, b) => ({ frenar: 0, confirmar: 1, sale: 2 } as any)[a.decision || 'confirmar'] - ({ frenar: 0, confirmar: 1, sale: 2 } as any)[b.decision || 'confirmar']).map((it, i) => {
                  const d = it.decision || 'confirmar';
                  const meta = d === 'frenar' ? { label: 'Frenar', color: C.bad, bg: C.badBg } : d === 'sale' ? { label: 'Sale hoy', color: C.good, bg: C.goodBg } : { label: 'Confirmar', color: C.gold, bg: C.warnBg };
                  return (
                    <div key={it.order_id} className="dp-row" style={{ display: 'grid', gridTemplateColumns: '130px minmax(160px,1fr) minmax(260px,2fr)', gap: 14, alignItems: 'start', padding: '14px 6px', borderTop: i === 0 ? 'none' : `1px solid ${C.line}` }}>
                      <span style={{ background: meta.bg, color: meta.color, borderRadius: 10, padding: '8px 10px', fontWeight: 900, textAlign: 'center' }}>{meta.label}</span>
                      <div>
                        <div style={{ fontWeight: 900 }}>#{it.order_id}</div>
                        <div style={{ fontSize: 12.5, color: C.inkSoft }}>{it.city} · {it.carrier} · {cop(it.total)}</div>
                        <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{it.fingerprint.has_history ? `Huella Dropi: ${pctEs(it.fingerprint.return_probability)}% devoluciones` : 'Huella Dropi: sin historial'}</div>
                      </div>
                      <div>
                        <div style={{ fontWeight: 800 }}>{it.action || it.recommendation}</div>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: C.inkSoft, fontSize: 13, lineHeight: 1.5 }}>
                          {(it.reasons || [it.recommendation]).map((r) => <li key={r}>{r}</li>)}
                        </ul>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'pilar3' && (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={cartoonCard}>
            <h2 style={{ marginTop: 0, fontSize: 22, fontWeight: 900 }}>Rentabilidad estimada {pnl?.period ? `· ${pnl.period}` : ''}</h2>
            <p style={{ color: C.inkSoft, margin: '6px 0 14px', lineHeight: 1.55 }}>
              Los pedidos y sus estados vienen de Dropi. Para estimar el resultado usamos supuestos iniciales editables: producto 36%, flete entregado $18.000 y devuelto $19.000 por pedido. Dropi no entrega aquí los costos reales por pedido. El cálculo tampoco incluye impuestos, comisiones ni otros gastos. La pauta la ingresas tú; no está sincronizada con Meta Ads.
            </p>
            <div role="status" style={{ padding: 12, borderRadius: 12, border: '2px solid #CBD5E1', background: pnlMode === 'demo' ? C.warnBg : C.creamSoft, fontSize: 13, marginBottom: 14 }}>
              {pnlMode === 'demo' ? 'Demostración: pedidos y cifras fijas de ejemplo; no corresponden a ventas reales. Los filtros y costos editables se aplican al consultar la Cuenta Dropi.' : pnlMode === 'live' ? 'Cuenta Dropi: se cuentan pedidos entregados y devueltos. Los demás estados quedan fuera de la tasa de entrega.' : pnlMode === 'partial' ? pnlWarning || 'Dropi devolvió solo una parte del periodo consultado.' : pnlMode === 'loading' ? 'Cargando pedidos y calculando el periodo…' : pnlWarning || 'No hay resultados para mostrar.'}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Desde<br /><input disabled={demoMode || pnlLoading} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Hasta<br /><input disabled={demoMode || pnlLoading} type="date" value={untilDate} onChange={(e) => setUntilDate(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Gasto en anuncios (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={adSpend} onChange={(e) => setAdSpend(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700, width: 150 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Costo producto (% de venta)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" max="100" value={productCostPct} onChange={(e) => setProductCostPct(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700, width: 145 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Flete promedio entregado (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={deliveryShipping} onChange={(e) => setDeliveryShipping(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700, width: 165 }} /></label>
              <label style={{ fontSize: 11, fontWeight: 800 }}>Flete promedio devuelto (COP)<br /><input disabled={demoMode || pnlLoading} type="number" min="0" value={returnShipping} onChange={(e) => setReturnShipping(e.target.value)} style={{ marginTop: 4, padding: '8px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700, width: 165 }} /></label>
              <button type="button" disabled={demoMode || pnlLoading} onClick={() => loadPnl(demoMode)} style={{ ...cartoonBtn(DROPI_ORANGE, '#FFFFFF'), opacity: demoMode || pnlLoading ? 0.65 : 1 }}>
                {pnlLoading ? 'Calculando…' : 'Actualizar cálculo'}
              </button>
            </div>
            {pnl && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  {[
                    ['Entregados / devueltos', `${pnl.delivered} / ${pnl.returned}`, C.tint],
                    ['Entrega entre pedidos cerrados', (pnl.closed_orders ?? (Number(pnl.delivered || 0) + Number(pnl.returned || 0))) > 0 ? `${pnl.effectiveness_pct}%` : 'Sin pedidos cerrados', C.goodBg],
                    ['Ventas entregadas (brutas)', cop(pnl.gross_revenue_cop), C.tint],
                    ['Resultado estimado', cop(pnl.estimated_net_profit_cop ?? pnl.net_profit_cop), C.warnBg],
                    ['ROAS indicativo', pnl.roas_ads == null ? 'Ingresa la pauta' : `${pnl.roas_ads}x`, C.tint],
                    ['Margen estimado', pnl.estimated_net_margin_pct == null && pnl.real_net_margin_pct == null ? '—' : `${pnl.estimated_net_margin_pct ?? pnl.real_net_margin_pct}%`, C.badBg],
                  ].map(([label, value, bg]) => (
                    <div key={String(label)} style={{ padding: 14, borderRadius: 12, background: String(bg), border: `1px solid ${C.line}` }}>
                      <div style={{ fontSize: 11, fontWeight: 800 }}>{label}</div>
                      <div style={{ fontSize: 18, fontWeight: 900, marginTop: 5 }}>{value}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: C.creamSoft, color: C.inkSoft, fontSize: 12, lineHeight: 1.55 }}>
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
              <p style={{ color: C.inkSoft, fontSize: 12, marginTop: -6 }}>{pnlMode === 'demo' ? 'Valores fijos de demostración; no se recalculan con los campos de costo.' : 'Usa los mismos supuestos de producto y flete. No reparte la pauta entre ciudades.'}</p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
                      <th style={{ padding: 10 }}>Ciudad</th><th style={{ padding: 10 }}>Transportadora</th><th style={{ padding: 10 }}>Entregados</th><th style={{ padding: 10 }}>Devueltos</th><th style={{ padding: 10 }}>Resultado estimado*</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pnl.top_cities.map((c: any) => {
                      const cityNet = c.estimated_net_cop ?? c.net_cop;
                      return <tr key={`${c.city}-${c.carrier}`} style={{ borderBottom: `1px solid ${C.line}` }}>
                        <td style={{ padding: 10, fontWeight: 800 }}>{c.city}</td><td style={{ padding: 10 }}>{c.carrier}</td><td style={{ padding: 10 }}>{c.delivered}</td><td style={{ padding: 10 }}>{c.returned}</td>
                        <td style={{ padding: 10, fontWeight: 800, color: cityNet >= 0 ? C.good : C.brandDark }}>{cop(cityNet)}</td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
              {pnlMode !== 'demo' && <p style={{ color: C.muted, fontSize: 11 }}>*Antes de descontar pauta y otros gastos.</p>}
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
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Catálogo Dropi ({stock.length})</h2>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: C.inkSoft }}>
                    Busca por nombre, SKU o ID y filtra por categoría, rango de precio o stock disponible.
                  </p>
                  {catalogMeta?.warning && <p style={{ margin: '6px 0 0', fontSize: 12, color: catalogMeta.mode === 'catalog_stale' || catalogMeta.mode === 'unavailable' ? C.brandDark : C.inkSoft, fontWeight: catalogMeta.mode === 'catalog_stale' ? 700 : 500 }}>{catalogMeta.warning}</p>}
              {stock.length > 0 && stock.every((product) => !productImageUrl(product)) && catalogMeta?.mode !== 'demo' && <p role="status" style={{ margin: '6px 0 0', fontSize: 12, color: C.brandDark, fontWeight: 700 }}>Esta copia del catálogo no contiene fotos. Las imágenes aparecerán cuando Dropi vuelva a entregar las imágenes del catálogo.</p>}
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
                style={{ display: 'flex', flexDirection: 'column', gap: 8, background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 10, padding: 12 }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    value={prodQuery}
                    onChange={(e) => setProdQuery(e.target.value)}
                    placeholder="Buscar por nombre, SKU o ID (ej: her loss, triciclo, 2024557)..."
                    style={{ flex: 1, minWidth: 220, padding: '9px 12px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.card, fontWeight: 600 }}
                  />
                  <div style={{ display: 'inline-flex', border: `1px solid ${C.line}`, borderRadius: 10, overflow: 'hidden', background: C.card }}>
                    <button
                      type="button"
                      onClick={() => setProdById(false)}
                      style={{
                        padding: '8px 12px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: 12,
                        background: !prodById ? C.goldLight : '#FFFFFF',
                        color: !prodById ? INK : C.muted,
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
                        background: prodById ? C.goldLight : '#FFFFFF',
                        color: prodById ? INK : C.muted,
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
                    style={{ padding: '7px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.card, fontWeight: 600, fontSize: 12 }}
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
                    style={{ width: 125, padding: '7px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.card, fontWeight: 600, fontSize: 12 }}
                  />
                  <input
                    type="number"
                    value={prodMaxPrice}
                    onChange={(e) => setProdMaxPrice(e.target.value)}
                    placeholder="Precio máx ($)"
                    style={{ width: 125, padding: '7px 10px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.card, fontWeight: 600, fontSize: 12 }}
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
                  <span key={c} style={{ padding: '4px 10px', borderRadius: 999, background: C.creamSoft, border: `1px solid ${C.line}`, fontSize: 11, fontWeight: 800 }}>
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
                    style={{ border: `1px solid ${C.line}`, borderRadius: 12, background: C.creamSoft, boxShadow: shadow, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', cursor: 'pointer' }}
                  >
                    <div>
                      <div style={{ height: 150, background: C.card, borderBottom: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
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
                        <div style={{ fontSize: 12, fontWeight: 800, color: C.good, marginTop: 4 }}>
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
                        style={{ ...cartoonBtn(C.goldLight, INK), width: '100%', justifyContent: 'center', padding: '7px 10px', fontSize: 12 }}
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
                    style={{ width: '100%', maxWidth: 520, background: C.creamSoft, border: `1px solid ${C.line}`, borderRadius: 10, boxShadow: shadow, overflow: 'hidden' }}
                  >
                    <div style={{ height: 240, background: C.card, borderBottom: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', padding: 16 }}>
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
                      <div style={{ display: 'flex', gap: 8, padding: '10px 16px', background: C.card, borderBottom: `1px solid ${C.line}`, overflowX: 'auto' }}>
                        {imgs.map((url, idx) => (
                          <button
                            key={url + idx}
                            type="button"
                            onClick={() => setSelectedImgIdx(idx)}
                            style={{
                              width: 52, height: 52, padding: 2, borderRadius: 10, cursor: 'pointer', flexShrink: 0,
                              border: idx === selectedImgIdx ? `3px solid ${DROPI_ORANGE}` : `2px solid ${INK}`,
                              background: C.card, overflow: 'hidden'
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
                        <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: C.muted }}>PRECIO PROVEEDOR</div>
                          <div style={{ fontSize: 18, fontWeight: 900 }}>${sp.toLocaleString()} COP</div>
                        </div>
                        <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: C.muted }}>PRECIO SUGERIDO</div>
                          <div style={{ fontSize: 18, fontWeight: 900 }}>${sug.toLocaleString()} COP</div>
                        </div>
                        <div style={{ background: C.goodBg, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: C.good }}>MARGEN BRUTO</div>
                          <div style={{ fontSize: 18, fontWeight: 900, color: C.good }}>+${margin.toLocaleString()} ({marginPct}%)</div>
                        </div>
                        <div style={{ background: C.warnBg, border: `1px solid ${C.line}`, borderRadius: 12, padding: '10px 12px' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: C.gold }}>ESTADO STOCK</div>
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
                          style={{ ...cartoonBtn(C.goldLight, INK), flex: 1, justifyContent: 'center', padding: '10px 14px', fontSize: 13 }}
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
            <p style={{ margin: '0 0 12px', fontSize: 13, color: C.inkSoft }}>
              Calcula el <strong>Precio Psicológico Recomendado (.900)</strong>, punto de equilibrio y utilidad real incluyendo pauta (CPA) y devoluciones.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Costo Proveedor (COP)</div>
                <input type="number" value={comboCost} onChange={(e) => setComboCost(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Flete Ida (COP)</div>
                <input type="number" value={comboShip} onChange={(e) => setComboShip(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>CPA / Pauta (COP)</div>
                <input type="number" value={calcCpa} onChange={(e) => setCalcCpa(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>% Devolución</div>
                <input type="number" value={comboRetPct} onChange={(e) => setComboRetPct(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>% Margen Deseado</div>
                <input type="number" value={calcMarginPct} onChange={(e) => setCalcMarginPct(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, marginBottom: 4 }}>Tu Precio Actual (COP)</div>
                <input type="number" value={comboPrice} onChange={(e) => setComboPrice(Number(e.target.value))} style={{ width: '100%', padding: 8, borderRadius: 10, border: `1px solid ${C.line}`, background: C.creamSoft, fontWeight: 700 }} />
              </div>
            </div>
            <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: C.tint, border: `1px solid ${C.line}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>PRECIO RECOMENDADO</div>
                <div style={{ fontSize: 20 }}>${recPrice.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: C.badBg, border: `1px solid ${C.line}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>PRECIO MÍNIMO (BREAK-EVEN)</div>
                <div style={{ fontSize: 20 }}>${minPrice.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: comboExpectedNet >= 0 ? C.goodBg : C.badBg, border: `1px solid ${C.line}`, fontWeight: 900 }}>
                <div style={{ fontSize: 11 }}>UTILIDAD NETA / PEDIDO</div>
                <div style={{ fontSize: 20 }}>${comboExpectedNet.toLocaleString()} COP</div>
              </div>
              <div style={{ padding: '12px 14px', borderRadius: 12, background: C.warnBg, border: `1px solid ${C.line}`, fontWeight: 900 }}>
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
          const blocks = raw.split(/\r?\n\s*-\s+id:\s*/).slice(1);
          if (!blocks.length) return null;
          return blocks
            .map((b) => {
              const name = (b.match(/\r?\n\s*name:\s*(.+)/) || [])[1]?.trim().replace(/^"|"$/g, '') || '';
              const sale = (b.match(/\r?\n\s*sale_price:\s*(\d+)/) || [])[1] || '0';
              const sug = (b.match(/\r?\n\s*suggested_price:\s*(\d+)/) || [])[1] || sale;
              const stk = (b.match(/\r?\n\s*stock:\s*(\d+)/) || [])[1] || '0';
              const img = (b.match(/gallery\[\d+\]\{urlS3\}:\s*[\r\n]+\s*"?(https?:\/\/[^\s"]+)"?/) || [])[1]?.trim() || '';
              return name ? { name, sale: Number(sale), sug: Number(sug), stk: Number(stk), img } : null;
            })
            .filter(Boolean) as { name: string; sale: number; sug: number; stk: number; img: string }[];
        };
        const productCards = swaggerOut && swaggerTool === 'list_products' ? parseProductCards(swaggerOut) : null;

        return (
          <div style={cartoonCard}>
            <h2 style={{ marginTop: 0, fontSize: 20, fontWeight: 900 }}>Dev Hub Swagger Live &amp; MCP Wrapper</h2>
            <div style={{ padding: 12, borderRadius: 12, background: C.creamSoft, border: `1px solid ${C.line}`, marginBottom: 14, fontSize: 13 }}>
              <strong>Endpoint MCP Wrapper (Claude / Cursor / ChatGPT):</strong>{' '}
              <code>{`${window.location.origin}/mcp`}</code>
              <div style={{ marginTop: 4, color: C.inkSoft, fontSize: 12 }}>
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
                  style={cartoonBtn(swaggerTool === t ? C.goldLight : C.creamSoft, INK)}
                >
                  {t}
                </button>
              ))}
            </div>

            {TOOL_NOTES[swaggerTool] && (
              <div style={{
                padding: '8px 12px', borderRadius: 10, marginBottom: 12, fontSize: 12, fontWeight: 700,
                background: swaggerTool === 'list_products' ? C.warnBg : C.tint,
                border: `1px solid ${C.line}`,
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
                <button type="button" onClick={() => setSwaggerViewRaw((v) => !v)} style={cartoonBtn(C.tint, INK)}>
                  {swaggerViewRaw ? 'Ver Tabla' : 'Ver Raw TOON'}
                </button>
              )}
            </div>

            <textarea
              value={swaggerArgs}
              onChange={(e) => setSwaggerArgs(e.target.value)}
              rows={5}
              style={{ width: '100%', marginTop: 12, background: C.bg, padding: 14, borderRadius: 10, border: `1px solid ${C.line}`, color: C.ink, fontFamily: 'monospace', fontSize: 12 }}
            />

            {swaggerOut && parsedTbl && !swaggerViewRaw && (
              <div style={{ marginTop: 12, overflowX: 'auto', maxHeight: 340, overflowY: 'auto', border: `1px solid ${C.line}`, borderRadius: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: C.creamSoft, borderBottom: `1px solid ${C.line}`, textAlign: 'left' }}>
                      {parsedTbl.cols.map((c) => <th key={c} style={{ padding: 8, fontWeight: 900 }}>{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedTbl.rows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: `1px solid ${C.line}` }}>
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
                  <div key={idx} style={{ border: `1px solid ${C.line}`, borderRadius: 10, background: C.creamSoft, overflow: 'hidden' }}>
                    <div style={{ height: 120, background: C.card, borderBottom: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {pc.img ? <img src={pc.img} alt={pc.name} style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 6 }} /> : <Package size={32} color="#94A3B8" />}
                    </div>
                    <div style={{ padding: 10, fontSize: 12 }}>
                      <div style={{ fontWeight: 900, lineHeight: 1.25 }}>{pc.name}</div>
                      <div style={{ marginTop: 6 }}>Prov: <strong>${pc.sale.toLocaleString()}</strong> · Sug: <strong>${pc.sug.toLocaleString()}</strong></div>
                      <div style={{ marginTop: 2, color: C.good, fontWeight: 800 }}>Stock: {pc.stk}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {swaggerOut && (!parsedTbl && !productCards || swaggerViewRaw) && (
              <pre style={{ marginTop: 12, background: C.bg, padding: 14, borderRadius: 10, border: `1px solid ${C.line}`, overflowX: 'auto', fontSize: 12, color: C.good, maxHeight: 300 }}>
                {swaggerOut}
              </pre>
            )}
          </div>
        );
      })()}
    </div>
  );
}

function Wordmark() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 52, height: 52, display: 'grid', placeItems: 'center' }}>
        <Pili size={54} mood="guino" />
      </div>
      <div>
        <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1, color: C.ink }}>dropipilot</div>
        <span style={{ ...eyebrow(), marginTop: 6, fontSize: 9.5 }}>Hackatón Dropi 2026</span>
      </div>
    </div>
  );
}
