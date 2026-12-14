import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GeoJSONSource, Map as MapLibreMap, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import './MapExplorer.css';

setWorkerUrl(maplibreWorkerUrl);

type City = {
  dropi_city_id: number;
  name: string;
  dropi_department_id?: number | null;
  department?: string;
  department_code?: string;
  municipality_code?: string;
  cod_dane?: string;
  zip_code?: string;
  mapping_method?: string;
};
type Coverage = {
  city_id: number;
  city: string;
  department: string;
  carrier: string;
  covered: boolean;
  cash_on_delivery: boolean;
  reason_code: string;
  price_min: number | null;
  price_max: number | null;
  updated_at: string | null;
};
type Route = {
  city: string;
  city_key: string;
  carrier: string;
  orders: number;
  delivered: number;
  returned: number;
  in_process: number;
  delivery_rate: number | null;
  avg_ticket: number | null;
  avg_freight: number | null;
  freight_orders: number;
};
type Product = { id: string | number; type: string; name: string; sale_price: number; stock: number; sku?: string };
type SelectedProduct = { product: Product; price: number; quantity: number };
type CarrierQuote = {
  carrier: string;
  service: string;
  shipping_cost: number | null;
  insurance: number | null;
  total_estimated: number | null;
  trajectory: string;
  available: boolean;
  reason: string | null;
};
type FreightEstimate = {
  city: City;
  products: Array<{ product_id: number; product_type: string; price: number; quantity: number }>;
  carriers: CarrierQuote[];
  cash_on_delivery: boolean;
  warning?: string;
  as_of?: string;
  cached?: boolean;
  source?: 'live' | 'cod_scan';
  scenario_product_name?: string;
};
type CodScanCarrier = {
  carrier: string;
  available: boolean;
  shipping_cost: number | null;
  insurance: number | null;
  total_estimated: number | null;
  reason?: string | null;
};
type CodScanResult = {
  city: City;
  status: 'cod_confirmed' | 'no_cod' | 'unknown';
  carriers: CodScanCarrier[];
  as_of?: string | null;
  warning?: string | null;
};
type CodScan = {
  captured_at: string;
  expected_destinations: number;
  completed_destinations: number;
  status_counts: { cod_confirmed: number; no_cod: number; unknown: number };
  scenario: {
    product_id: number;
    product_type: string;
    product_name?: string;
    unit_price_cop: number;
    quantity: number;
    cash_on_delivery: boolean;
    basis_note?: string;
  };
  results: CodScanResult[];
};
type Catalog = {
  mode: string;
  quote_enabled: boolean;
  catalog_as_of: string | null;
  destination_count: number;
  mapped_count: number;
  unmapped_count: number;
  cities: City[];
  departments: Array<{ id: string | number; name: string; department_code?: string }>;
  warning?: string | null;
  coverage: Coverage[];
  coverage_mode: string;
  coverage_as_of: string | null;
  coverage_stale: boolean;
  cod_scan?: CodScan | null;
};

const styleUrl = 'https://tiles.openfreemap.org/styles/liberty';
const departmentNameByCode: Record<string, string> = {
  '05': 'ANTIOQUIA', '08': 'ATLÁNTICO', '11': 'BOGOTÁ D.C.', '13': 'BOLÍVAR', '15': 'BOYACÁ',
  '17': 'CALDAS', '18': 'CAQUETÁ', '19': 'CAUCA', '20': 'CESAR', '23': 'CÓRDOBA',
  '25': 'CUNDINAMARCA', '27': 'CHOCÓ', '41': 'HUILA', '44': 'LA GUAJIRA', '47': 'MAGDALENA',
  '50': 'META', '52': 'NARIÑO', '54': 'NORTE DE SANTANDER', '63': 'QUINDÍO', '66': 'RISARALDA',
  '68': 'SANTANDER', '70': 'SUCRE', '73': 'TOLIMA', '76': 'VALLE DEL CAUCA', '81': 'ARAUCA',
  '85': 'CASANARE', '86': 'PUTUMAYO', '88': 'SAN ANDRÉS Y PROVIDENCIA', '91': 'AMAZONAS',
  '94': 'GUAINÍA', '95': 'GUAVIARE', '97': 'VAUPÉS', '99': 'VICHADA',
};
const money = (value: number | null | undefined) => value == null || !Number.isFinite(Number(value))
  ? '—'
  : Number(value).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const dateTime = (value?: string | null) => {
  if (!value) return 'sin fecha';
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? value : parsed.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
};
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim().replace(/\s+/g, ' ');

