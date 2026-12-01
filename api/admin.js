'use strict';

const crypto = require('crypto');

const SESSION_TTL_SECONDS = 12 * 3600;

const ALLOWED_ORIGINS = new Set([
  'https://australdrone.cl',
  'https://www.australdrone.cl',
]);

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i.test(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  return false;
}

function applySecurityHeaders(req, res) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-key, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
}

function sha256Digest(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest();
}

function safeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const da = sha256Digest(a);
  const db = sha256Digest(b);
  return crypto.timingSafeEqual(da, db) && Buffer.byteLength(a, 'utf8') === Buffer.byteLength(b, 'utf8');
}

function sessionSecret(adminKey) {
  return crypto.createHash('sha256').update(`australdrone-admin-session-v1:${adminKey}`, 'utf8').digest();
}

function signSessionToken(adminKey) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ iat: now, exp, scope: 'admin-quotes' }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret(adminKey)).update(payload).digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: exp * 1000,
  };
}

function verifySessionToken(token, adminKey) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', sessionSecret(adminKey)).update(payload).digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    return parsed && parsed.scope === 'admin-quotes' && typeof parsed.exp === 'number' && parsed.exp > now;
  } catch (_) {
    return false;
  }
}

function isAuthorized(req, adminKey) {
  const headerKey = typeof req.headers['x-admin-key'] === 'string' ? req.headers['x-admin-key'].trim() : '';
  if (headerKey && safeEqualStrings(headerKey, adminKey)) {
    return true;
  }
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    return verifySessionToken(token, adminKey);
  }
  return false;
}

const EMITTER_CONFIG = {
  name: 'AUSTRALDRONE SPA',
  rut: '78.450.273-2',
  address: 'Puerto Melinka 1186, Altos de Mirasol, Puerto Montt, Los Lagos',
  email: 'australdrone.cl@gmail.com',
  web: 'www.australdrone.cl',
  phone: '+56 9 8749 1964',
  jurisdiction: 'Puerto Montt',
  logoUrl: './logobanner.png',
  logoFallbackUrl: 'https://raw.githubusercontent.com/iLyCoNs/austral-drones/refs/heads/main/logobanner.png',
};

const CATEGORIES = [
  { id: 'web-ia', label: 'Web, Landing & IA' },
  { id: 'masterplan', label: 'MasterPlan 360' },
  { id: 'dron', label: 'Dron 4K & FPV' },
  { id: 'media-rrss', label: 'Foto, Reels & RRSS' },
  { id: 'operacional', label: 'Logística & Costos' },
  { id: 'descuentos', label: 'Bonificaciones' },
];