export default function MapExplorer({ demo, authenticated, onRequestAccess }: {
  demo: boolean;
  authenticated: boolean;
  onRequestAccess: () => void;
}) {
  const mapNode = useRef<HTMLDivElement | null>(null);
  const productSearchRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const citiesRef = useRef<City[]>([]);
  const municipalityCentersRef = useRef(new Map<string, [number, number]>());
  const historyRequestIdRef = useRef(0);
  const municipalityGeoRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const initialViewportAppliedRef = useRef(false);
  const colombiaBoundsRef = useRef<[[number, number], [number, number]] | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [history, setHistory] = useState<{ mode: string; days: number; orders_scanned: number; routes: Route[]; warning?: string | null; as_of?: string; capped?: boolean } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [selectedCityId, setSelectedCityId] = useState<number | null>(null);
  const [selectedMunicipality, setSelectedMunicipality] = useState('');
  const [citySearch, setCitySearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [metric, setMetric] = useState<'coverage' | 'cod' | 'orders' | 'delivery' | 'freight'>('cod');
  const [days, setDays] = useState(30);
  const [products, setProducts] = useState<Product[]>([]);
  const [productQuery, setProductQuery] = useState('');
  const [productLoading, setProductLoading] = useState(false);
  const [productWarning, setProductWarning] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([]);
  const [cashOnDelivery, setCashOnDelivery] = useState(true);
  const [zipCode, setZipCode] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [direction, setDirection] = useState('');
  const [estimate, setEstimate] = useState<FreightEstimate | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [estimateError, setEstimateError] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');

  const departmentById = useMemo(() => new Map((catalog?.departments || []).map((row) => [String(row.id), row])), [catalog]);
  const cities = useMemo(() => (catalog?.cities || []).map((city) => ({
    ...city,
    department: departmentNameByCode[city.department_code || ''] || city.department || departmentById.get(String(city.dropi_department_id))?.name || '',
  })), [catalog, departmentById]);
  citiesRef.current = cities;
  const departments = useMemo(() => [...new Set(cities.map((city) => city.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [cities]);
  const selectedCity = cities.find((city) => city.dropi_city_id === selectedCityId) || null;
  const destinationCities = selectedMunicipality ? cities.filter((city) => city.municipality_code === selectedMunicipality) : [];
  const coverageByCity = useMemo(() => {
    const result = new Map<number, Coverage[]>();
    for (const row of catalog?.coverage || []) result.set(row.city_id, [...(result.get(row.city_id) || []), row]);
    return result;
  }, [catalog]);
  const codScan = !demo ? catalog?.cod_scan || null : null;
  const codScanByCity = useMemo(() => new Map((codScan?.results || []).map((row) => [row.city.dropi_city_id, row])), [codScan]);
  const selectedCoverage = selectedCityId == null ? [] : coverageByCity.get(selectedCityId) || [];
  const selectedCoveredCarriers = useMemo(() => selectedCoverage.filter((row) => row.covered)
    .sort((a, b) => Number(b.cash_on_delivery) - Number(a.cash_on_delivery) || (a.price_min ?? Number.POSITIVE_INFINITY) - (b.price_min ?? Number.POSITIVE_INFINITY)), [selectedCoverage]);
  const cheapestCoveredCarrier = selectedCoveredCarriers.find((row) => row.cash_on_delivery && row.price_min != null) || null;
  const manualEstimateForSelectedCity = estimate && estimate.city.dropi_city_id === selectedCityId ? estimate : null;
  const selectedCodScan = selectedCityId == null ? null : codScanByCity.get(selectedCityId) || null;
  const scannedEstimateForSelectedCity = useMemo<FreightEstimate | null>(() => {
    if (!selectedCity || !selectedCodScan || selectedCodScan.status === 'unknown' || !codScan) return null;
    const scenario = codScan.scenario;
    return {
      city: selectedCity,
      products: [{ product_id: scenario.product_id, product_type: scenario.product_type, price: scenario.unit_price_cop, quantity: scenario.quantity }],
      carriers: selectedCodScan.carriers.map((row) => ({
        carrier: row.carrier,
        service: 'normal',
        shipping_cost: row.shipping_cost,
        insurance: row.insurance,
        total_estimated: row.total_estimated,
        trajectory: '',
        available: row.available,
        reason: row.reason || null,
      })),
      cash_on_delivery: true,
      warning: selectedCodScan.warning || 'Cotización COD capturada por Dropi para la referencia indicada.',
      as_of: selectedCodScan.as_of || codScan.captured_at,
      cached: true,
      source: 'cod_scan',
      scenario_product_name: scenario.product_name || 'producto de referencia',
    };
  }, [codScan, selectedCity, selectedCodScan]);
  const liveEstimateForSelectedCity = manualEstimateForSelectedCity || scannedEstimateForSelectedCity;
  const cheapestLiveCarrier = liveEstimateForSelectedCity?.carriers
    .filter((row) => row.available && row.shipping_cost != null)
    .sort((a, b) => (a.total_estimated ?? a.shipping_cost ?? Number.POSITIVE_INFINITY) - (b.total_estimated ?? b.shipping_cost ?? Number.POSITIVE_INFINITY))[0] || null;
  const destinationsWithoutConfirmedCoverage = useMemo(() => {
    const hasConfirmedCarrier = new Set((catalog?.coverage || []).filter((row) => row.covered).map((row) => row.city_id));
    for (const row of codScan?.results || []) {
      if (row.status === 'cod_confirmed') hasConfirmedCarrier.add(row.city.dropi_city_id);
      else hasConfirmedCarrier.delete(row.city.dropi_city_id);
    }
    if (liveEstimateForSelectedCity?.carriers.some((row) => row.available)) hasConfirmedCarrier.add(liveEstimateForSelectedCity.city.dropi_city_id);
    return cities.filter((city) => !hasConfirmedCarrier.has(city.dropi_city_id)
      || (codScanByCity.get(city.dropi_city_id)?.status === 'unknown'));
  }, [catalog, cities, liveEstimateForSelectedCity, codScan, codScanByCity]);
  const destinationsWithExplicitNoCoverage = useMemo(() => {
    if (codScan) return cities.filter((city) => codScanByCity.get(city.dropi_city_id)?.status === 'no_cod');
    const hasCoverageSnapshot = new Set((catalog?.coverage || []).map((row) => row.city_id));
    const hasConfirmedCarrier = new Set((catalog?.coverage || []).filter((row) => row.covered).map((row) => row.city_id));
    return destinationsWithoutConfirmedCoverage.filter((city) => hasCoverageSnapshot.has(city.dropi_city_id) && !hasConfirmedCarrier.has(city.dropi_city_id));
  }, [catalog, cities, codScan, codScanByCity, destinationsWithoutConfirmedCoverage]);
  const destinationsWithUnknownCoverage = useMemo(() => {
    if (codScan) return cities.filter((city) => !codScanByCity.has(city.dropi_city_id) || codScanByCity.get(city.dropi_city_id)?.status === 'unknown');
    const hasCoverageSnapshot = new Set((catalog?.coverage || []).map((row) => row.city_id));
    return destinationsWithoutConfirmedCoverage.filter((city) => !hasCoverageSnapshot.has(city.dropi_city_id));
  }, [catalog, cities, codScan, codScanByCity, destinationsWithoutConfirmedCoverage]);
  const codDestinationOptions = useMemo(() => {
    const byCity = new Map<number, { city: City; carriers: string[]; price: number | null; live: boolean }>();
    for (const city of cities) {
      const scanRow = codScanByCity.get(city.dropi_city_id);
      if (scanRow) {
        if (scanRow.status !== 'cod_confirmed') continue;
        const liveRows = scanRow.carriers.filter((row) => row.available && row.carrier);
        const prices = liveRows.map((row) => row.total_estimated ?? row.shipping_cost).filter((value): value is number => value != null);
        byCity.set(city.dropi_city_id, {
          city,
          carriers: [...new Set(liveRows.map((row) => row.carrier))].sort(),
          price: prices.length ? Math.min(...prices) : null,
          live: true,
        });
        continue;
      }
      const codRows = (coverageByCity.get(city.dropi_city_id) || []).filter((row) => row.covered && row.cash_on_delivery);
      if (!codRows.length) continue;
      const prices = codRows.map((row) => row.price_min).filter((value): value is number => value != null);
      byCity.set(city.dropi_city_id, {
        city,
        carriers: [...new Set(codRows.map((row) => row.carrier))].sort(),
        price: prices.length ? Math.min(...prices) : null,
        live: false,
      });
    }
    if (liveEstimateForSelectedCity?.cash_on_delivery && selectedCity) {
      const available = liveEstimateForSelectedCity.carriers.filter((row) => row.available && row.shipping_cost != null);
      if (available.length) {
        const current = byCity.get(selectedCity.dropi_city_id);
        const livePrice = Math.min(...available.map((row) => row.total_estimated ?? row.shipping_cost ?? Number.POSITIVE_INFINITY));
        byCity.set(selectedCity.dropi_city_id, {
          city: selectedCity,
          carriers: [...new Set([...(current?.carriers || []), ...available.map((row) => row.carrier)])].sort(),
          price: current?.price == null ? livePrice : Math.min(current.price, livePrice),
          live: true,
        });
      }
    }
    return [...byCity.values()].sort((a, b) => a.city.name.localeCompare(b.city.name, 'es'));
  }, [cities, codScan, codScanByCity, coverageByCity, liveEstimateForSelectedCity, selectedCity]);
  const selectedRoutes = useMemo(() => {
    if (!selectedCity || history?.days !== days) return [];
    const target = normalize(selectedCity.name);
    return (history?.routes || []).filter((route) => normalize(route.city) === target).sort((a, b) => b.orders - a.orders);
  }, [days, history, selectedCity]);

  const loadData = useCallback(async () => {
    setCatalogError('');
    const live = !demo;
    const requestId = ++historyRequestIdRef.current;
    setHistoryLoading(true);
    try {
      const [catalogResponse, historyResponse] = await Promise.all([
        fetch(`/api/map/catalog?demo=${live ? 'false' : 'true'}`),
        fetch(`/api/map/history?demo=${live ? 'false' : 'true'}&days=${days}`),
      ]);
      if (!catalogResponse.ok) throw new Error(`Catálogo: HTTP ${catalogResponse.status}`);
      const catalogData = await catalogResponse.json() as Catalog;
      setCatalog(catalogData);
      const historyData = historyResponse.ok
        ? await historyResponse.json()
        : { mode: 'error', days, orders_scanned: 0, routes: [], warning: `No se pudo consultar el histórico (HTTP ${historyResponse.status}).` };
      if (requestId === historyRequestIdRef.current) setHistory(historyData);
      setSelectedCityId((current) => current && catalogData.cities.some((row) => row.dropi_city_id === current)
        ? current
        : catalogData.cities.find((row) => normalize(row.name) === 'BOGOTA')?.dropi_city_id ?? catalogData.cities[0]?.dropi_city_id ?? null);
      if (catalogData.mode === 'unavailable') setCatalogError(catalogData.warning || 'Dropi no está disponible.');
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : 'No se pudo cargar el mapa.');
    } finally {
      if (requestId === historyRequestIdRef.current) setHistoryLoading(false);
    }
  }, [demo, days]);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    if (!mapNode.current || mapRef.current) return;
    const map = new MapLibreMap({
      container: mapNode.current,
      style: styleUrl,
      center: [-73.6, 4.2],
      zoom: 4.7,
      minZoom: 3.8,
      maxZoom: 13,
      attributionControl: {},
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
    map.on('error', (event) => {
      const message = event.error?.message || '';
      const stack = event.error instanceof Error ? event.error.stack : undefined;
      console.error(`[Dropi map] ${JSON.stringify({ message, stack })}`);
      if (message) setMapError(`El mapa no pudo cargar todos sus recursos: ${message.slice(0, 150)}`);
    });
    map.on('load', async () => {
      try {
        const [municipalityResponse, departmentResponse, maskResponse] = await Promise.all([
          fetch('/api/map/geometry/municipalities'), fetch('/api/map/geometry/departments'), fetch('/api/map/geometry/colombia-mask'),
        ]);
        if (!municipalityResponse.ok || !departmentResponse.ok || !maskResponse.ok) throw new Error('No se pudieron cargar los límites de Colombia.');
        const [municipalities, departmentGeo, outsideMask] = await Promise.all([municipalityResponse.json(), departmentResponse.json(), maskResponse.json()]);
        municipalityGeoRef.current = municipalities as GeoJSON.FeatureCollection;
        let minLng = Number.POSITIVE_INFINITY;
        let minLat = Number.POSITIVE_INFINITY;
        let maxLng = Number.NEGATIVE_INFINITY;
        let maxLat = Number.NEGATIVE_INFINITY;
        const visitDepartmentCoordinates = (value: unknown) => {
          if (!Array.isArray(value)) return;
          if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') {
            minLng = Math.min(minLng, value[0]); maxLng = Math.max(maxLng, value[0]);
            minLat = Math.min(minLat, value[1]); maxLat = Math.max(maxLat, value[1]);
          } else value.forEach(visitDepartmentCoordinates);
        };
        for (const feature of (departmentGeo as GeoJSON.FeatureCollection).features) {
          const geometry = feature.geometry;
          if (geometry && 'coordinates' in geometry) visitDepartmentCoordinates(geometry.coordinates);
          else if (geometry && 'geometries' in geometry) geometry.geometries.forEach((child) => {
            if ('coordinates' in child) visitDepartmentCoordinates(child.coordinates);
          });
        }
        if (![minLng, minLat, maxLng, maxLat].every(Number.isFinite)) throw new Error('Los límites de los departamentos no contienen coordenadas válidas.');
        const padLng = Math.max(0.35, (maxLng - minLng) * 0.025);
        const padLat = Math.max(0.35, (maxLat - minLat) * 0.025);
        const colombiaBounds: [[number, number], [number, number]] = [[minLng - padLng, minLat - padLat], [maxLng + padLng, maxLat + padLat]];
        colombiaBoundsRef.current = colombiaBounds;
        map.setMaxBounds(colombiaBounds);
        map.fitBounds(colombiaBounds, { padding: 16, maxZoom: 5.3, duration: 0 });
        const centers = new Map<string, [number, number]>();
        for (const feature of municipalities.features as GeoJSON.Feature[]) {
          const code = String(feature.properties?.mpcodigo || '');
          const points: [number, number][] = [];
          const visit = (value: unknown) => {
            if (!Array.isArray(value)) return;
            if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') points.push([value[0], value[1]]);
            else value.forEach(visit);
          };
          const geometry = feature.geometry;
          if (geometry && 'coordinates' in geometry) visit(geometry.coordinates);
          else if (geometry && 'geometries' in geometry) geometry.geometries.forEach((child) => {
            if ('coordinates' in child) visit(child.coordinates);
          });
          if (!code || !points.length) continue;
          const xs = points.map((point) => point[0]);
          const ys = points.map((point) => point[1]);
          centers.set(code, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
        }
        municipalityCentersRef.current = centers;
        map.addSource('municipalities', { type: 'geojson', data: municipalities as GeoJSON.FeatureCollection });
        map.addSource('departments', { type: 'geojson', data: departmentGeo as GeoJSON.FeatureCollection });
        map.addSource('colombia-mask', { type: 'geojson', data: outsideMask as GeoJSON.FeatureCollection });
        map.addLayer({
          id: 'outside-colombia-mask', type: 'fill', source: 'colombia-mask',
          paint: { 'fill-color': '#EAF0F1', 'fill-opacity': 1 },
        });
        map.addLayer({
          id: 'municipality-fill', type: 'fill', source: 'municipalities',
          paint: { 'fill-color': '#E4E9EC', 'fill-opacity': 0.57 },
        });
        map.addLayer({
          id: 'municipality-outline', type: 'line', source: 'municipalities',
          paint: { 'line-color': '#8C9BA5', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.25, 9, 0.7], 'line-opacity': 0.72 },
        });
        map.addLayer({
          id: 'department-outline', type: 'line', source: 'departments',
          paint: { 'line-color': '#334A5A', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.15, 8, 2], 'line-opacity': 0.88 },
        });
        map.addLayer({
          id: 'selected-municipality-outline', type: 'line', source: 'municipalities',
          filter: ['==', ['get', 'mpcodigo'], ''],
          paint: { 'line-color': '#E95D0F', 'line-width': 3, 'line-opacity': 1 },
        });
        map.on('click', 'municipality-fill', (event) => {
          const feature = map.queryRenderedFeatures(event.point, { layers: ['municipality-fill'] })[0];
          const properties = feature?.properties || {};
          const code = String(properties.mpcodigo || '');
          if (!code) return;
          const entries = citiesRef.current.filter((city) => city.municipality_code === code);
          const municipalityName = normalize(String(properties.mpnombre || ''));
          const selectedDestination = entries.find((city) => normalize(city.name) === municipalityName) || entries[0] || null;
          setSelectedMunicipality(code);
          setSelectedCityId(selectedDestination?.dropi_city_id ?? null);
          setEstimate(null);
          map.setFilter('selected-municipality-outline', ['==', ['get', 'mpcodigo'], code]);
          const popupContent = document.createElement('div');
          const name = document.createElement('strong');
          name.textContent = String(properties.mpnombre || 'Municipio');
          const destinations = document.createElement('div');
          destinations.textContent = selectedDestination
            ? `${entries.length} destino${entries.length === 1 ? '' : 's'} Dropi · cotizar como ${selectedDestination.name}`
            : 'Sin destino Dropi vinculado';
          popupContent.append(name, destinations);
          new Popup({ closeButton: false, closeOnClick: true, offset: 8 })
            .setLngLat(event.lngLat)
            .setDOMContent(popupContent)
            .addTo(map);
        });
        map.on('mouseenter', 'municipality-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'municipality-fill', () => { map.getCanvas().style.cursor = ''; });
        setMapReady(true);
        requestAnimationFrame(() => map.resize());
      } catch (error) {
        setMapError(error instanceof Error ? error.message : 'No se pudo inicializar el mapa.');
      }
    });
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    if (!catalog || !mapReady) return;
    const map = mapRef.current;
    const source = map?.getSource('municipalities') as GeoJSONSource | undefined;
    const collection = municipalityGeoRef.current;
    if (!source || !collection) return;
    const citiesByCode = new Map<string, City[]>();
    for (const city of cities) {
      if (!city.municipality_code) continue;
      citiesByCode.set(city.municipality_code, [...(citiesByCode.get(city.municipality_code) || []), city]);
    }
    const activeHistory = history?.days === days ? history : null;
    const routesByName = new Map((activeHistory?.routes || []).map((route) => [normalize(route.city), route]));
    const features = collection.features.map((feature) => {
      const props = feature.properties || {};
      const destinations = citiesByCode.get(String(props.mpcodigo)) || [];
      const coverageRows = destinations.flatMap((city) => coverageByCity.get(city.dropi_city_id) || []);
      const coveredRows = coverageRows.filter((row) => row.covered);
      const codRows = coveredRows.filter((row) => row.cash_on_delivery);
      const scannedRows = destinations.map((city) => codScanByCity.get(city.dropi_city_id)).filter((row): row is CodScanResult => Boolean(row));
      const liveCodQuote = liveEstimateForSelectedCity?.cash_on_delivery && destinations.some((city) => city.dropi_city_id === liveEstimateForSelectedCity.city.dropi_city_id)
        ? liveEstimateForSelectedCity : null;
      const liveCodCarriers = (liveCodQuote?.carriers || []).filter((row) => row.available);
      const codCarrierNames = new Set<string>();
      if (codScan) {
        for (const city of destinations) {
          const scanned = codScanByCity.get(city.dropi_city_id);
          if (scanned?.status === 'cod_confirmed') {
            for (const row of scanned.carriers.filter((carrier) => carrier.available)) codCarrierNames.add(normalize(row.carrier));
          } else if (!scanned) {
            for (const row of (coverageByCity.get(city.dropi_city_id) || []).filter((entry) => entry.covered && entry.cash_on_delivery)) {
              codCarrierNames.add(normalize(row.carrier));
            }
          }
        }
      } else {
        for (const row of codRows) codCarrierNames.add(normalize(row.carrier));
      }
      for (const row of liveCodCarriers) if (!codCarrierNames.has(normalize(row.carrier))) codCarrierNames.add(normalize(row.carrier));
      const municipalityRoutes = destinations.map((city) => routesByName.get(normalize(city.name))).filter((row): row is Route => Boolean(row));
      const delivered = municipalityRoutes.reduce((sum, row) => sum + row.delivered, 0);
      const returned = municipalityRoutes.reduce((sum, row) => sum + row.returned, 0);
      const actualFreights = municipalityRoutes.filter((row) => row.avg_freight != null);
      const coveragePrices = coveredRows.map((row) => row.price_min).filter((value): value is number => value != null);
      return {
        ...feature,
        properties: {
          ...props,
          dropi_destinations: destinations.length,
          coverage_known: coverageRows.length > 0,
          cod_known: codScan
            ? scannedRows.some((row) => row.status !== 'unknown') || destinations.some((city) => !codScanByCity.has(city.dropi_city_id) && coverageByCity.has(city.dropi_city_id))
            : coverageRows.length > 0 || Boolean(liveCodQuote),
          covered_carriers: coveredRows.length,
          cod_carriers: codCarrierNames.size,
          covered_count: coveredRows.filter((row) => row.price_min != null).length,
          coverage_min: coveredRows.length && coveragePrices.length ? Math.min(...coveragePrices) : null,
          orders: municipalityRoutes.reduce((sum, row) => sum + row.orders, 0),
          delivered,
          returned,
          delivery_rate: delivered + returned ? delivered / (delivered + returned) * 100 : -1,
          avg_freight: actualFreights.length ? actualFreights.reduce((sum, row) => sum + Number(row.avg_freight), 0) / actualFreights.length : -1,
        },
      };
    });
    source.setData({ ...collection, features });
  }, [catalog, codScan, codScanByCity, history, days, cities, coverageByCity, liveEstimateForSelectedCity, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('municipality-fill')) return;
    const color = metric === 'coverage'
      ? ['case', ['==', ['get', 'dropi_destinations'], 0], '#E4E9EC', ['!', ['get', 'coverage_known']], '#D4DEE3', ['==', ['get', 'covered_carriers'], 0], '#FDE6D7', ['step', ['get', 'covered_carriers'], '#FBC89F', 1, '#FA9B5C', 3, '#ED6B24', 8, '#B84311']]
      : metric === 'cod'
        ? ['case', ['==', ['get', 'dropi_destinations'], 0], '#E4E9EC', ['!', ['get', 'cod_known']], '#D4DEE3', ['==', ['get', 'cod_carriers'], 0], '#FDE6D7', ['step', ['get', 'cod_carriers'], '#B9E8D2', 1, '#72CBA4', 3, '#29956A', 8, '#126344']]
      : metric === 'orders'
        ? ['case', ['==', ['get', 'orders'], 0], '#E4E9EC', ['step', ['get', 'orders'], '#D8F0FF', 1, '#A5DDF7', 5, '#5EBBE9', 15, '#227BB9']]
        : metric === 'delivery'
          ? ['case', ['<', ['get', 'delivery_rate'], 0], '#E4E9EC', ['step', ['get', 'delivery_rate'], '#E97C65', 40, '#F8CB75', 65, '#A9D994', 85, '#3E9D70']]
          : ['case', ['<', ['get', 'avg_freight'], 0], '#E4E9EC', ['step', ['get', 'avg_freight'], '#DFE8F7', 18000, '#9AB6E2', 28000, '#5D87CB', 40000, '#315997']];
    map.setPaintProperty('municipality-fill', 'fill-color', color as never);
  }, [metric, catalog, history, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (selectedMunicipality && map.getLayer('selected-municipality-outline')) {
      map.setFilter('selected-municipality-outline', ['==', ['get', 'mpcodigo'], selectedMunicipality]);
    }
    if (mapReady && catalog && !initialViewportAppliedRef.current) {
      initialViewportAppliedRef.current = true;
      return;
    }
    if (selectedCity?.municipality_code && mapReady) {
      const coords = municipalityCentersRef.current.get(selectedCity.municipality_code) || null;
      if (coords) map.flyTo({ center: coords, zoom: Math.max(map.getZoom(), 7.2), duration: 950 });
    }
  }, [selectedMunicipality, selectedCity?.municipality_code, mapReady, catalog]);

  const fitColombia = () => {
    const map = mapRef.current;
    const bounds = colombiaBoundsRef.current;
    if (map && bounds) map.fitBounds(bounds, { padding: 16, maxZoom: 5.3, duration: 900 });
  };
  const chooseCity = (id: number) => {
    const city = cities.find((row) => row.dropi_city_id === id);
    setSelectedCityId(id);
    setSelectedMunicipality(city?.municipality_code || '');
    setEstimate(null);
  };
  const searchProducts = async () => {
    if (demo) { setProductWarning('Activa Cuenta Real para buscar productos y estimar tarifas con Dropi.'); return; }
    if (!authenticated) {
      setProducts([]);
      setProductWarning('La búsqueda de productos reales requiere desbloquear Cuenta Real.');
      onRequestAccess();
      return;
    }
    setProductLoading(true);
    setProductWarning('');
    try {
      const params = new URLSearchParams({ q: productQuery, only_stock: 'true' });
      const response = await fetch(`/api/products/search?${params}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setProducts([]);
        const detail = data.detail || data.warning || `Dropi respondió con error ${response.status}.`;
        setProductWarning(detail);
        if (response.status === 401) onRequestAccess();
        return;
      }
      setProducts(data.items || []);
      if (data.mode !== 'live') setProductWarning(data.warning || 'El catálogo de productos no respondió en vivo.');
    } catch (error) {
      setProducts([]);
      setProductWarning(error instanceof Error ? `No se pudo consultar el catálogo: ${error.message}` : 'No se pudo consultar el catálogo de productos.');
    } finally { setProductLoading(false); }
  };
  const addProduct = (product: Product) => {
    setEstimate(null);
    setEstimateError('');
    setSelectedProducts((current) => current.some((row) => String(row.product.id) === String(product.id))
      ? current : [...current, { product, price: Number(product.sale_price) || 1, quantity: 1 }]);
  };
  const estimateFreight = async () => {
    if (demo) { setEstimateError('Activa Cuenta Real para cotizar tarifas de Dropi.'); return; }
    if (!authenticated) {
      setEstimateError('La cotización real requiere desbloquear Cuenta Real.');
      onRequestAccess();
      return;
    }
    if (!selectedCity) { setEstimateError('Selecciona un destino disponible en el catálogo de Dropi.'); return; }
    if (!selectedProducts.length) {
      setEstimateError('Para consultar cobertura y flete, busca y agrega al menos un producto Dropi. La tarifa depende del producto, su valor y cantidad.');
      productSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      productSearchRef.current?.focus({ preventScroll: true });
      return;
    }
    setEstimating(true);
    setEstimateError(''); setEstimate(null);
    try {
      const response = await fetch('/api/freight/estimate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dropi_city_id: selectedCity.dropi_city_id,
          products: selectedProducts.map((row) => ({ product_id: Number(row.product.id), product_type: row.product.type || 'SIMPLE', price: row.price, quantity: row.quantity })),
          cash_on_delivery: cashOnDelivery, zip_code: zipCode, neighborhood, direction,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) onRequestAccess();
        throw new Error(data.detail || `Dropi respondió con error ${response.status}.`);
      }
      setEstimate(data);
    } catch (error) {
      setEstimateError(error instanceof Error ? error.message : 'No se pudo estimar el flete.');
    } finally { setEstimating(false); }
  };

  const filteredCities = useMemo(() => cities.filter((city) => (!departmentFilter || city.department === departmentFilter)
    && (!citySearch || normalize(`${city.name} ${city.department}`).includes(normalize(citySearch)))), [cities, departmentFilter, citySearch]);

  return (
    <section className="freight-map" aria-label="Mapa interactivo de fletes Dropi">
      <div className="freight-map__heading">
        <div>
          <span className="freight-map__eyebrow">DROPI · COBERTURA · RUTAS · ESTIMACIÓN</span>
          <h2>Mapa de fletes de Colombia</h2>
          <p>Explora departamentos y municipios, selecciona el destino y consulta tarifas con datos reales del pedido.</p>
        </div>
        <div className={`freight-map__status ${catalog?.mode === 'live' && !demo ? 'is-live' : 'is-snapshot'}`}>
          <span className="freight-map__status-dot" />
          {demo ? 'Modo demo · sin cotización live' : catalog?.mode === 'live' ? 'Catálogo Dropi conectado' : 'Catálogo guardado · cotización desactivada'}
        </div>
      </div>

      {(catalog?.warning || history?.warning || catalogError) && <div className="freight-map__notice">{catalogError || catalog?.warning || history?.warning}</div>}
      <div className="freight-map__layout">
        <aside className="freight-map__panel">
          <div className="freight-map__panel-title"><div><strong>Destino Dropi</strong><span>{catalog ? `${catalog.destination_count.toLocaleString('es-CO')} destinos · ${catalog.mapped_count.toLocaleString('es-CO')} municipios enlazados` : 'Cargando catálogo…'}</span></div><button type="button" onClick={() => void loadData()} title="Actualizar catálogo e histórico" className="map-icon-button">↻</button></div>
          <label className="map-field">Buscar destino<input value={citySearch} onChange={(event) => setCitySearch(event.target.value)} placeholder="Municipio o localidad" /></label>
          <label className="map-field">Departamento<select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}><option value="">Todos los departamentos</option>{departments.map((department) => <option key={department} value={department}>{department}</option>)}</select></label>
          <label className="map-field">Localidad del catálogo<select value={selectedCityId ?? ''} onChange={(event) => chooseCity(Number(event.target.value))}><option value="">Selecciona un destino</option>{filteredCities.map((city) => <option key={city.dropi_city_id} value={city.dropi_city_id}>{city.name} · {city.department || 'Departamento sin dato'}</option>)}</select></label>
          <label className="map-field map-field--no-coverage">Lugares sin cobertura confirmada<select value={destinationsWithoutConfirmedCoverage.some((city) => city.dropi_city_id === selectedCityId) ? selectedCityId ?? '' : ''} onChange={(event) => { if (event.target.value) chooseCity(Number(event.target.value)); }}><option value="">Selecciona un lugar</option><optgroup label={`${codScan ? 'Sin COD para la referencia' : 'Sin cobertura en el snapshot'} (${destinationsWithExplicitNoCoverage.length})`}>{destinationsWithExplicitNoCoverage.map((city) => <option key={city.dropi_city_id} value={city.dropi_city_id}>{city.name} · {city.department || 'Departamento sin dato'}</option>)}</optgroup><optgroup label={`Sin respuesta live · estado desconocido (${destinationsWithUnknownCoverage.length})`}>{destinationsWithUnknownCoverage.map((city) => <option key={city.dropi_city_id} value={city.dropi_city_id}>{city.name} · {city.department || 'Departamento sin dato'}</option>)}</optgroup></select><small>{codScan ? 'Dropi no cotizó una transportadora COD para la referencia, o la consulta no respondió.' : '“Sin registro” significa que el snapshot no confirma cobertura ni ausencia de servicio.'}</small></label>
          <label className="map-field map-field--cod">Lugares con contraentrega<select value={codDestinationOptions.some((row) => row.city.dropi_city_id === selectedCityId) ? selectedCityId ?? '' : ''} onChange={(event) => { if (event.target.value) chooseCity(Number(event.target.value)); }}><option value="">Selecciona una localidad confirmada</option>{codDestinationOptions.map((row) => <option key={row.city.dropi_city_id} value={row.city.dropi_city_id}>{row.city.name} · {row.city.department || 'Departamento'} — {row.carriers.join(', ')} · desde {money(row.price)}</option>)}</select><small>{codScan ? `${codDestinationOptions.length} localidades cotizadas con COD para ${codScan.scenario.product_name || 'el producto de referencia'} · ${money(codScan.scenario.unit_price_cop)} x ${codScan.scenario.quantity} · corte ${dateTime(codScan.captured_at)}.` : `${codDestinationOptions.length} localidades con COD confirmado; la tarifa guardada es referencial${liveEstimateForSelectedCity?.cash_on_delivery ? ' y se actualizó con la cotización actual' : ''}.`}</small></label>
          {selectedCity && <div className="map-selected-destination"><strong>{selectedCity.name}</strong><span>{selectedCity.department} · municipio DANE {selectedCity.municipality_code || 'sin cruce'}</span>{destinationCities.length > 1 && <small>{destinationCities.length} localidades Dropi en este municipio</small>}</div>}

          <div className="map-section-title"><strong>Capas del mapa</strong></div>
          <div className="map-metrics" role="group" aria-label="Variable del mapa">
            {([['cod', 'Contraentrega'], ['orders', 'Pedidos'], ['delivery', 'Entrega']] as const).map(([value, label]) => <button key={value} type="button" className={metric === value ? 'is-selected' : ''} onClick={() => setMetric(value)}>{label}</button>)}
          </div>
          <div className="freight-map__legend"><span className={`legend-swatch legend-${metric}`} /><span>{metric === 'coverage' ? 'Naranja = cobertura confirmada; gris = sin datos; salmón = sin transportadora confirmada' : metric === 'cod' ? codScan ? 'Verde = COD cotizado; salmón = sin COD para la referencia; gris = sin respuesta' : 'Verde = transportadoras con contraentrega confirmada; gris = sin datos' : metric === 'orders' ? 'Más pedidos en el periodo' : metric === 'delivery' ? 'Mayor tasa histórica de entrega' : 'Mayor flete real registrado en pedidos'}</span></div>

          <div className="map-section-title"><strong>Histórico operativo</strong><select aria-label="Periodo del histórico" value={days} onChange={(event) => setDays(Number(event.target.value))}>{[7, 30, 90, 180].map((value) => <option key={value} value={value}>{value} días</option>)}</select></div>
          {history?.days === days && (history.mode === 'live' || history.mode === 'partial') && <div className="map-history-summary">{historyLoading ? 'Actualizando… ' : ''}{history.orders_scanned.toLocaleString('es-CO')} pedidos Dropi analizados en {days} días{history.as_of ? ` · corte ${dateTime(history.as_of)}` : ''}{history.mode === 'partial' ? ' · parcial' : ''}</div>}
          {selectedRoutes.length ? <div className="map-route-list">{selectedRoutes.slice(0, 4).map((route) => <div className="map-route" key={`${route.city}-${route.carrier}`}><div><strong>{route.carrier}</strong><span>{route.orders} pedidos · {route.delivered} entregados · {route.returned} devueltos</span></div><b>{route.delivery_rate == null ? '—' : `${route.delivery_rate}%`}<small>entrega</small></b><div className="map-route__money"><span>Ticket {money(route.avg_ticket)}</span><span>Flete pedido {route.avg_freight == null ? 'sin campo real' : money(route.avg_freight)}</span></div></div>)}</div> : <p className="map-empty-note">{historyLoading ? `Cargando pedidos de los últimos ${days} días desde Dropi…` : history?.mode === 'live' ? `No hay pedidos históricos para ${selectedCity?.name || 'este destino'} en los últimos ${days} días.` : history?.mode === 'partial' ? 'Dropi solo devolvió parte del periodo; revisa el aviso antes de comparar estas cifras.' : history?.warning || 'Conecta Dropi para consultar entregas y devoluciones reales.'}</p>}
          {codScan && <div className="map-scan-summary"><strong>Contraentrega confirmada: {codScan.status_counts.cod_confirmed.toLocaleString('es-CO')} / {codScan.expected_destinations.toLocaleString('es-CO')} localidades</strong><span>{codScan.status_counts.no_cod.toLocaleString('es-CO')} sin COD · {codScan.status_counts.unknown.toLocaleString('es-CO')} sin respuesta · cotizado {dateTime(codScan.captured_at)}</span><small>Referencia: {codScan.scenario.product_name || 'producto Dropi'} · {codScan.scenario.quantity} unidad · valor {money(codScan.scenario.unit_price_cop)} · contraentrega. {codScan.scenario.basis_note || 'El flete puede variar por dirección y producto.'}</small></div>}
          <div className="map-data-note">Colombia se muestra recortada al límite nacional. Cobertura {catalog?.coverage_mode === 'snapshot' ? `${catalog.coverage_stale ? 'guardada (puede estar desactualizada), ' : 'registrada '}al ${dateTime(catalog.coverage_as_of)}` : 'no disponible'}. Histórico {history?.mode === 'live' && history.days === days ? `cargado para ${days} días${history.capped ? ' (límite alcanzado)' : ''}` : 'basado en los pedidos reales del rango seleccionado'}.</div>
        </aside>

        <div className="freight-map__map-wrap">
          <div ref={mapNode} className="freight-map__canvas" />
          <div className="freight-map__map-controls"><button type="button" onClick={fitColombia}>Ver Colombia</button><span>Arrastra · acerca/aleja · selecciona un municipio</span></div>
          <div className="freight-map__source">Límites municipales: IGAC · Mapa base: OpenStreetMap / OpenFreeMap</div>
          {mapError && <div className="freight-map__map-error">{mapError}</div>}
          {!mapReady && !mapError && <div className="freight-map__map-loading">Cargando mapa de municipios…</div>}
        </div>
      </div>

      <section className="freight-map__comparison" aria-label="Comparativo de fletes por transportadora">
        <div className="freight-map__comparison-head"><div><span className="freight-map__eyebrow">COMPARATIVO DESTACADO · {selectedCity?.department || 'COLOMBIA'}</span><h3>Transportadoras para {selectedCity?.name || 'el destino seleccionado'}</h3><p>{liveEstimateForSelectedCity?.source === 'cod_scan' && codScan ? `Cotización COD capturada en Dropi · ${codScan.scenario.product_name || 'producto de referencia'} · ${codScan.scenario.quantity} unidad · ${money(codScan.scenario.unit_price_cop)} · ${dateTime(liveEstimateForSelectedCity.as_of)}` : liveEstimateForSelectedCity ? `Cotización live de Dropi · ${liveEstimateForSelectedCity.products.length} producto(s) · ${liveEstimateForSelectedCity.cash_on_delivery ? 'contraentrega · ' : 'pago anticipado · '}${dateTime(liveEstimateForSelectedCity.as_of)}` : selectedCoverage.length ? `Tarifas de cobertura guardadas ${catalog?.coverage_stale ? '(pueden estar desactualizadas)' : ''} · corte ${dateTime(catalog?.coverage_as_of)}` : 'Sin tarifas guardadas para este destino. La cotización live requiere producto, valor, cantidad y modalidad de pago.'}</p></div>{liveEstimateForSelectedCity && cheapestLiveCarrier ? <div className="freight-map__best-price"><small>{liveEstimateForSelectedCity.source === 'cod_scan' ? 'MENOR FLETE DE REFERENCIA' : 'MENOR FLETE COTIZADO'}</small><strong>{money(cheapestLiveCarrier.total_estimated ?? cheapestLiveCarrier.shipping_cost)}</strong><span>{cheapestLiveCarrier.carrier}</span></div> : cheapestCoveredCarrier && <div className="freight-map__best-price"><small>MENOR FLETE COD GUARDADO</small><strong>{money(cheapestCoveredCarrier.price_min)}</strong><span>{cheapestCoveredCarrier.carrier}</span></div>}</div>
        {liveEstimateForSelectedCity ? <div className="freight-map__comparison-table" role="table" aria-label={`Cotización en vivo para ${selectedCity?.name || 'el destino'}`}>
          <div className="freight-map__comparison-row is-header" role="row"><span role="columnheader">Transportadora</span><span role="columnheader">Resultado para este envío</span><span role="columnheader">Flete cotizado</span></div>
          {liveEstimateForSelectedCity.carriers.map((row, index) => <div className={`freight-map__comparison-row${index === 0 && row.available ? ' is-cheapest' : ''}`} role="row" key={`${row.carrier}-${row.service}-${index}`}><strong role="cell">{row.carrier || 'Transportadora'}</strong><span role="cell" className={row.available ? 'freight-map__covered-badge' : 'freight-map__unavailable-badge'}>{row.available ? `Disponible · ${liveEstimateForSelectedCity.cash_on_delivery ? 'COD' : 'sin COD'}` : row.reason || 'No disponible para este envío'}</span><b role="cell">{row.available ? money(row.total_estimated ?? row.shipping_cost) : '—'}</b></div>)}
        </div> : selectedCoveredCarriers.length ? <div className="freight-map__comparison-table" role="table" aria-label={`Transportadoras disponibles para ${selectedCity?.name || 'el destino'}`}>
          <div className="freight-map__comparison-row is-header" role="row"><span role="columnheader">Transportadora</span><span role="columnheader">Cobertura COD</span><span role="columnheader">Flete guardado</span></div>
          {selectedCoveredCarriers.map((row, index) => <div className={`freight-map__comparison-row${index === 0 && row.cash_on_delivery && row.price_min != null ? ' is-cheapest' : ''}`} role="row" key={`${row.city_id}-${row.carrier}-${index}`}><strong role="cell">{row.carrier}</strong><span role="cell" className={row.cash_on_delivery ? 'freight-map__covered-badge' : 'freight-map__unavailable-badge'}>{row.cash_on_delivery ? 'Sí · cubre esta zona' : 'No registrada'}</span><b role="cell">{row.price_min != null && row.price_max != null && row.price_max !== row.price_min ? `${money(row.price_min)}–${money(row.price_max)}` : row.price_min != null ? money(row.price_min) : 'Sin tarifa guardada'}</b></div>)}
        </div> : <div className="freight-map__comparison-empty">{selectedCoverage.length ? 'El snapshot no confirma una transportadora con cobertura para esta localidad.' : catalog?.quote_enabled && !demo ? 'Busca y agrega un producto abajo para consultar transportadoras, contraentrega y flete en vivo.' : 'No hay datos registrados para confirmar qué transportadoras cubren esta localidad.'}</div>}
        <p className="freight-map__comparison-note">{liveEstimateForSelectedCity?.source === 'cod_scan' ? 'La cobertura y los precios corresponden a cotizaciones live de Dropi para el producto y valor de referencia indicados. El flete final puede variar por producto, cantidad, dirección o cambios de tarifa.' : 'La cobertura contraentrega se marca solo cuando Dropi la confirma. El flete guardado es referencial; la tarifa final depende del producto, valor, cantidad y dirección. Para el precio de este envío, usa Consultar tarifas en Dropi.'}</p>
      </section>

      <div className="freight-map__estimate">
        <div className="freight-map__estimate-head"><div><span className="freight-map__eyebrow">COTIZADOR MULTIPRODUCTO</span><h3>Estima el envío para {selectedCity?.name || 'un destino Dropi'}</h3></div><button type="button" onClick={estimateFreight} disabled={estimating || demo || !selectedCity || catalog?.quote_enabled !== true} title={!selectedProducts.length ? 'Agrega un producto para consultar el flete de este destino.' : 'Consultar las tarifas live de Dropi'}>{estimating ? 'Consultando Dropi…' : 'Consultar tarifas en Dropi'}</button></div>
        {demo && <div className="freight-map__notice">La demostración usa límites y catálogo guardado. Activa Cuenta Real para consultar tarifas y productos actuales.</div>}
        <div className="freight-estimate-grid">
          <div className="freight-estimate-form">
            <div className="product-search-row"><input ref={productSearchRef} value={productQuery} onChange={(event) => setProductQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void searchProducts(); }} placeholder="Buscar producto Dropi por nombre o SKU" /><button type="button" onClick={searchProducts} disabled={productLoading || demo}>{productLoading ? 'Buscando…' : 'Buscar'}</button></div>
            {productWarning && <p className="map-inline-warning">{productWarning}</p>}
            {products.length > 0 && <div className="product-results">{products.slice(0, 6).map((product) => <button type="button" key={product.id} onClick={() => addProduct(product)}><span><strong>{product.name}</strong><small>{product.sku || `ID ${product.id}`} · Stock {product.stock}</small></span><b>{money(product.sale_price)}</b><i>+</i></button>)}</div>}
            {selectedProducts.length > 0 && <div className="selected-products">{selectedProducts.map((row) => <div className="selected-product" key={row.product.id}><div><strong>{row.product.name}</strong><button type="button" onClick={() => { setEstimate(null); setSelectedProducts((current) => current.filter((entry) => entry.product.id !== row.product.id)); }}>Quitar</button></div><label>Valor unitario<input type="number" min="1" value={row.price} onChange={(event) => { setEstimate(null); setSelectedProducts((current) => current.map((entry) => entry.product.id === row.product.id ? { ...entry, price: Number(event.target.value) } : entry)); }} /></label><label>Cantidad<input type="number" min="1" max="100" value={row.quantity} onChange={(event) => { setEstimate(null); setSelectedProducts((current) => current.map((entry) => entry.product.id === row.product.id ? { ...entry, quantity: Math.max(1, Number(event.target.value)) } : entry)); }} /></label></div>)}</div>}
            <label className="map-cod-toggle"><input type="checkbox" checked={cashOnDelivery} onChange={(event) => { setEstimate(null); setCashOnDelivery(event.target.checked); }} /> Cobro contraentrega</label>
            <div className="map-address-fields"><label> Código postal <input value={zipCode} onChange={(event) => { setEstimate(null); setZipCode(event.target.value); }} placeholder={selectedCity?.zip_code || 'Opcional'} /></label><label>Barrio<input value={neighborhood} onChange={(event) => { setEstimate(null); setNeighborhood(event.target.value); }} placeholder="Opcional" /></label><label>Dirección<input value={direction} onChange={(event) => { setEstimate(null); setDirection(event.target.value); }} placeholder="Opcional" /></label></div>
          </div>
          <div className="freight-quote-results">
            {estimating && <div className="quote-placeholder">Consultando cotización en vivo a Dropi…</div>}
            {estimateError && <div className="map-inline-warning">{estimateError}</div>}
            {!estimate && !estimating && !estimateError && <div className="quote-placeholder">Selecciona un producto real, confirma el destino y solicita la cotización para ver opciones de transportadora.</div>}
            {estimate && <>
              <div className="quote-meta"><span>{estimate.warning}</span><small>{estimate.cached ? 'Caché de cotización · ' : 'Dropi en vivo · '}{dateTime(estimate.as_of)}</small></div>
              <div className="carrier-quotes">{estimate.carriers.length ? estimate.carriers.map((carrier, index) => <article className={`carrier-quote ${carrier.available ? 'is-available' : 'is-unavailable'}`} key={`${carrier.carrier}-${carrier.service}-${index}`}><div><strong>{carrier.carrier || 'Transportadora'}</strong><span>{carrier.service || (carrier.available ? 'Servicio disponible' : 'No disponible')}</span></div><div className="carrier-quote__price"><b>{carrier.shipping_cost == null ? 'Sin tarifa' : money(carrier.shipping_cost)}</b>{carrier.insurance != null && <small>Seguro {money(carrier.insurance)}</small>}</div><div className="carrier-quote__total">{carrier.total_estimated == null ? carrier.reason || 'Dropi no devolvió tarifa para estos parámetros.' : `Total estimado ${money(carrier.total_estimated)}`}</div></article>) : <div className="quote-placeholder">Dropi no devolvió opciones de transportadora para estos datos.</div>}</div>
            </>}
          </div>
        </div>
        <div className="freight-map__fineprint">Las tarifas provienen de <strong>quote_shipping</strong> con destino, producto, valor, cantidad y modalidad seleccionados. El valor de cobertura guardado y los promedios históricos se muestran aparte; si Dropi no cotiza, no se infiere un precio.</div>
      </div>
    </section>
  );
}