const CATALOG_ITEMS = [
  // 1. Web, Landing & IA
  {
    code: 'WEB-LANDING',
    category: 'web-ia',
    title: 'Landing Page Premium (1 Propiedad) + Dominio 1 Año',
    defaultDesc: 'Sitio web de conversión para 1 propiedad o proyecto inmobiliario con galería zoom, video integrado, mapa Waze y GPS, contacto directo WhatsApp, dominio anual y alojamiento Cloud sin arriendo.',
    unit: 'Sitio',
    defaultQty: 1,
    unitPrice: 160000,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Tarifa Base Web',
  },
  {
    code: 'WEB-MULTI',
    category: 'web-ia',
    title: 'Ecosistema Web Multipropiedad + Dominio 1 Año',
    defaultDesc: 'Portal Maestro y sitios web independientes por propiedad, marca y emblema propio, comparador, galería con zoom, videos 4K, estaciones de clima en vivo, mapas Waze/GPS y alojamiento Cloud sin arriendo.',
    unit: 'Sitio',
    defaultQty: 4,
    unitPrice: 160000,
    internalCost: 65000,
    defaultTax: 'IVA 19% Vta',
    floorEnabled: true,
    floorTotal: 300000,
    badge: 'Tope Base $300.000+',
  },
  {
    code: 'WEB-CORP',
    category: 'web-ia',
    title: 'Web Corporativa Escalable + SEO Técnico',
    defaultDesc: 'Sitio multipágina para inmobiliaria, corredora o constructora con arquitectura de servicios, portafolio interactivo, captura de prospectos WhatsApp y dominio anual incluido.',
    unit: 'Sitio',
    defaultQty: 1,
    unitPrice: 320000,
    internalCost: 75000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Corporativo',
  },
  {
    code: 'WEB-FULL',
    category: 'web-ia',
    title: 'Plataforma Web + Catálogo Dinámico Avanzado',
    defaultDesc: 'Plataforma web de alto rendimiento para cartera inmobiliaria con buscador por hectáreas, filtros de ubicación, comparador técnico y arquitectura preparada para escalamiento.',
    unit: 'Plat.',
    defaultQty: 1,
    unitPrice: 480000,
    internalCost: 110000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Alta Capacidad',
  },
  {
    code: 'SEO-IA',
    category: 'web-ia',
    title: 'Posicionamiento Google & Motores de Inteligencia Artificial',
    defaultDesc: 'Optimización territorial local para buscadores tradicionales y asistentes IA (ChatGPT, Perplexity, Gemini), índice técnico estructurado, precios vigentes y alta Search Console / Bing.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 50000,
    internalCost: 10000,
    defaultTax: 'IVA 19% Vta',
    badge: 'SEO + GEO IA',
  },
  {
    code: 'CHAT-IA',
    category: 'web-ia',
    title: 'Asistente / Chatbot IA WhatsApp & Web 24/7',
    defaultDesc: 'Agente conversacional entrenado con superficies, deslindes, valores y condiciones del proyecto para precalificar clientes automáticamente y derivar cierres al equipo comercial.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 80000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Automatización IA',
  },
  {
    code: 'WEB-RENEW',
    category: 'web-ia',
    title: 'Renovación Dominio Anual & Mantención Técnica',
    defaultDesc: 'Gestión oficial de renovación de dominio web por 12 meses, verificación de certificado de seguridad SSL y ajustes menores de vigencia anual.',
    unit: 'Año',
    defaultQty: 1,
    unitPrice: 45000,
    internalCost: 22000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Renovación Anual',
  },

  // 2. MasterPlan 360
  {
    code: 'MP360-BASE',
    category: 'masterplan',
    title: 'MasterPlan 360° Básico (Sin Módulos IA)',
    defaultDesc: 'Recorrido virtual aéreo panorámico 360° interactivo hasta 30 lotes con trazado de polígono maestro y deslindes, estado en tiempo real (Disponible / Reservado / Vendido), pinchos de atributos y contacto WhatsApp.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 490000,
    internalCost: 140000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Desde $490.000',
  },
  {
    code: 'MP360-PREM',
    category: 'masterplan',
    title: 'MasterPlan 360° Premium Full IA',
    defaultDesc: 'Recorrido virtual aéreo 360° completo con Agente IA Asesor 24/7 conectado a la ficha de cada lote, agenda de visitas automatizada, simulador financiero de pie y cuotas, radar turístico cercano y clima en vivo.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 790000,
    internalCost: 210000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Full IA + Finanzas',
  },
  {
    code: 'MP360-LOT',
    category: 'masterplan',
    title: 'Trazado y Ficha Adicional Lotes > 30 unid.',
    defaultDesc: 'Levantamiento visual, vectorización individual de polígono y carga de ficha comercial (superficie, rol, precio y estado) por cada lote adicional sobre el bloque base de 30 parcelas.',
    unit: 'Lote',
    defaultQty: 10,
    unitPrice: 8000,
    internalCost: 1500,
    defaultTax: 'IVA 19% Vta',
    badge: 'Escala Lotes',
  },
  {
    code: 'MP360-ADMIN',
    category: 'masterplan',
    title: 'Panel Autogestión Stock, Estados y Precios',
    defaultDesc: 'Módulo administrativo privado para actualizar al instante valores en CLP/UF, disponibilidad de lotes y reservas desde teléfono o computador sin depender de terceros.',
    unit: 'Mód.',
    defaultQty: 1,
    unitPrice: 90000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Control Stock',
  },

  // 3. Dron 4K & FPV
  {
    code: 'DRON-5K',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Parcela hasta 5.000 m²',
    defaultDesc: 'Captura aérea 4K en terreno (tramo hasta 5.000 m²), selección fotográfica HDR de alta resolución, video panorámico editado con rótulos de atributos e integración web y redes.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 59990,
    internalCost: 15000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Hasta 5.000 m²',
  },
  {
    code: 'DRON-2HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Predio 0,5 a 2 Hectáreas',
    defaultDesc: 'Cobertura aérea integral en 4K para predios de 0,5 a 2 hectáreas con planos de acceso vial, deslindes visuales, fotografía profesional y clip promocional editado.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 129990,
    internalCost: 25000,
    defaultTax: 'IVA 19% Vta',
    badge: '0,5 a 2 Ha',
  },
  {
    code: 'DRON-5HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo / Loteo 2 a 5 Ha',
    defaultDesc: 'Rodaje aéreo multicara de 2 a 5 hectáreas destacando orientación solar, entorno lacustre o cordillerano, red caminera, set fotográfico y pieza de video 4K.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 199990,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: '2 a 5 Ha',
  },
  {
    code: 'DRON-20HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Macrolote 5 a 20 Ha',
    defaultDesc: 'Jornada extendida multi-batería en 4K para campos de 5 a 20 hectáreas con alturas estratégicas, identificación gráfica de hitos geográficos y entrega de cápsulas.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 299990,
    internalCost: 50000,
    defaultTax: 'IVA 19% Vta',
    badge: '5 a 20 Ha',
  },
  {
    code: 'DRON-50HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Gran Predio 20 a 50 Ha',
    defaultDesc: 'Cobertura exhaustiva para fundos agrícolas, forestales o grandes desarrollos de 20 a 50 hectáreas con mapeo visual completo y master video cinematográfico 4K.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 449990,
    internalCost: 70000,
    defaultTax: 'IVA 19% Vta',
    badge: '20 a 50 Ha',
  },
  {
    code: 'DRON-50PLUS',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Extensión > 50 Hectáreas',
    defaultDesc: 'Planificación técnica y rodaje de jornada completa para estancias, macroproyectos turísticos o fundos sobre 50 hectáreas con entregas en formato horizontal y vertical.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 599990,
    internalCost: 95000,
    defaultTax: 'IVA 19% Vta',
    badge: '> 50 Hectáreas',
  },
  {
    code: 'DRON-CINE',
    category: 'dron',
    title: 'Video Cinematográfico 4K Color-Graded + Motion Graphics',
    defaultDesc: 'Postproducción publicitaria avanzada con etalonaje de color profesional, trazados animados de deslindes en movimiento, tipografía de marca y música con licencia comercial.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 220000,
    internalCost: 45000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Cine 4K',
  },
  {
    code: 'DRON-FPV',
    category: 'dron',
    title: 'Vuelo Dron FPV Inmersivo One-Shot (Interiores / Bosque)',
    defaultDesc: 'Operación en dupla (piloto más observador en terreno) para recorridos continuos de alta precisión atravesando cabañas, lodges, senderos o bosque nativo en 4K estabilizado.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 260000,
    internalCost: 70000,
    defaultTax: 'IVA 19% Vta',
    badge: 'CineFPV',
  },

  // 4. Foto, Reels & RRSS
  {
    code: 'FOTO-TIERRA',
    category: 'media-rrss',
    title: 'Fotografía Terrestre Profesional & Interiores',
    defaultDesc: 'Levantamiento fotográfico en terreno con óptica angular profesional para exteriores, accesos, miradores e interiores habitacionales con revelado digital HDR.',
    unit: 'Sesión',
    defaultQty: 1,
    unitPrice: 75000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Cámara Tierra',
  },
  {
    code: 'REELS-PACK',
    category: 'media-rrss',
    title: 'Pack 3 Reels Verticales + Guión Comercial',
    defaultDesc: 'Tres cápsulas verticales optimizadas para retención en Instagram, TikTok y YouTube Shorts con estructura de gancho inicial, subtítulos dinámicos y llamado directo a WhatsApp.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 110000,
    internalCost: 25000,
    defaultTax: 'IVA 19% Vta',
    badge: '3 Videos 9:16',
  },
  {
    code: 'RRSS-PACK',
    category: 'media-rrss',
    title: 'Creación e Integración de Redes Sociales (IG + FB + YT)',
    defaultDesc: 'Apertura y diseño desde cero de Instagram, Facebook y YouTube con identidad visual, portadas, carga inicial de lanzamiento e integración web directa (pago único de montaje; sin gestión mensual).',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 80000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Montaje Único',
  },
  {
    code: 'ADS-META',
    category: 'media-rrss',
    title: 'Setup Técnico Campaña Meta Ads / Google Ads',
    defaultDesc: 'Configuración de arquitectura publicitaria de captación inmobiliaria, segmentación por comunas objetivo y eventos de conversión WhatsApp (no incluye inversión directa en pauta).',
    unit: 'Setup',
    defaultQty: 1,
    unitPrice: 95000,
    internalCost: 25000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Pauta Ads',
  },
  {
    code: 'B2B-INMO',
    category: 'media-rrss',
    title: 'Pack B2B Inmobiliaria / Corredora Multi-Propiedad',
    defaultDesc: 'Producción audiovisual estandarizada para cartera de corredoras y constructoras: tomas aéreas 4K, fotografía de tierra y cápsulas listas para publicación comercial.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 250000,
    internalCost: 60000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Convenio B2B',
  },

  // 5. Logistica y Costos Operacionales
  {
    code: 'LOG-ZONA2',
    category: 'operacional',
    title: 'Traslado Operacional Puerto Varas / Llanquihue / Frutillar',
    defaultDesc: 'Costo operacional de movilización ida y vuelta desde base Puerto Montt hacia corredor Lago Llanquihue (combustible, peajes y tiempo de traslado).',
    unit: 'Viaje',
    defaultQty: 1,
    unitPrice: 25000,
    internalCost: 15000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Costo Op. Zona 2',
  },
  {
    code: 'LOG-ZONA3',
    category: 'operacional',
    title: 'Traslado Regional Osorno / Chiloé Norte / Carretera Austral',
    defaultDesc: 'Desplazamiento vehicular de equipo técnico fuera del radio Puerto Montt dentro de la Región de Los Lagos (combustible y peajes troncales ida y vuelta).',
    unit: 'Viaje',
    defaultQty: 1,
    unitPrice: 55000,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Costo Op. Regional',
  },
  {
    code: 'LOG-TRANSB',
    category: 'operacional',
    title: 'Cruce Transbordador Canal de Chacao / Barcazas',
    defaultDesc: 'Costo operacional de embarque vehicular y equipo técnico ida y vuelta en Canal de Chacao y/o conectividad insular (Lemuy, Quinchao, Calbuco o Hualaihué).',
    unit: 'Ida/Vta',
    defaultQty: 1,
    unitPrice: 38000,
    internalCost: 32000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Barcaza / Isla',
  },
  {
    code: 'LOG-INTER',
    category: 'operacional',
    title: 'Viático & Traslado Terreno Interregional (Los Ríos / Araucanía / Aysén)',
    defaultDesc: 'Logística vehicular de larga distancia, combustible y peajes para producciones fuera de la Región de Los Lagos por jornada de desplazamiento o faena.',
    unit: 'Día',
    defaultQty: 1,
    unitPrice: 120000,
    internalCost: 85000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Interregional',
  },
  {
    code: 'LOG-HOSP',
    category: 'operacional',
    title: 'Alojamiento y Alimentación Equipo en Terreno',
    defaultDesc: 'Viático operacional de pernoctación y raciones de alimentación en terreno cuando la ventana climática o distancia exige estadía por noche.',
    unit: 'Noche',
    defaultQty: 1,
    unitPrice: 65000,
    internalCost: 50000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Viático Terreno',
  },
  {
    code: 'LOG-EXPRESS',
    category: 'operacional',
    title: 'Prioridad Entrega Express 24 Horas Hábiles',
    defaultDesc: 'Procesamiento prioritario en estudio de edición, etalonaje y despliegue web para entrega operativa garantizada dentro de 24 horas hábiles tras el rodaje.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 30000,
    internalCost: 0,
    defaultTax: 'IVA 19% Vta',
    badge: 'Prioridad 24h',
  },
  {
    code: 'ITEM-CUSTOM',
    category: 'operacional',
    title: 'Servicio Especial / Ítem Personalizado a Medida',
    defaultDesc: 'Descripción técnica editable para incorporar prestaciones complementarias, horas adicionales de postproducción o logística específica del proyecto.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 0,
    internalCost: 0,
    defaultTax: 'IVA 19% Vta',
    badge: 'Libre Edición',
  },

  // 6. Bonificaciones
  {
    code: 'BONO-PACK',
    category: 'descuentos',
    title: 'Descuento Comercial Pack Integral',
    defaultDesc: 'Bonificación comercial aplicada por contratación conjunta de módulos llave en mano en una misma orden de trabajo.',
    unit: 'Unid.',
    defaultQty: 1,
    unitPrice: -39990,
    internalCost: 0,
    defaultTax: 'IVA 19% Vta',
    badge: 'Bonificación -$',
  },
];

const DEFAULT_TERMS = {
  paymentTitle: 'Forma de Pago y Plazo:',
  paymentText: '50% de anticipo contra factura SII para iniciar optimización, cuentas y reserva de vuelo; 50% saldo contra entrega operativa en 3 a 5 días hábiles tras rodaje pendiente y confirmación WhatsApp. Incluye 2 rondas de ajustes menores en 10 días.',
  warrantyTitle: 'Garantía, Propiedad y Notas:',
  warrantyText: 'Reprogramación climática sin costo previa al viaje. Cesión comercial y entrega total de accesos sujeta al pago del 100% (Ley N° 17.336). Administración mensual de redes, pauta publicitaria o traslados no detallados se cotizan aparte. Vigencia 15 días; jurisdicción Puerto Montt.',
  bankNote: 'Transferencia Factura Afecta SII a nombre de AUSTRALDRONE SPA (RUT 78.450.273-2) — solicitar datos bancarios actualizados vía WhatsApp oficial.',
};

const PRESETS = [
  {
    id: 'blank',
    name: 'Nueva Cotización en Blanco',
    quote: {
      project: 'Producción Digital e Inmobiliaria',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: '',
        address: '',
        cityRegion: 'Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      items: [],
    },
  },
  {
    id: 'lemuy',
    name: 'Pack Multipropiedad (Ejemplo Lemuy $450k Neto)',
    quote: {
      number: 'COT-AD-2026-RN004',
      project: 'Remanso Natural (4 Propiedades)',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: 'Barraza Leemhuis Cristian Rudy',
        address: 'Isla Lemuy, Puqueldón',
        cityRegion: 'Chiloé, Región de Los Lagos',
        country: 'Chile',
        rut: '8.340.587-2',
      },
      items: [
        {
          code: 'WEB-MULTI',
          title: 'Ecosistema Web "Remanso Natural" + Dominio 1 Año',
          desc: 'Portal Maestro + 4 Sitios Web independientes (Lemuy 5.200 m², 5 ha, Taucolón 15,93 ha y Depto. Villarrica), marca y emblema propio, comparador, 54 fotos con zoom, 16 videos 4K, 4 estaciones de clima en vivo, mapas Waze/GPS y alojamiento Cloud sin arriendo.',
          qty: 4,
          unit: 'Sitio',
          unitPrice: 160000,
          discountPct: 53.13,
          floorEnabled: true,
          floorTotal: 300000,
          tax: 'IVA 19% Vta',
          internalCost: 65000,
        },
        {
          code: 'SEO-IA',
          title: 'Posicionamiento Google & Motores de Inteligencia Artificial',
          desc: 'Optimización Isla Lemuy / Chiloé para Google y asistentes IA (ChatGPT, Perplexity, Gemini): índice técnico IA, mapa completo del sitio con precios vigentes, alta Search Console / Bing y activación WhatsApp directo.',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 50000,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 10000,
        },
        {
          code: 'RRSS-PACK',
          title: 'Creación e Integración de Redes Sociales',
          desc: 'Apertura y diseño desde cero de Instagram, Facebook y YouTube ("Remanso Natural"), portadas, carga inicial de lanzamiento e integración directa en las 5 páginas web (pago único de montaje; sin gestión mensual).',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 80000,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 20000,
        },
        {
          code: 'DRON-5K',
          title: 'Producción Aérea Dron 4K — Parcela "Casa" (5.200 m²)',
          desc: 'Captura aérea 4K (tramo hasta 5.000 m²), edición con rótulos de atributos e integración directa en ficha web y redes.',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 59990,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 15000,
        },
        {
          code: 'BONO-PACK',
          title: 'Descuento Comercial Pack Integral',
          desc: 'Bonificación aplicada por contratación conjunta de los 4 módulos llave en mano.',
          qty: 1,
          unit: 'Unid.',
          unitPrice: -39990,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 0,
        },
      ],
    },
  },
  {
    id: 'mp_basico',
    name: 'Pack MasterPlan 360° Básico + Dron 5 Ha',
    quote: {
      project: 'Loteo MasterPlan 360° Básico',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: '',
        address: '',
        cityRegion: 'Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      catalogCodes: ['MP360-BASE', 'DRON-5HA', 'REELS-PACK', 'LOG-ZONA2'],
    },
  },
  {
    id: 'mp_premium',
    name: 'Pack MasterPlan 360° Premium Full IA + Cine 4K',
    quote: {
      project: 'Proyecto MasterPlan 360° Premium IA',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: '',
        address: '',
        cityRegion: 'Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      catalogCodes: ['MP360-PREM', 'DRON-CINE', 'SEO-IA', 'MP360-ADMIN', 'LOG-ZONA3'],
    },
  },
  {
    id: 'parcela_std',
    name: 'Pack Venta Parcela (Landing + Dron + Foto)',
    quote: {
      project: 'Comercialización Parcela Individual',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: '',
        address: '',
        cityRegion: 'Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      catalogCodes: ['WEB-LANDING', 'DRON-5K', 'FOTO-TIERRA', 'SEO-IA'],
    },
  },
];

async function supabaseRequest(path, options = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;

  const base = url.replace(/\/+$/, '');
  const resp = await fetch(`${base}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(`Supabase HTTP ${resp.status}: ${text.slice(0, 140)}`);
  }

  const text = await resp.text();
  return text ? JSON.parse(text) : [];
}

async function fetchCloudQuotes() {
  const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return { storageMode: 'local', quotes: [] };
  }
  try {
    const rows = await supabaseRequest(`${table}?select=id,quote_number,client_name,total_clp,payload,updated_at&order=updated_at.desc&limit=100`);
    const quotes = Array.isArray(rows)
      ? rows.map((r) => ({ ...(r.payload || {}), id: r.id, updatedAt: r.updated_at }))
      : [];
    return { storageMode: 'supabase', quotes };
  } catch (err) {
    return { storageMode: 'local', cloudWarning: err.message, quotes: [] };
  }
}

async function saveCloudQuote(quote) {
  const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return { storageMode: 'local', saved: false };
  }
  const id = String(quote.id || '').trim();
  if (!id) throw new Error('ID de cotización inválido.');

  const row = {
    id,
    quote_number: String(quote.number || ''),
    client_name: String((quote.client && quote.client.name) || ''),
    total_clp: Number(quote._total || 0),
    payload: quote,
    updated_at: new Date().toISOString(),
  };

  await supabaseRequest(`${table}?on_conflict=id`, {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: row,
  });
  return { storageMode: 'supabase', saved: true };
}

async function deleteCloudQuote(id) {
  const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return { storageMode: 'local', deleted: false };
  }
  const safeId = encodeURIComponent(String(id || '').trim());
  if (!safeId) throw new Error('ID requerido.');
  await supabaseRequest(`${table}?id=eq.${safeId}`, { method: 'DELETE' });
  return { storageMode: 'supabase', deleted: true };
}

function buildWorkspacePayload(cloudState) {
  return {
    emitter: EMITTER_CONFIG,
    categories: CATEGORIES,
    catalog: CATALOG_ITEMS,
    presets: PRESETS,
    defaultTerms: DEFAULT_TERMS,
    cloudQuotes: cloudState.quotes || [],
    storageMode: cloudState.storageMode || 'local',
    cloudWarning: cloudState.cloudWarning || null,
  };
}

module.exports = async (req, res) => {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const adminKey = String(process.env.ADMIN_KEY || '').trim();
  if (!adminKey) {
    return res.status(503).json({
      ok: false,
      code: 'not_configured',
      error: 'ADMIN_KEY no está configurada en las variables de entorno de Vercel.',
    });
  }

  let body = {};
  if (req.method === 'POST' || req.method === 'DELETE') {
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body || '{}');
      } catch (_) {
        return res.status(400).json({ ok: false, error: 'JSON inválido en la solicitud.' });
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body;
    }
  }

  const url = new URL(req.url, 'http://localhost');
  const action = String(url.searchParams.get('action') || body.action || 'auth').trim();

  if (!isAuthorized(req, adminKey)) {
    return res.status(401).json({
      ok: false,
      code: 'unauthorized',
      error: 'Credenciales de administrador inválidas o sesión expirada.',
    });
  }

  try {
    const session = signSessionToken(adminKey);

    if (action === 'auth' || action === 'bootstrap') {
      const cloudState = await fetchCloudQuotes();
      return res.status(200).json({
        ok: true,
        token: session.token,
        expiresAt: session.expiresAt,
        workspace: buildWorkspacePayload(cloudState),
      });
    }

    if (action === 'list_quotes' && req.method === 'GET') {
      const cloudState = await fetchCloudQuotes();
      return res.status(200).json({
        ok: true,
        storageMode: cloudState.storageMode,
        quotes: cloudState.quotes,
      });
    }

    if (action === 'save_quote' && req.method === 'POST') {
      if (!body.quote || typeof body.quote !== 'object') {
        return res.status(400).json({ ok: false, error: 'Datos de cotización faltantes.' });
      }
      const result = await saveCloudQuote(body.quote);
      return res.status(200).json({ ok: true, ...result });
    }

    if (action === 'delete_quote' && (req.method === 'DELETE' || req.method === 'POST')) {
      const targetId = url.searchParams.get('id') || body.id;
      const result = await deleteCloudQuote(targetId);
      return res.status(200).json({ ok: true, ...result });
    }

    return res.status(400).json({ ok: false, error: `Acción no soportada: ${action}` });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'Error interno procesando solicitud admin.',
    });
  }
};
