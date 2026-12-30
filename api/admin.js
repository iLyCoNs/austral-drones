'use strict';

const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

const SESSION_TTL_SECONDS = 12 * 3600;
const INDEXNOW_KEY = String(process.env.INDEXNOW_KEY || '8958514e013534f5a4a2b1d16fb80d4c').trim();
const RADAR_SETTINGS_ID = '__ad_radar_settings__';
const CLARITY_ID_RE = /^[a-z0-9_-]{6,32}$/i;
const PUBLIC_SITE_PAGES = [
  { path: '/', url: 'https://australdrone.cl/', expectedGeo: 'CL' },
  { path: '/servicio-grabacion-dron-puerto-montt.html', url: 'https://australdrone.cl/servicio-grabacion-dron-puerto-montt.html', expectedGeo: 'CL' },
  { path: '/dron-osorno-rio-bueno-campos.html', url: 'https://australdrone.cl/dron-osorno-rio-bueno-campos.html', expectedGeo: 'CL' },
  { path: '/dron-valdivia-los-rios-parcelas-campos.html', url: 'https://australdrone.cl/dron-valdivia-los-rios-parcelas-campos.html', expectedGeo: 'CL' },
  { path: '/dron-chiloe-parcelas-campos.html', url: 'https://australdrone.cl/dron-chiloe-parcelas-campos.html', expectedGeo: 'CL' },
  { path: '/dron-hornopiren-carretera-austral.html', url: 'https://australdrone.cl/dron-hornopiren-carretera-austral.html', expectedGeo: 'CL' },
  { path: '/seguimiento-avance-obras-dron-chile.html', url: 'https://australdrone.cl/seguimiento-avance-obras-dron-chile.html', expectedGeo: 'CL' },
  { path: '/masterplan360.html', url: 'https://australdrone.cl/masterplan360.html', expectedGeo: 'CL' },
  { path: '/vender-sin-corredora.html', url: 'https://australdrone.cl/vender-sin-corredora.html', expectedGeo: 'CL' },
  { path: '/como-vender-sin-corredor-chile.html', url: 'https://australdrone.cl/como-vender-sin-corredor-chile.html', expectedGeo: 'CL' },
  { path: '/landing-page-vender-terreno-sin-corredores.html', url: 'https://australdrone.cl/landing-page-vender-terreno-sin-corredores.html', expectedGeo: 'CL' },
  { path: '/agenda.html', url: 'https://australdrone.cl/agenda.html', expectedGeo: 'CL' },
];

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
  email: 'info@australdrone.cl',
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
  { id: 'adicionales-dron', label: 'Adicionales Grabación' },
  { id: 'media-rrss', label: 'Foto, Reels & RRSS' },
  { id: 'operacional', label: 'Producción & Logística' },
  { id: 'descuentos', label: 'Bonificaciones' },
];

const CATALOG_ITEMS = [
  // 1. Web, Landing & IA
  {
    code: 'WEB-LANDING',
    category: 'web-ia',
    title: 'Base Digital: Landing Page (1 Propiedad) + Dominio 1 Año',
    defaultDesc: 'Sitio web exclusivo de venta directa para 1 propiedad con ficha técnica interactiva, galería zoom, mapa satelital GPS, botón directo a WhatsApp, dominio anual y alojamiento Cloud sin arriendo.',
    unit: 'Sitio',
    defaultQty: 1,
    unitPrice: 160000,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Base Digital $160k',
  },
  {
    code: 'WEB-MULTI',
    category: 'web-ia',
    title: 'Ecosistema Web Multipropiedad (Portal + Sitios Dedicados)',
    defaultDesc: 'Desarrollo integral multi-propiedad (no landing simple de 1 ficha): Portal Maestro + 4 sub-sitios independientes (~5 páginas y +6.300 líneas de desarrollo a medida), comparador técnico, calculadoras UF/CLP, galerías zoom, videos 4K, clima en vivo y mapas GPS. Ahorro >53% frente a 4 sitios de $160.000 c/u ($640.000) -> $300.000 base.',
    unit: 'Sitio',
    defaultQty: 4,
    unitPrice: 160000,
    internalCost: 65000,
    defaultTax: 'IVA 19% Vta',
    floorEnabled: true,
    floorTotal: 300000,
    badge: 'Base $300.000+',
  },
  {
    code: 'DOM-CL-1A',
    category: 'web-ia',
    title: 'Registro Dominio Oficial .CL por 1 Año (NIC Chile)',
    defaultDesc: 'Inscripción oficial de dominio .cl en NIC Chile (nic.cl) por 1 año a nombre del titular con configuración DNS y SSL automático. Tarifa oficial vigente exenta de IVA: $9.990 por 1 año (referencia 2 años: $19.980).',
    unit: 'Año',
    defaultQty: 1,
    unitPrice: 9990,
    internalCost: 9990,
    defaultTax: 'Exento',
    badge: 'NIC.cl $9.990 Exento',
  },
  {
    code: 'PACK-DUENO-PRO',
    category: 'web-ia',
    title: 'Pack Dueño Pro (Web + Dron 4K + 15 Fotos Tierra + Video RRSS)',
    defaultDesc: 'Solución llave en mano para venta directa sin comisión de corretaje: Landing Page exclusiva + dominio anual + filmación aérea Dron 4K + 15 fotos terrestres HDR + 1 video vertical RRSS.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 320000,
    internalCost: 85000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Más Vendido $320k',
  },
  {
    code: 'PACK-MAX-IA',
    category: 'web-ia',
    title: 'Pack Máxima Conversión & IA (Dueño Pro + Chatbot IA + Setup Ads)',
    defaultDesc: 'Todo el Pack Dueño Pro integrado con Asistente Chatbot IA 24/7 entrenado en los datos de la propiedad para precalificar compradores y setup estratégico de campaña Meta Ads.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 480000,
    internalCost: 115000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Full IA $480k',
  },
  {
    code: 'WEB-CORP',
    category: 'web-ia',
    title: 'Web Corporativa Inmobiliaria / Corredora + SEO Técnico',
    defaultDesc: 'Sitio multipágina profesional para inmobiliaria, corredora o constructora con catálogo de propiedades, captura directa WhatsApp, SSL y dominio anual incluido.',
    unit: 'Sitio',
    defaultQty: 1,
    unitPrice: 320000,
    internalCost: 75000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Corporativo',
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
    title: 'Asistente / Chatbot IA Inmobiliario WhatsApp & Web 24/7',
    defaultDesc: 'Agente conversacional entrenado con superficies, deslindes, valores y condiciones del proyecto para precalificar clientes automáticamente y derivar cierres al equipo comercial.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 80000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Chatbot IA 24/7',
  },
  {
    code: 'WEB-RENEW',
    category: 'web-ia',
    title: 'Renovación Anual Cloud + Dominio + SSL',
    defaultDesc: 'Renovación oficial de dominio web por 12 meses, continuidad de alojamiento Cloud Serverless de alta velocidad, certificado de seguridad SSL y soporte de vigencia anual.',
    unit: 'Año',
    defaultQty: 1,
    unitPrice: 45000,
    internalCost: 22000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Renovación $45k',
  },

  // 2. MasterPlan 360
  {
    code: 'MP360-ADDON',
    category: 'masterplan',
    title: 'MasterPlan 360° Lite (Módulo Complementario Web)',
    defaultDesc: 'Visor aéreo 360° interactivo integrado sobre página web o landing existente con marcación de polígono maestro, dock informativo con puntos de interés cercanos (colegios, comisarías, hospital, comercio y rutas) y acceso directo WhatsApp.',
    unit: 'Mód.',
    defaultQty: 1,
    unitPrice: 180000,
    internalCost: 55000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Complemento +$180k',
  },
  {
    code: 'MP360-BASE',
    category: 'masterplan',
    title: 'MasterPlan 360° Básico (Sin Módulos IA — hasta 30 lotes)',
    defaultDesc: 'Recorrido virtual aéreo panorámico 360° interactivo hasta 30 lotes con trazado de polígono maestro y deslindes, estado en tiempo real (Disponible / Reservado / Vendido), dock informativo interactivo con puntos de interés cercanos (colegios, comisarías, hospital, comercio y accesos) y contacto WhatsApp.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 490000,
    internalCost: 140000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Base $490.000',
  },
  {
    code: 'MP360-BASE-L',
    category: 'masterplan',
    title: 'MasterPlan 360° Básico Loteo Extenso (31 a 80 Lotes)',
    defaultDesc: 'Plataforma interactiva para loteos extensos sin IA: Smart Pins por estado, precios UF/CLP al día, ficha en 1 clic, dock informativo de entorno con puntos de interés cercanos (colegios, comisarías, hospitales, supermercados y accesos), clima en vivo, mapas GPS y Panel Admin autogestionable.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 690000,
    internalCost: 175000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Loteo Extenso $690k',
  },
  {
    code: 'MP360-PREM',
    category: 'masterplan',
    title: 'MasterPlan 360° Premium Full IA (hasta 30 lotes)',
    defaultDesc: 'Recorrido virtual aéreo 360° completo con Agente IA Asesor 24/7 conectado a cada lote, dock informativo interactivo con puntos de interés cercanos (colegios, comisarías, hospital, comercio y turismo con distancias), agenda de visitas automatizada, calculadora financiera y clima en vivo.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 790000,
    internalCost: 210000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Premium IA $790k',
  },
  {
    code: 'MP360-PREM-L',
    category: 'masterplan',
    title: 'MasterPlan 360° Premium Copiloto IA Loteo Extenso (31 a 80 Lotes)',
    defaultDesc: 'Experiencia completa para grandes desarrollos: Tours Virtuales Guiados + Copiloto IA Asesor 24/7 en vivo + Dock Informativo con Puntos de Interés Cercanos (colegios, comisarías, hospitales, comercio y atractivos turísticos) + Calculadora Financiera + Calendario de Visitas + Panel Admin.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 1190000,
    internalCost: 280000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Full IA $1.19M',
  },
  {
    code: 'MP360-LOT',
    category: 'masterplan',
    title: 'Trazado y Ficha Adicional Lotes Extra',
    defaultDesc: 'Levantamiento visual, vectorización individual de polígono y carga de ficha comercial (superficie, rol, precio y estado) por cada lote adicional sobre el tramo contratado.',
    unit: 'Lote',
    defaultQty: 10,
    unitPrice: 8000,
    internalCost: 1500,
    defaultTax: 'IVA 19% Vta',
    badge: 'Por Lote Extra',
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

  // 3. Dron 4K & FPV (Grabación Base Limpia — Adicionales a Solicitud del Cliente)
  {
    code: 'DRON-5K',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Sitio hasta 5.000 m²',
    defaultDesc: 'Rodaje aéreo 4K HDR en terreno para superficie de hasta 5.000 m² (0,5 ha). Incluye 1 video vertical 4K con montaje audiovisual base, corrección de color y entrega digital en alta definición.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 59999,
    internalCost: 15000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Hasta 5.000 m²',
  },
  {
    code: 'DRON-2HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Parcela 0,5 a 2 Hectáreas',
    defaultDesc: 'Rodaje aéreo 4K HDR en terreno para parcelas de 0,5 a 2 hectáreas destacando topografía, accesos y entorno. Incluye 2 videos verticales 4K con montaje audiovisual base, corrección de color y entrega digital.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 129999,
    internalCost: 25000,
    defaultTax: 'IVA 19% Vta',
    badge: '0,5 a 2 Ha',
  },
  {
    code: 'DRON-5HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo 2 a 5 Hectáreas',
    defaultDesc: 'Rodaje aéreo 4K HDR en terreno de 2 a 5 hectáreas destacando relieve, accesos, orientación y entorno natural. Incluye 2 videos 4K con montaje base (1 panorámico 16:9 + 1 vertical 9:16) y corrección de color.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 199999,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: '2 a 5 Ha',
  },
  {
    code: 'DRON-10HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo / Loteo 5 a 10 Ha',
    defaultDesc: 'Cobertura aérea 4K HDR en terreno para campos o loteos de 5 a 10 hectáreas. Incluye 2 videos 4K con montaje audiovisual base (1 panorámico 16:9 + 1 vertical 9:16), corrección de color y entrega digital.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 249999,
    internalCost: 42000,
    defaultTax: 'IVA 19% Vta',
    badge: '5 a 10 Ha',
  },
  {
    code: 'DRON-20HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo / Loteo 10 a 20 Ha',
    defaultDesc: 'Jornada extendida de grabación aérea 4K HDR para campos o loteos de 10 a 20 hectáreas. Incluye 3 videos 4K con montaje audiovisual base (1 panorámico 16:9 + 2 verticales 9:16) y corrección de color.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 329999,
    internalCost: 55000,
    defaultTax: 'IVA 19% Vta',
    badge: '10 a 20 Ha',
  },
  {
    code: 'DRON-50HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Fundo 20 a 50 Hectáreas',
    defaultDesc: 'Cobertura aérea exhaustiva 4K HDR para fundos de 20 a 50 hectáreas. Incluye 4 videos 4K con montaje audiovisual base (1 master panorámico 16:9 + 3 cápsulas verticales 9:16) y corrección de color.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 449999,
    internalCost: 70000,
    defaultTax: 'IVA 19% Vta',
    badge: '20 a 50 Ha',
  },
  {
    code: 'DRON-50PLUS',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Fundo sobre 50 Hectáreas',
    defaultDesc: 'Producción aérea 4K HDR de gran extensión para fundos, estancias o loteos mayores a 50 hectáreas. Incluye 2 videos panorámicos 16:9 + 4 cápsulas verticales 9:16 con montaje base y corrección de color.',
    unit: 'Proy.',
    defaultQty: 1,
    unitPrice: 599999,
    internalCost: 95000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Desde $599.999',
  },
  {
    code: 'DRON-CINE',
    category: 'dron',
    title: 'Filmación Cinematográfica 4K HDR (Narrativa Publicitaria)',
    defaultDesc: 'Rodaje aéreo cinematográfico 4K HDR con movimientos de cámara planificados, montaje narrativo de alto impacto y etalonaje de color profesional.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 220000,
    internalCost: 45000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Cinematic $220k',
  },
  {
    code: 'TURISMO-CAB',
    category: 'dron',
    title: 'Pack Cabañas, Lodges & Hotelería (Aéreo + FPV Interior)',
    defaultDesc: 'Producción orientada a reservas directas (Airbnb / Booking / web): tomas aéreas del entorno natural más vuelo FPV interior continuo con protección de hélices y piezas verticales.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 260000,
    internalCost: 70000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Turismo / Lodges',
  },

  // 3B. Servicios Únicos Adicionales de Grabación & Postproducción (a Solicitud del Cliente)
  {
    code: 'ADD-DESL-5K',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Sitio ≤ 5.000 m²',
    defaultDesc: 'Postproducción de seguimiento de cámara 3D (Motion Tracking en After Effects) demarcando el perímetro referencial sobre video 4K en movimiento para sitio de hasta 5.000 m² (0,5 ha), según plano o coordenadas aportadas.',
    unit: 'Parcela',
    defaultQty: 1,
    unitPrice: 25000,
    internalCost: 8000,
    defaultTax: 'IVA 19% Vta',
    badge: '≤ 0,5 Ha +$25k',
  },
  {
    code: 'ADD-DESL-2HA',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Parcela 0,5 a 2 Ha',
    defaultDesc: 'Postproducción avanzada de Motion Tracking 3D en After Effects para parcelas de 0,5 a 2 hectáreas: ajuste de vértices sobre relieve y vegetación en tomas aéreas en movimiento según plano o archivo KMZ.',
    unit: 'Parcela',
    defaultQty: 1,
    unitPrice: 45000,
    internalCost: 15000,
    defaultTax: 'IVA 19% Vta',
    badge: '0,5 a 2 Ha +$45k',
  },
  {
    code: 'ADD-DESL-5HA',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Campo 2 a 5 Ha',
    defaultDesc: 'Edición pesada de Motion Tracking 3D en After Effects para predios de 2 a 5 hectáreas: trazado animado de polígono multi-vértice sobre vuelos panorámicos con compensación de perspectiva y pendiente.',
    unit: 'Predio',
    defaultQty: 1,
    unitPrice: 65000,
    internalCost: 22000,
    defaultTax: 'IVA 19% Vta',
    badge: '2 a 5 Ha +$65k',
  },
  {
    code: 'ADD-DESL-10HA',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Campo 5 a 10 Ha',
    defaultDesc: 'Postproducción VFX en After Effects para campos o loteos de 5 a 10 hectáreas: seguimiento 3D de perímetro extenso, quebradas/esteros y ajuste sobre relieve en múltiples tomas de gran altitud.',
    unit: 'Predio',
    defaultQty: 1,
    unitPrice: 90000,
    internalCost: 30000,
    defaultTax: 'IVA 19% Vta',
    badge: '5 a 10 Ha +$90k',
  },
  {
    code: 'ADD-DESL-20HA',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Campo 10 a 20 Ha',
    defaultDesc: 'Horas dedicadas de composición y Motion Tracking 3D en After Effects para predios de 10 a 20 hectáreas sobre múltiples pasadas aéreas (16:9 y 9:16), cruzando plano topográfico o archivo KMZ.',
    unit: 'Predio',
    defaultQty: 1,
    unitPrice: 120000,
    internalCost: 40000,
    defaultTax: 'IVA 19% Vta',
    badge: '10 a 20 Ha +$120k',
  },
  {
    code: 'ADD-DESL-50HA',
    category: 'adicionales-dron',
    title: 'Trazado Motion Tracking Deslindes (After Effects) — Fundo 20 a 50+ Ha',
    defaultDesc: 'Composición VFX de gran escala en After Effects para fundos desde 20 a más de 50 hectáreas: demarcación animada de linderos extensos, riberas y sectores en tomas de alta altitud (ajustable según vértices).',
    unit: 'Fundo',
    defaultQty: 1,
    unitPrice: 160000,
    internalCost: 55000,
    defaultTax: 'IVA 19% Vta',
    badge: '20 a 50+ Ha +$160k',
  },
  {
    code: 'ADD-ROTULOS',
    category: 'adicionales-dron',
    title: 'Rótulos de Superficie, Rol y Atributos Comerciales',
    defaultDesc: 'Integración de rótulos gráficos animados en pantalla con datos clave solicitados por el cliente: superficie (m² / ha), rol propio, factibilidad de agua/luz, accesos y atributos del inmueble.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 15000,
    internalCost: 3000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Rótulos +$15k',
  },
  {
    code: 'ADD-MUSICA',
    category: 'adicionales-dron',
    title: 'Música Sin Derechos de Autor (Libre Copyright) o Entrega Limpia RRSS',
    defaultDesc: 'Musicalización con pista sin derechos de autor (libre de bloqueos para Web, YouTube, WhatsApp y pauta), o entrega limpia con corte rítmico para elegir audio nativo directo dentro del editor de Instagram/TikTok (negociable).',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 10000,
    internalCost: 2500,
    defaultTax: 'IVA 19% Vta',
    badge: 'Audio Libre RRSS',
  },
  {
    code: 'ADD-CONTACTO',
    category: 'adicionales-dron',
    title: 'Cierre Gráfico y Contacto Directo en Pantalla',
    defaultDesc: 'Diseño e inserción de tarjeta visual y llamado a la acción con teléfono, WhatsApp directo, correo o logotipo del propietario/proyecto en pantalla para captación directa.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 10000,
    internalCost: 2000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Contacto +$10k',
  },
  {
    code: 'ADD-FOTOS-3HDR',
    category: 'adicionales-dron',
    title: 'Set 3 Fotografías Aéreas Panorámicas HDR (por Parcela)',
    defaultDesc: 'Captura aérea dedicada y revelado digital HDR de 3 fotografías panorámicas en alta resolución (distintas alturas y ángulos) por parcela o sector, listas para portales y ficha comercial.',
    unit: 'Parcela',
    defaultQty: 1,
    unitPrice: 25000,
    internalCost: 5000,
    defaultTax: 'IVA 19% Vta',
    badge: '3 Fotos HDR +$25k',
  },
  {
    code: 'ADD-VOZ-IA',
    category: 'adicionales-dron',
    title: 'Locución Comercial / Voz en Off con Inteligencia Artificial',
    defaultDesc: 'Redacción de guión comercial persuasivo y narración en off generada con Inteligencia Artificial de voz natural y dicción clara, ecualizada y masterizada sobre el video 4K.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 25000,
    internalCost: 5000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Voz en Off IA +$25k',
  },
  {
    code: 'ADD-SUBTITULOS',
    category: 'adicionales-dron',
    title: 'Subtítulos Dinámicos Sincronizados (Complemento Voz en Off)',
    defaultDesc: 'Transcripción y animación de subtítulos dinámicos sincronizados en pantalla para maximizar retención en reproducciones sin sonido en Instagram Reels, TikTok y Facebook.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 15000,
    internalCost: 3000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Subtítulos +$15k',
  },

  // 4. Foto, Reels & RRSS
  {
    code: 'FOTO-TIERRA',
    category: 'media-rrss',
    title: 'Fotografía Terrestre HDR Exteriores & Interiores',
    defaultDesc: 'Levantamiento fotográfico en terreno con óptica gran angular profesional para fachadas, accesos, miradores e interiores habitacionales con revelado digital HDR.',
    unit: 'Sesión',
    defaultQty: 1,
    unitPrice: 75000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Foto Tierra $75k',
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
    badge: '3 Reels 9:16',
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
    title: 'Setup & Segmentación Campaña Meta / Google Ads',
    defaultDesc: 'Configuración estratégica de campaña publicitaria inmobiliaria con segmentación geográfica por poder adquisitivo y eventos de conversión WhatsApp (no incluye saldo de pauta).',
    unit: 'Setup',
    defaultQty: 1,
    unitPrice: 70000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Setup Ads $70k',
  },
  {
    code: 'B2B-INMO',
    category: 'media-rrss',
    title: 'Pack Corredoras Mensual (Contenido Multi-Propiedad)',
    defaultDesc: 'Suscripción / pack B2B mensual para corredoras de propiedades con cartera activa: captura múltiple en terreno, reels verticales, edición optimizada y material listo para portal y RRSS.',
    unit: 'Mes',
    defaultQty: 1,
    unitPrice: 250000,
    internalCost: 60000,
    defaultTax: 'IVA 19% Vta',
    badge: 'B2B $250k',
  },
  {
    code: 'B2B-ELITE',
    category: 'media-rrss',
    title: 'Pack Inmobiliaria Elite (Cinematic + FPV + Prioridad)',
    defaultDesc: 'Plan corporativo mensual para inmobiliarias con proyectos de alto estándar: rodaje cinematográfico 4K, recorridos FPV inmersivos, prioridad de agenda y entrega express prioritaria.',
    unit: 'Mes',
    defaultQty: 1,
    unitPrice: 450000,
    internalCost: 110000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Elite $450k-$800k',
  },

  // 5. Producción & Logística Unificada
  {
    code: 'LOGISTICA',
    category: 'operacional',
    title: 'Logística Operacional',
    defaultDesc: 'Cobertura operacional en terreno y coordinación integral de desplazamiento técnico desde base Puerto Montt hacia la ubicación del proyecto.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 30000,
    internalCost: 20000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Calculadora Real',
  },
  {
    code: 'LOG-GOLDEN',
    category: 'operacional',
    title: 'Jornada Amanecer / Atardecer (Luz Dorada)',
    defaultDesc: 'Reserva de ventana técnica especial al amanecer o atardecer para capturar iluminación cálida cinematográfica y contrastes escénicos en el proyecto.',
    unit: 'Jor.',
    defaultQty: 1,
    unitPrice: 30000,
    internalCost: 10000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Hora Dorada $30k',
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
    badge: 'Express 24h',
  },
  {
    code: 'ITEM-CUSTOM',
    category: 'operacional',
    title: 'Servicio Especial / Ítem Personalizado a Medida',
    defaultDesc: 'Descripción técnica editable para incorporar prestaciones complementarias, horas adicionales de postproducción o alcance específico del proyecto.',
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

const LOGISTICS_CONFIG = {
  origin: {
    name: 'Puerto Montt (Base Casa Matriz)',
    lat: -41.4596,
    lon: -72.9776,
  },
  defaults: {
    fuelPricePerLiter: 1647,
    kmPerLiter: 11.0,
    wearPerKm: 55,
    avgSpeedKmh: 72,
    mealShortTrip: 0,
    mealMediumTrip: 15000,
    mealLongTrip: 28000,
    lodgingPerNight: 50000,
    commercialMarginFactor: 1.15,
    freeUrbanRadiusKmOneWay: 12,
  },
  locations: [
    // Radio Puerto Montt & Cercanías
    { id: 'puerto-montt', zone: 'Radio Puerto Montt', name: 'Puerto Montt Urbano / Mirasol / Valle Volcanes', lat: -41.4693, lon: -72.9424, roadKmOneWay: 6, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'alerce', zone: 'Radio Puerto Montt', name: 'Alerce', lat: -41.3944, lon: -72.9056, roadKmOneWay: 12, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'chamiza', zone: 'Radio Puerto Montt', name: 'Chamiza / Piedra Azul', lat: -41.4820, lon: -72.8150, roadKmOneWay: 15, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'metri', zone: 'Radio Puerto Montt', name: 'Metri / Chaicas', lat: -41.5880, lon: -72.7120, roadKmOneWay: 28, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'lenca', zone: 'Radio Puerto Montt', name: 'Lenca', lat: -41.6160, lon: -72.6620, roadKmOneWay: 34, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'calbuco', zone: 'Radio Puerto Montt', name: 'Calbuco', lat: -41.7731, lon: -73.1303, roadKmOneWay: 57, tollsRoundTrip: 1800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'pargua', zone: 'Radio Puerto Montt', name: 'Pargua', lat: -41.7912, lon: -73.4628, roadKmOneWay: 58, tollsRoundTrip: 2200, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'maullin', zone: 'Radio Puerto Montt', name: 'Maullín', lat: -41.6175, lon: -73.5986, roadKmOneWay: 74, tollsRoundTrip: 2200, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },

    // Cuenca Lago Llanquihue & Precordillera
    { id: 'puerto-varas', zone: 'Cuenca Llanquihue', name: 'Puerto Varas', lat: -41.3177, lon: -72.9854, roadKmOneWay: 21, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'nueva-braunau', zone: 'Cuenca Llanquihue', name: 'Nueva Braunau', lat: -41.3264, lon: -73.0819, roadKmOneWay: 29, tollsRoundTrip: 1800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'llanquihue', zone: 'Cuenca Llanquihue', name: 'Llanquihue', lat: -41.2583, lon: -73.0086, roadKmOneWay: 29, tollsRoundTrip: 2200, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'los-muermos', zone: 'Cuenca Llanquihue', name: 'Los Muermos', lat: -41.3972, lon: -73.4733, roadKmOneWay: 48, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'frutillar', zone: 'Cuenca Llanquihue', name: 'Frutillar', lat: -41.1269, lon: -73.0606, roadKmOneWay: 46, tollsRoundTrip: 2200, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'ensenada', zone: 'Cuenca Llanquihue', name: 'Ensenada', lat: -41.2094, lon: -72.5361, roadKmOneWay: 63, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'petrohue', zone: 'Cuenca Llanquihue', name: 'Petrohué / Lago Todos los Santos', lat: -41.1375, lon: -72.4044, roadKmOneWay: 79, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'las-cascadas', zone: 'Cuenca Llanquihue', name: 'Las Cascadas', lat: -41.0772, lon: -72.6167, roadKmOneWay: 88, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'puerto-octay', zone: 'Cuenca Llanquihue', name: 'Puerto Octay', lat: -40.9736, lon: -72.8856, roadKmOneWay: 91, tollsRoundTrip: 2200, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'cochamo', zone: 'Cuenca Llanquihue', name: 'Cochamó', lat: -41.4944, lon: -72.3069, roadKmOneWay: 108, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'puelo', zone: 'Cuenca Llanquihue', name: 'Río Puelo / Lago Tagua Tagua', lat: -41.6531, lon: -72.3136, roadKmOneWay: 125, tollsRoundTrip: 0, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },

    // Carretera Austral Norte (Estuario y Hualaihué)
    { id: 'contao', zone: 'Carretera Austral', name: 'Contao (Hualaihué)', lat: -41.7875, lon: -72.6997, roadKmOneWay: 68, tollsRoundTrip: 0, ferryRoundTrip: 23020, ferryWaitMinRoundTrip: 90, defaultNights: 0 },
    { id: 'hornopiren', zone: 'Carretera Austral', name: 'Hornopirén', lat: -41.9694, lon: -72.4636, roadKmOneWay: 109, tollsRoundTrip: 0, ferryRoundTrip: 23020, ferryWaitMinRoundTrip: 90, defaultNights: 0 },

    // Chiloé (Canal de Chacao + Islas)
    { id: 'chacao', zone: 'Chiloé', name: 'Chacao (Entrada Norte Isla)', lat: -41.8300, lon: -73.5240, roadKmOneWay: 64, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'ancud', zone: 'Chiloé', name: 'Ancud', lat: -41.8686, lon: -73.8286, roadKmOneWay: 91, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'lliuco-quemchi', zone: 'Chiloé', name: 'Lliuco Montaña / Laguna (Quemchi Norte)', lat: -42.04571, lon: -73.52367, roadKmOneWay: 94, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'quemchi', zone: 'Chiloé', name: 'Quemchi', lat: -42.1436, lon: -73.4744, roadKmOneWay: 148, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'dalcahue', zone: 'Chiloé', name: 'Dalcahue', lat: -42.3789, lon: -73.6514, roadKmOneWay: 160, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'quinchao', zone: 'Chiloé', name: 'Curaco de Vélez / Achao (Isla Quinchao)', lat: -42.4414, lon: -73.6033, roadKmOneWay: 176, tollsRoundTrip: 2200, ferryRoundTrip: 39000, ferryWaitMinRoundTrip: 85, defaultNights: 0 },
    { id: 'castro', zone: 'Chiloé', name: 'Castro', lat: -42.4822, lon: -73.7644, roadKmOneWay: 173, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'chonchi', zone: 'Chiloé', name: 'Chonchi', lat: -42.6242, lon: -73.7725, roadKmOneWay: 195, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 0 },
    { id: 'lemuy', zone: 'Chiloé', name: 'Isla Lemuy / Puqueldón', lat: -42.5986, lon: -73.6694, roadKmOneWay: 214, tollsRoundTrip: 2200, ferryRoundTrip: 37900, ferryWaitMinRoundTrip: 95, defaultNights: 0 },
    { id: 'queilen', zone: 'Chiloé', name: 'Queilen', lat: -42.8889, lon: -73.4742, roadKmOneWay: 226, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 1 },
    { id: 'quellon', zone: 'Chiloé', name: 'Quellón', lat: -43.1167, lon: -73.6167, roadKmOneWay: 260, tollsRoundTrip: 2200, ferryRoundTrip: 32000, ferryWaitMinRoundTrip: 60, defaultNights: 1 },

    // Provincia de Osorno
    { id: 'purranque', zone: 'Provincia de Osorno', name: 'Purranque', lat: -40.9136, lon: -73.1592, roadKmOneWay: 71, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'rio-negro', zone: 'Provincia de Osorno', name: 'Río Negro', lat: -40.7950, lon: -73.2144, roadKmOneWay: 85, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'osorno', zone: 'Provincia de Osorno', name: 'Osorno', lat: -40.5739, lon: -73.1353, roadKmOneWay: 109, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'entre-lagos', zone: 'Provincia de Osorno', name: 'Entre Lagos / Puyehue', lat: -40.6847, lon: -72.5961, roadKmOneWay: 149, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'bahia-mansa', zone: 'Provincia de Osorno', name: 'San Juan de la Costa / Bahía Mansa', lat: -40.5833, lon: -73.7333, roadKmOneWay: 168, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },

    // Región de Los Ríos
    { id: 'rio-bueno', zone: 'Región de Los Ríos', name: 'Río Bueno', lat: -40.3350, lon: -72.9564, roadKmOneWay: 139, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'la-union', zone: 'Región de Los Ríos', name: 'La Unión', lat: -40.2939, lon: -73.0819, roadKmOneWay: 145, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'paillaco', zone: 'Región de Los Ríos', name: 'Paillaco', lat: -40.0706, lon: -72.8742, roadKmOneWay: 174, tollsRoundTrip: 16600, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'lago-ranco', zone: 'Región de Los Ríos', name: 'Lago Ranco / Futrono', lat: -40.3228, lon: -72.4733, roadKmOneWay: 195, tollsRoundTrip: 9400, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'valdivia', zone: 'Región de Los Ríos', name: 'Valdivia / Niebla', lat: -39.8196, lon: -73.2452, roadKmOneWay: 216, tollsRoundTrip: 16600, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'lanco', zone: 'Región de Los Ríos', name: 'Lanco', lat: -39.4508, lon: -72.7717, roadKmOneWay: 240, tollsRoundTrip: 16600, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 0 },
    { id: 'panguipulli', zone: 'Región de Los Ríos', name: 'Panguipulli / Choshuenco', lat: -39.6442, lon: -72.3333, roadKmOneWay: 252, tollsRoundTrip: 16600, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },

    // Región de La Araucanía (hasta Temuco y Cordillera)
    { id: 'loncoche', zone: 'Región de La Araucanía', name: 'Loncoche', lat: -39.3669, lon: -72.6331, roadKmOneWay: 269, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },
    { id: 'villarrica', zone: 'Región de La Araucanía', name: 'Villarrica', lat: -39.2856, lon: -72.2275, roadKmOneWay: 306, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },
    { id: 'pucon', zone: 'Región de La Araucanía', name: 'Pucón / Caburgua', lat: -39.2822, lon: -71.9544, roadKmOneWay: 331, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },
    { id: 'pitrufquen', zone: 'Región de La Araucanía', name: 'Pitrufquén / Freire', lat: -38.9833, lon: -72.6333, roadKmOneWay: 318, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },
    { id: 'temuco', zone: 'Región de La Araucanía', name: 'Temuco', lat: -38.7359, lon: -72.5904, roadKmOneWay: 348, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },
    { id: 'cunco', zone: 'Región de La Araucanía', name: 'Cunco / Lago Colico', lat: -38.9325, lon: -72.0322, roadKmOneWay: 372, tollsRoundTrip: 23800, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 1 },

    // Cobertura Nacional — Zona Centro, Sur y Austral (Base Referencial)
    { id: 'concepcion', zone: 'Biobío / Ñuble / Maule', name: 'Concepción / Talcahuano', lat: -36.8201, lon: -73.0444, roadKmOneWay: 575, tollsRoundTrip: 58000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'talca', zone: 'Biobío / Ñuble / Maule', name: 'Talca / Curicó', lat: -35.4264, lon: -71.6554, roadKmOneWay: 775, tollsRoundTrip: 88000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'pichilemu', zone: 'O’Higgins / Costa Central', name: 'Pichilemu / Matanzas', lat: -34.3879, lon: -72.0046, roadKmOneWay: 970, tollsRoundTrip: 112000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'santiago', zone: 'RM & Región de Valparaíso', name: 'Santiago (Región Metropolitana)', lat: -33.4489, lon: -70.6693, roadKmOneWay: 1018, tollsRoundTrip: 126000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'el-tabo', zone: 'RM & Región de Valparaíso', name: 'El Tabo / Litoral Central (Valparaíso)', lat: -33.4639, lon: -71.6444, roadKmOneWay: 1099, tollsRoundTrip: 142000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'algarrobo-san-antonio', zone: 'RM & Región de Valparaíso', name: 'Algarrobo / El Quisco / San Antonio', lat: -33.5920, lon: -71.6120, roadKmOneWay: 1085, tollsRoundTrip: 142000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'valparaiso-vina', zone: 'RM & Región de Valparaíso', name: 'Valparaíso / Viña del Mar / Concón', lat: -33.0472, lon: -71.6127, roadKmOneWay: 1135, tollsRoundTrip: 146000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 2 },
    { id: 'la-serena', zone: 'Norte Chico / Norte Grande', name: 'La Serena / Coquimbo / Valle del Elqui', lat: -29.9027, lon: -71.2519, roadKmOneWay: 1490, tollsRoundTrip: 192000, ferryRoundTrip: 0, ferryWaitMinRoundTrip: 0, defaultNights: 3 },
    { id: 'coyhaique', zone: 'Patagonia & Extremo Austral', name: 'Coyhaique / Puerto Aysén', lat: -45.5752, lon: -72.0662, roadKmOneWay: 690, tollsRoundTrip: 0, ferryRoundTrip: 95000, ferryWaitMinRoundTrip: 240, defaultNights: 2 },
    { id: 'punta-arenas', zone: 'Patagonia & Extremo Austral', name: 'Punta Arenas / Puerto Natales', lat: -53.1638, lon: -70.9171, roadKmOneWay: 1980, tollsRoundTrip: 15000, ferryRoundTrip: 120000, ferryWaitMinRoundTrip: 180, defaultNights: 4 },
  ],
};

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
    name: 'Pack Multipropiedad (Ejemplo Lemuy $450k Afecto + $9.990 Dominio 1 Año)',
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
          title: 'Ecosistema Web Multipropiedad "Remanso Natural" (Portal + 4 Sitios)',
          desc: 'Arquitectura multipropiedad a medida de 5 páginas y +6.300 líneas de código (no landing individual de $160k): Portal Maestro + 4 fichas dedicadas (Lemuy 5.200 m², 5 ha, Taucolón 15,93 ha y Depto. Villarrica), comparador, conversor UF/CLP, +130 fotos zoom, videos 4K, clima en vivo, mapas Waze/GPS y Cloud sin arriendo. ($160k x 4 = $640k -> $300k unificado).',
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
          code: 'DOM-CL-1A',
          title: 'Registro Dominio Oficial .CL por 1 Año (NIC Chile)',
          desc: 'Inscripción oficial de dominio propio .cl ante NIC Chile (nic.cl) por 1 año a nombre del titular, configuración DNS y SSL automático. Tarifa oficial vigente exenta de IVA: $9.990 (opción 2 años: $19.980).',
          qty: 1,
          unit: 'Año',
          unitPrice: 9990,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'Exento',
          internalCost: 9990,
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
          desc: 'Rodaje aéreo 4K HDR en terreno (tramo hasta 5.000 m²), montaje audiovisual base con corrección de color e integración directa en ficha web y redes.',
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
      catalogCodes: ['MP360-BASE', 'DRON-5HA', 'REELS-PACK'],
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
      catalogCodes: ['MP360-PREM', 'DRON-CINE', 'SEO-IA', 'MP360-ADMIN'],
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
  {
    id: 'chiloe_lliuco_laguna',
    name: 'Parcela Chiloé — Lliuco (Landing $160k + Dron 0,5-2ha + Logística $115k)',
    quote: {
      number: 'COT-AD-2026-LQ001',
      project: 'Landing + Dron 4K (0,5-2 ha) · Parcela Laguna Lliuco',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: 'Propietario Parcela Laguna Lliuco (Por definir)',
        address: 'Montaña 85, Lliuco (-42.0457, -73.5237)',
        cityRegion: 'Quemchi, Chiloé, Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      items: [
        {
          code: 'WEB-LANDING',
          title: 'Base Digital: Landing Page (1 Propiedad) + Dominio 1 Año',
          desc: 'Sitio web exclusivo de venta directa para 1 parcela a orilla de laguna en Lliuco, Quemchi (Chiloé), con ficha técnica interactiva, galería zoom, mapa satelital GPS, botón directo a WhatsApp, dominio oficial .cl por 1 año en NIC Chile y alojamiento Cloud Serverless sin arriendo mensual.',
          qty: 1,
          unit: 'Sitio',
          unitPrice: 160000,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 35000,
        },
        {
          code: 'DRON-2HA',
          title: 'Producción Aérea Dron 4K — Parcela 0,5 a 2 Hectáreas',
          desc: 'Rodaje aéreo 4K HDR en terreno para parcela de 0,5 a 2 hectáreas. Incluye 2 videos verticales 4K con montaje audiovisual base y corrección de color listos para integrar en la web y redes.',
          qty: 1,
          unit: 'Pack',
          unitPrice: 129999,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 25000,
        },
        {
          code: 'LOGISTICA',
          title: 'Logística Operacional y Traslado a Terreno — Lliuco, Quemchi (Todo Incluido)',
          desc: '',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 115000,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 97300,
        },
      ],
    },
  },
  {
    id: 'chonchi-4-parcelas',
    name: '4 Parcelas Chiloé — Chonchi: Petanes Bajo (3) + Lago Natri (1) + Logística',
    quote: {
      number: 'COT-AD-2026-CH004',
      project: 'Grabación Dron 4K (4 Parcelas · 2 Sectores Chonchi)',
      contact: 'Equipo Comercial AustralDrone',
      taxMode: 'afecta',
      showAcceptBar: true,
      showBankNote: false,
      compactMode: 'auto',
      client: {
        name: 'Propietario / Proyecto 4 Parcelas Chonchi (Por definir)',
        address: 'Petanes Bajo (-42.617227, -73.850847) & Lago Natri (-42.831151, -73.788327)',
        cityRegion: 'Chonchi, Isla Grande de Chiloé, Región de Los Lagos',
        country: 'Chile',
        rut: '',
      },
      items: [
        {
          code: 'DRON-5K',
          title: 'Producción Aérea Dron 4K — 3 Parcelas Sector Petanes Bajo (Chonchi)',
          desc: 'Rodaje aéreo 4K HDR en Sector Petanes Bajo, Ruta W-650, Chonchi (GPS -42.617227, -73.850847; tramos hasta 5.000 m² c/u). Incluye 3 videos verticales 4K editados individuales (1 por parcela) con montaje audiovisual base, corrección de color y entrega digital.',
          qty: 3,
          unit: 'Serv.',
          unitPrice: 59999,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 15000,
        },
        {
          code: 'DRON-5K',
          title: 'Producción Aérea Dron 4K — 1 Parcela Sector Lago Natri / Molulco (Chonchi)',
          desc: 'Rodaje aéreo 4K HDR en Sector Lago Natri / Molulco, eje Ruta 5 Sur ~23 km al sur de Chonchi (GPS -42.831151, -73.788327; tramo hasta 5.000 m²). Incluye 1 video vertical 4K editado con montaje audiovisual base, corrección de color y entrega digital.',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 59999,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 15000,
        },
        {
          code: 'LOGISTICA',
          title: 'Logística Operacional y Traslado a Terreno — Chonchi, Chiloé (Todo Incluido)',
          desc: '',
          qty: 1,
          unit: 'Serv.',
          unitPrice: 130000,
          discountPct: 0,
          floorEnabled: false,
          floorTotal: 0,
          tax: 'IVA 19% Vta',
          internalCost: 115000,
        },
      ],
    },
  },
];

function buildSupabaseHeaders(serviceKey, prefer) {
  const key = String(serviceKey || '').trim();
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
    Prefer: prefer || 'return=representation',
  };
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function supabaseRequest(path, options = {}) {
  const url = String(process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) return null;

  const base = url.replace(/\/+$/, '');
  const resp = await fetch(`${base}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: buildSupabaseHeaders(key, options.prefer),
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
      ? rows
          .filter((r) => !String(r.id || '').startsWith('__'))
          .map((r) => ({ ...(r.payload || {}), id: r.id, updatedAt: r.updated_at }))
      : [];
    return { storageMode: 'supabase', quotes };
  } catch (err) {
    return { storageMode: 'local', cloudWarning: err.message, quotes: [] };
  }
}

async function fetchRadarSettings() {
  const DEFAULT_CLARITY_ID = 'zr5yaq8jga';
  const envClarity = String(process.env.CLARITY_PROJECT_ID || '').trim();
  const fallbackClarity = CLARITY_ID_RE.test(envClarity) ? envClarity : DEFAULT_CLARITY_ID;
  const fallbackSource = CLARITY_ID_RE.test(envClarity) ? 'env' : 'builtin';
  const hasPsiKey = Boolean(String(process.env.PAGESPEED_API_KEY || '').trim());
  const baseMeta = {
    clarityProjectId: fallbackClarity,
    claritySource: fallbackSource,
    indexNowKey: INDEXNOW_KEY,
    hasPageSpeedKey: hasPsiKey,
    storageMode: process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY ? 'supabase' : 'local',
  };

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return baseMeta;
  }

  try {
    const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
    const rows = await supabaseRequest(`${table}?id=eq.${encodeURIComponent(RADAR_SETTINGS_ID)}&select=payload,updated_at&limit=1`);
    if (Array.isArray(rows) && rows[0] && rows[0].payload) {
      const p = rows[0].payload;
      const savedId = String(p.clarityProjectId || '').trim();
      const validSaved = CLARITY_ID_RE.test(savedId) ? savedId : '';
      return {
        ...baseMeta,
        clarityProjectId: validSaved,
        claritySource: validSaved ? 'supabase' : 'none',
        updatedAt: rows[0].updated_at || p.updatedAt || null,
      };
    }
  } catch (_) {}

  return baseMeta;
}

async function saveRadarSettings({ clarityProjectId }) {
  const cleanId = String(clarityProjectId || '').trim();
  if (cleanId && !CLARITY_ID_RE.test(cleanId)) {
    throw new Error('ID de Microsoft Clarity inválido (usa entre 6 y 32 caracteres alfanuméricos).');
  }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    throw new Error('Configura SUPABASE_URL y SUPABASE_SERVICE_KEY en Vercel para guardar en la nube.');
  }

  const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
  const nowIso = new Date().toISOString();
  const row = {
    id: RADAR_SETTINGS_ID,
    quote_number: '__RADAR_CONFIG__',
    client_name: 'Radar SEO · GEO · LLM Settings',
    total_clp: 0,
    payload: {
      clarityProjectId: cleanId,
      updatedAt: nowIso,
    },
    updated_at: nowIso,
  };

  await supabaseRequest(`${table}?on_conflict=id`, {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: row,
  });

  return {
    ok: true,
    storageMode: 'supabase',
    clarityProjectId: cleanId,
    claritySource: cleanId ? 'supabase' : 'none',
    updatedAt: nowIso,
  };
}

async function saveCloudQuote(quote) {
  const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return { storageMode: 'local', saved: false };
  }
  const id = String(quote.id || '').trim();
  if (!id || id.startsWith('__')) throw new Error('ID de cotización inválido.');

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

function getChileTimeParts(isoStr) {
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) {
    return { date: '', hour: 0, dayIdx: 0 };
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(dt);
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const rawHour = Number(get('hour')) || 0;
  const hour = rawHour === 24 ? 0 : Math.max(0, Math.min(23, rawHour));
  const dayMap = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const dayIdx = dayMap[get('weekday')] !== undefined ? dayMap[get('weekday')] : 0;
  return { date, hour, dayIdx };
}

function normalizePagePath(p) {
  const raw = String(p || '/').split('?')[0].split('#')[0].trim() || '/';
  if (raw === '/index.html') return '/';
  if (raw === '/servicio-grabacion-dron' || raw === '/servicio-grabacion-dron-puerto-montt') return '/servicio-grabacion-dron-puerto-montt.html';
  if (raw === '/landing-page-vender-terreno-sin-corredores') return '/landing-page-vender-terreno-sin-corredores.html';
  if (raw === '/vender-sin-corredora' || raw === '/ai-solutions' || raw === '/ai-solutions.html') return '/vender-sin-corredora.html';
  if (raw === '/como-vender-sin-corredor-chile') return '/como-vender-sin-corredor-chile.html';
  if (raw === '/seguimiento-avance-obras-dron-chile') return '/seguimiento-avance-obras-dron-chile.html';
  if (raw === '/dron-osorno-rio-bueno-campos') return '/dron-osorno-rio-bueno-campos.html';
  if (raw === '/dron-valdivia-los-rios-parcelas-campos') return '/dron-valdivia-los-rios-parcelas-campos.html';
  if (raw === '/dron-chiloe-parcelas-campos') return '/dron-chiloe-parcelas-campos.html';
  if (raw === '/dron-hornopiren-carretera-austral') return '/dron-hornopiren-carretera-austral.html';
  if (raw === '/masterplan360') return '/masterplan360.html';
  if (raw === '/agenda') return '/agenda.html';
  return raw;
}

async function fetchAnalyticsDashboard({ days = 30, pageFilter = 'all', sourceFilter = 'all' }) {
  const table = process.env.SUPABASE_ANALYTICS_TABLE || 'australdrone_analytics_events';
  const radarSettings = await fetchRadarSettings();
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return {
      ok: true,
      setupRequired: true,
      storageMode: 'local',
      tableName: table,
      radarSettings,
      reason: 'SUPABASE_URL / SUPABASE_SERVICE_KEY no configurados.',
    };
  }

  const safeDays = [1, 7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const sinceIso = new Date(Date.now() - safeDays * 86400 * 1000).toISOString();

  let rows = [];
  try {
    const query = `${table}?select=id,session_id,visitor_id,event_type,page_path,page_title,referrer_host,source_category,source_name,utm_source,utm_medium,utm_campaign,utm_content,utm_term,click_id_type,cta_label,cta_target,duration_sec,scroll_pct,device_type,os_name,browser_name,country_code,region_name,city_name,latitude,longitude,landing_path,journey_json,created_at&created_at=gte.${encodeURIComponent(sinceIso)}&order=created_at.asc&limit=5000`;
    rows = await supabaseRequest(query);
  } catch (err) {
    const msg = String(err && err.message ? err.message : '');
    if (msg.includes('42P01') || msg.includes('does not exist') || msg.includes('404')) {
      return {
        ok: true,
        setupRequired: true,
        storageMode: 'supabase',
        tableName: table,
        radarSettings,
        reason: 'La tabla de analítica aún no existe en Supabase. Ejecuta el SQL de activación.',
      };
    }
    throw err;
  }

  const events = Array.isArray(rows) ? rows : [];
  const sessionsMap = new Map();
  const visitorCounts = new Map();

  for (const ev of events) {
    const sid = ev.session_id || ev.id;
    let s = sessionsMap.get(sid);
    if (!s) {
      s = {
        sessionId: sid,
        visitorId: ev.visitor_id || sid,
        startedAt: ev.created_at,
        lastAt: ev.created_at,
        sourceCategory: ev.source_category || 'direct',
        sourceName: ev.source_name || 'Directo',
        referrerHost: ev.referrer_host || '',
        utmSource: ev.utm_source || '',
        utmMedium: ev.utm_medium || '',
        utmCampaign: ev.utm_campaign || '',
        utmContent: ev.utm_content || '',
        utmTerm: ev.utm_term || '',
        clickIdType: ev.click_id_type || '',
        countryCode: ev.country_code || 'CL',
        regionName: ev.region_name || '',
        cityName: ev.city_name || '',
        latitude: ev.latitude,
        longitude: ev.longitude,
        deviceType: ev.device_type || 'desktop',
        osName: ev.os_name || '',
        browserName: ev.browser_name || '',
        landingPath: normalizePagePath(ev.landing_path || ev.page_path),
        pageDurations: new Map(),
        maxScrollPct: 0,
        pageviews: 0,
        pagesVisited: [],
        conversions: [],
        ctaTargets: [],
      };
      sessionsMap.set(sid, s);
      if (s.visitorId) {
        visitorCounts.set(s.visitorId, (visitorCounts.get(s.visitorId) || 0) + 1);
      }
    }

    if (ev.created_at > s.lastAt) s.lastAt = ev.created_at;
    if (!s.cityName && ev.city_name) s.cityName = ev.city_name;
    if (!s.regionName && ev.region_name) s.regionName = ev.region_name;
    if (s.sourceCategory === 'direct' && ev.source_category && ev.source_category !== 'direct') {
      s.sourceCategory = ev.source_category;
      s.sourceName = ev.source_name || s.sourceName;
      s.referrerHost = ev.referrer_host || s.referrerHost;
    }

    const pPath = normalizePagePath(ev.page_path);
    if (ev.event_type === 'pageview') {
      s.pageviews += 1;
      if (!s.pagesVisited.includes(pPath)) s.pagesVisited.push(pPath);
    }
    if (Array.isArray(ev.journey_json)) {
      for (const jp of ev.journey_json) {
        const normJ = normalizePagePath(jp);
        if (normJ && !s.pagesVisited.includes(normJ)) s.pagesVisited.push(normJ);
      }
    }
    if (!s.pagesVisited.includes(pPath)) s.pagesVisited.push(pPath);

    const prevDur = s.pageDurations.get(pPath) || 0;
    if ((Number(ev.duration_sec) || 0) > prevDur) {
      s.pageDurations.set(pPath, Number(ev.duration_sec) || 0);
    }
    if ((Number(ev.scroll_pct) || 0) > s.maxScrollPct) {
      s.maxScrollPct = Number(ev.scroll_pct) || 0;
    }
    if (['whatsapp_click', 'form_submit', 'cta_click', 'tool_use'].includes(ev.event_type)) {
      s.conversions.push({
        type: ev.event_type,
        label: ev.cta_label || ev.event_type,
        target: ev.cta_target || '',
        pagePath: pPath,
        at: ev.created_at,
      });
    }
  }

  let sessions = [...sessionsMap.values()].map((s) => {
    let totalDuration = 0;
    for (const d of s.pageDurations.values()) totalDuration += d;
    const isLead = s.conversions.some((c) => c.type === 'whatsapp_click' || c.type === 'form_submit');
    const clt = getChileTimeParts(s.startedAt);
    return {
      ...s,
      totalDurationSec: totalDuration,
      isReturning: (visitorCounts.get(s.visitorId) || 0) > 1,
      isLead,
      cltDate: clt.date,
      cltHour: clt.hour,
      cltDayIdx: clt.dayIdx,
    };
  });

  if (pageFilter && pageFilter !== 'all') {
    const normFilter = normalizePagePath(pageFilter);
    sessions = sessions.filter((s) => s.landingPath === normFilter || s.pagesVisited.includes(normFilter));
  }
  if (sourceFilter && sourceFilter !== 'all') {
    sessions = sessions.filter((s) => s.sourceCategory === sourceFilter);
  }

  const nowMs = Date.now();
  const totalPageviews = sessions.reduce((acc, s) => acc + Math.max(1, s.pageviews), 0);
  const uniqueSessions = sessions.length;
  const returningSessions = sessions.filter((s) => s.isReturning).length;
  const avgDurationSec = uniqueSessions
    ? Math.round(sessions.reduce((acc, s) => acc + s.totalDurationSec, 0) / uniqueSessions)
    : 0;
  const avgScrollPct = uniqueSessions
    ? Math.round(sessions.reduce((acc, s) => acc + s.maxScrollPct, 0) / uniqueSessions)
    : 0;
  const whatsappClicks = sessions.reduce(
    (acc, s) => acc + s.conversions.filter((c) => c.type === 'whatsapp_click').length,
    0
  );
  const formSubmits = sessions.reduce(
    (acc, s) => acc + s.conversions.filter((c) => c.type === 'form_submit').length,
    0
  );
  const toolUses = sessions.reduce(
    (acc, s) => acc + s.conversions.filter((c) => c.type === 'tool_use').length,
    0
  );
  const convertedSessions = sessions.filter((s) => s.isLead).length;
  const conversionRatePct = uniqueSessions ? Number(((convertedSessions / uniqueSessions) * 100).toFixed(1)) : 0;
  const liveNow = sessions.filter((s) => nowMs - new Date(s.lastAt).getTime() <= 15 * 60 * 1000).length;
  const mobileSessions = sessions.filter((s) => s.deviceType === 'mobile').length;
  const mobileSharePct = uniqueSessions ? Math.round((mobileSessions / uniqueSessions) * 100) : 0;

  // Source aggregation
  const sourceAgg = new Map();
  const llmAgg = new Map();
  const cityAgg = new Map();
  const regionAgg = new Map();
  const pageAgg = new Map();
  const timelineMap = new Map();
  const ctaAgg = new Map();
  const utmAgg = new Map();
  const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
  const heatmapLeads = Array.from({ length: 7 }, () => Array(24).fill(0));

  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const dStr = getChileTimeParts(new Date(nowMs - i * 86400 * 1000).toISOString()).date;
    if (dStr && !timelineMap.has(dStr)) {
      timelineMap.set(dStr, { date: dStr, sessions: 0, pageviews: 0, leads: 0 });
    }
  }

  for (const s of sessions) {
    // Source
    const srcKey = `${s.sourceCategory}:${s.sourceName}`;
    if (!sourceAgg.has(srcKey)) {
      sourceAgg.set(srcKey, {
        sourceCategory: s.sourceCategory,
        sourceName: s.sourceName,
        sessions: 0,
        durationSum: 0,
        leads: 0,
      });
    }
    const sa = sourceAgg.get(srcKey);
    sa.sessions += 1;
    sa.durationSum += s.totalDurationSec;
    if (s.isLead) sa.leads += 1;

    if (s.sourceCategory === 'llm') {
      if (!llmAgg.has(s.sourceName)) {
        llmAgg.set(s.sourceName, { name: s.sourceName, sessions: 0, leads: 0, durationSum: 0 });
      }
      const la = llmAgg.get(s.sourceName);
      la.sessions += 1;
      la.durationSum += s.totalDurationSec;
      if (s.isLead) la.leads += 1;
    }

    // Geo city & region
    const cityLabel = s.cityName || 'Ubicación no informada';
    const regionLabel = s.regionName || (s.countryCode === 'CL' ? 'Chile (Otra)' : s.countryCode);
    const cityKey = `${cityLabel}|${regionLabel}|${s.countryCode}`;
    if (!cityAgg.has(cityKey)) {
      cityAgg.set(cityKey, {
        city: cityLabel,
        region: regionLabel,
        country: s.countryCode,
        lat: s.latitude,
        lon: s.longitude,
        sessions: 0,
        leads: 0,
        durationSum: 0,
      });
    }
    const ca = cityAgg.get(cityKey);
    ca.sessions += 1;
    ca.durationSum += s.totalDurationSec;
    if (s.isLead) ca.leads += 1;

    if (!regionAgg.has(regionLabel)) {
      regionAgg.set(regionLabel, { region: regionLabel, country: s.countryCode, sessions: 0, leads: 0 });
    }
    const ra = regionAgg.get(regionLabel);
    ra.sessions += 1;
    if (s.isLead) ra.leads += 1;

    // Pages visited
    for (const p of s.pagesVisited) {
      if (!pageAgg.has(p)) {
        pageAgg.set(p, { path: p, sessions: 0, durationSum: 0, scrollSum: 0, leads: 0 });
      }
      const pa = pageAgg.get(p);
      pa.sessions += 1;
      pa.durationSum += s.pageDurations.get(p) || 0;
      pa.scrollSum += s.maxScrollPct;
      if (s.conversions.some((c) => c.pagePath === p && (c.type === 'whatsapp_click' || c.type === 'form_submit'))) {
        pa.leads += 1;
      }
    }

    // Timeline
    if (s.cltDate) {
      if (!timelineMap.has(s.cltDate)) {
        timelineMap.set(s.cltDate, { date: s.cltDate, sessions: 0, pageviews: 0, leads: 0 });
      }
      const t = timelineMap.get(s.cltDate);
      t.sessions += 1;
      t.pageviews += Math.max(1, s.pageviews);
      if (s.isLead) t.leads += 1;
    }

    // Heatmap
    if (heatmap[s.cltDayIdx] && heatmap[s.cltDayIdx][s.cltHour] !== undefined) {
      heatmap[s.cltDayIdx][s.cltHour] += 1;
      if (s.isLead) heatmapLeads[s.cltDayIdx][s.cltHour] += 1;
    }

    // CTAs
    for (const c of s.conversions) {
      const ck = `${c.type}|${c.label}|${c.pagePath}`;
      if (!ctaAgg.has(ck)) {
        ctaAgg.set(ck, { type: c.type, label: c.label, pagePath: c.pagePath, count: 0, topSources: new Map() });
      }
      const cg = ctaAgg.get(ck);
      cg.count += 1;
      cg.topSources.set(s.sourceName, (cg.topSources.get(s.sourceName) || 0) + 1);
    }

    // UTMs
    if (s.utmSource || s.utmCampaign || s.utmTerm) {
      const uk = `${s.utmSource}|${s.utmCampaign}|${s.utmContent}|${s.utmTerm}`;
      if (!utmAgg.has(uk)) {
        utmAgg.set(uk, {
          utmSource: s.utmSource || '-',
          utmCampaign: s.utmCampaign || '-',
          utmContent: s.utmContent || '-',
          utmTerm: s.utmTerm || '-',
          sessions: 0,
          leads: 0,
        });
      }
      const ua = utmAgg.get(uk);
      ua.sessions += 1;
      if (s.isLead) ua.leads += 1;
    }
  }

  const sources = [...sourceAgg.values()]
    .map((x) => ({
      ...x,
      avgDurationSec: x.sessions ? Math.round(x.durationSum / x.sessions) : 0,
      convRatePct: x.sessions ? Number(((x.leads / x.sessions) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  const llmBreakdown = [...llmAgg.values()]
    .map((x) => ({ ...x, avgDurationSec: x.sessions ? Math.round(x.durationSum / x.sessions) : 0 }))
    .sort((a, b) => b.sessions - a.sessions);

  const geoCities = [...cityAgg.values()]
    .map((x) => ({ ...x, avgDurationSec: x.sessions ? Math.round(x.durationSum / x.sessions) : 0 }))
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 20);

  const geoRegions = [...regionAgg.values()]
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 16);

  const pages = [...pageAgg.values()]
    .map((x) => ({
      path: x.path,
      sessions: x.sessions,
      avgDurationSec: x.sessions ? Math.round(x.durationSum / x.sessions) : 0,
      avgScrollPct: x.sessions ? Math.round(x.scrollSum / x.sessions) : 0,
      leads: x.leads,
      convRatePct: x.sessions ? Number(((x.leads / x.sessions) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  const timeline = [...timelineMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const topCtas = [...ctaAgg.values()]
    .map((c) => {
      const sortedSrc = [...c.topSources.entries()].sort((a, b) => b[1] - a[1]);
      return {
        type: c.type,
        label: c.label,
        pagePath: c.pagePath,
        count: c.count,
        topSource: sortedSrc[0] ? sortedSrc[0][0] : 'Directo',
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 18);

  const utmCampaigns = [...utmAgg.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 20);

  const recentSessions = sessions
    .slice()
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
    .slice(0, 75)
    .map((s) => ({
      sessionId: s.sessionId,
      startedAt: s.startedAt,
      lastAt: s.lastAt,
      cltDate: s.cltDate,
      cltHour: s.cltHour,
      sourceCategory: s.sourceCategory,
      sourceName: s.sourceName,
      referrerHost: s.referrerHost,
      utmSource: s.utmSource,
      utmCampaign: s.utmCampaign,
      utmContent: s.utmContent,
      utmTerm: s.utmTerm,
      cityName: s.cityName || 'Sin ciudad',
      regionName: s.regionName || s.countryCode || 'CL',
      countryCode: s.countryCode,
      deviceType: s.deviceType,
      osName: s.osName,
      browserName: s.browserName,
      landingPath: s.landingPath,
      pagesVisited: s.pagesVisited,
      totalDurationSec: s.totalDurationSec,
      maxScrollPct: s.maxScrollPct,
      isLead: s.isLead,
      isReturning: s.isReturning,
      conversions: s.conversions,
    }));

  return {
    ok: true,
    setupRequired: false,
    days: safeDays,
    totalEvents: events.length,
    kpis: {
      totalPageviews,
      uniqueSessions,
      returningSessions,
      avgDurationSec,
      avgScrollPct,
      whatsappClicks,
      formSubmits,
      toolUses,
      convertedSessions,
      conversionRatePct,
      liveNow,
      mobileSharePct,
    },
    sources,
    llmBreakdown,
    geoCities,
    geoRegions,
    pages,
    timeline,
    heatmap,
    heatmapLeads,
    topCtas,
    utmCampaigns,
    recentSessions,
    radarSettings,
  };
}

function extractTagContent(html, regex) {
  const m = String(html || '').match(regex);
  return m && m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
}

function extractMetaContent(html, key, value) {
  const targetVal = String(value || '').toLowerCase();
  const tags = String(html || '').match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const kMatch = tag.match(new RegExp(`\\b${key}\\s*=\\s*["']([^"']+)["']`, 'i'));
    if (!kMatch || kMatch[1].trim().toLowerCase() !== targetVal) continue;
    const cMatch = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    if (cMatch) return cMatch[1].replace(/\s+/g, ' ').trim();
  }
  return '';
}

function extractCanonicalHref(html) {
  const tags = String(html || '').match(/<link\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (!/\brel\s*=\s*["'][^"']*\bcanonical\b[^"']*["']/i.test(tag)) continue;
    const hMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hMatch) return hMatch[1].trim();
  }
  return '';
}

function collectJsonLdTypes(node, outSet) {
  if (!node) return;
  if (Array.isArray(node)) {
    node.forEach((item) => collectJsonLdTypes(item, outSet));
    return;
  }
  if (typeof node === 'object') {
    const t = node['@type'];
    if (typeof t === 'string' && t.trim()) outSet.add(t.trim());
    else if (Array.isArray(t)) {
      t.forEach((x) => {
        if (typeof x === 'string' && x.trim()) outSet.add(x.trim());
      });
    }
    if (Array.isArray(node['@graph'])) collectJsonLdTypes(node['@graph'], outSet);
    if (node.mainEntity) collectJsonLdTypes(node.mainEntity, outSet);
  }
}

function isPrivateIpAddress(rawIp) {
  let ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const bare = ip.split('%')[0];
    if (bare === '::' || bare === '::1') return true;
    if (bare.startsWith('fe80:') || bare.startsWith('fc') || bare.startsWith('fd')) return true;
    return false;
  }
  return true;
}

async function validatePublicHttpUrl(rawUrl, options = {}) {
  let raw = String(rawUrl || '').trim();
  if (!raw) throw new Error('Ingresa una URL válida para analizar.');
  if (!/^https?:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    throw new Error('Formato de URL inválido.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten URLs http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('No se permiten credenciales dentro de la URL.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Solo se permiten puertos web estándar (80 / 443).');
  }

  const host = (parsed.hostname || '').toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    net.isIP(host) !== 0
  ) {
    throw new Error('Solo se permite analizar dominios públicos válidos.');
  }

  if (!options.skipDnsCheck) {
    let addrs;
    try {
      addrs = await dns.lookup(host, { all: true });
    } catch (_) {
      throw new Error(`No fue posible resolver el dominio ${host}.`);
    }
    if (!Array.isArray(addrs) || addrs.length === 0 || addrs.some((a) => isPrivateIpAddress(a.address))) {
      throw new Error('El destino apunta a una dirección IP restringida o privada.');
    }
  }

  return parsed.toString();
}

async function safeFetchPublicPage(rawUrl, options = {}) {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxChars = options.maxChars ?? 550000;
  let currentUrl = await validatePublicHttpUrl(rawUrl, options);
  const startedAt = Date.now();

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AustralDroneAudit/1.0; +https://australdrone.cl)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const nextRaw = new URL(res.headers.get('location'), currentUrl).toString();
      currentUrl = await validatePublicHttpUrl(nextRaw, options);
      continue;
    }

    const rawText = await res.text().catch(() => '');
    const html = rawText.slice(0, maxChars);
    return {
      url: rawUrl,
      finalUrl: currentUrl,
      origin: new URL(currentUrl).origin,
      host: new URL(currentUrl).hostname.replace(/^www\./i, ''),
      status: res.status,
      responseMs: Date.now() - startedAt,
      bytes: rawText.length,
      html,
    };
  }

  throw new Error('Demasiadas redirecciones al consultar la URL.');
}

function extractSeoSignalsFromHtml(html, meta = {}) {
  const source = String(html || '');
  const title = extractTagContent(source, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = extractMetaContent(source, 'name', 'description');
  const canonical = extractCanonicalHref(source);
  const robots = extractMetaContent(source, 'name', 'robots');
  const geoRegion = extractMetaContent(source, 'name', 'geo.region');
  const geoPlacename = extractMetaContent(source, 'name', 'geo.placename');
  const ogTitle = extractMetaContent(source, 'property', 'og:title');
  const ogImage = extractMetaContent(source, 'property', 'og:image');
  const viewport = extractMetaContent(source, 'name', 'viewport');

  const h1Matches = [...source.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  const h1 = h1Matches[0]
    ? h1Matches[0][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    : '';

  const jsonLdBlocks = [...source.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let jsonLdValid = 0;
  const schemaTypes = new Set();
  for (const blk of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(blk[1]);
      jsonLdValid += 1;
      collectJsonLdTypes(parsed, schemaTypes);
    } catch (_) {}
  }

  const visibleText = source
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const wordCount = visibleText ? visibleText.split(' ').filter(Boolean).length : 0;

  const lowerAll = `${title} ${description} ${h1} ${visibleText}`.toLowerCase();
  const keySignals = ['corredora', 'masterplan', '360', 'dron', 'chile', 'los lagos', 'puerto montt', 'parcela', 'terreno', 'uf']
    .filter((kw) => lowerAll.includes(kw));

  return {
    path: meta.path || '',
    url: meta.url || '',
    finalUrl: meta.finalUrl || meta.url || '',
    origin: meta.origin || '',
    host: meta.host || '',
    status: meta.status || 0,
    responseMs: meta.responseMs || 0,
    htmlKb: Math.round(((meta.bytes || source.length) / 1024) * 10) / 10,
    hasHttps: String(meta.finalUrl || meta.url || '').startsWith('https://'),
    title,
    titleLen: title.length,
    description,
    descriptionLen: description.length,
    canonical,
    robots,
    geoRegion,
    geoPlacename,
    hasOg: Boolean(ogTitle || ogImage),
    hasOgImage: Boolean(ogImage),
    hasViewport: Boolean(viewport),
    h1,
    h1Count: h1Matches.length,
    wordCount,
    jsonLdCount: jsonLdBlocks.length,
    jsonLdValid,
    jsonLdTypes: [...schemaTypes].slice(0, 12),
    hasTracker: source.includes('ad-tracker.js'),
    hasClarity: source.includes('clarity.ms/tag'),
    keySignals,
  };
}

function parseRobotsTxtAiBots(txt) {
  const bots = ['GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Google-Extended'];
  const blocks = [];
  let current = null;

  for (const rawLine of String(txt || '').split(/\r?\n/)) {
    const clean = rawLine.replace(/#.*$/, '').trim();
    if (!clean) {
      current = null;
      continue;
    }
    const sepIdx = clean.indexOf(':');
    if (sepIdx <= 0) continue;
    const directive = clean.slice(0, sepIdx).trim().toLowerCase();
    const val = clean.slice(sepIdx + 1).trim();

    if (directive === 'user-agent') {
      if (!current || current.hasRules) {
        current = { agents: [], disallows: [], allows: [], hasRules: false };
        blocks.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if (current && (directive === 'disallow' || directive === 'allow')) {
      current.hasRules = true;
      if (directive === 'disallow') current.disallows.push(val);
      else current.allows.push(val);
    }
  }

  const wildcard = blocks.filter((b) => b.agents.includes('*'));
  const wildcardBlocked = wildcard.some((b) => b.disallows.includes('/') && !b.allows.includes('/'));

  const result = {};
  for (const bot of bots) {
    const low = bot.toLowerCase();
    const specific = blocks.filter((b) => b.agents.includes(low));
    if (specific.length > 0) {
      const blocked = specific.some((b) => b.disallows.includes('/') && !b.allows.includes('/'));
      result[bot] = blocked ? 'blocked' : 'allowed';
    } else {
      result[bot] = wildcardBlocked ? 'blocked' : 'open';
    }
  }
  return result;
}

async function inspectOriginAiReadiness(origin, options = {}) {
  const files = {};
  await Promise.all(
    ['robots.txt', 'sitemap.xml', 'llms.txt'].map(async (fname) => {
      try {
        const fetched = await safeFetchPublicPage(`${origin.replace(/\/+$/, '')}/${fname}`, {
          ...options,
          maxChars: 120000,
          timeoutMs: 6000,
        });
        const txt = fetched.html || '';
        const lastmods = [...txt.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi)].map((m) => m[1]);
        const aiPolicy = fname === 'robots.txt' ? parseRobotsTxtAiBots(txt) : null;
        const allowsLlmBots = aiPolicy
          ? Object.values(aiPolicy).every((v) => v !== 'blocked')
          : false;
        files[fname] = {
          status: fetched.status,
          bytes: txt.length,
          lines: txt ? txt.split(/\r?\n/).length : 0,
          lastmods,
          allowsLlmBots,
          aiPolicy,
        };
      } catch (err) {
        files[fname] = { status: 0, error: err && err.message ? err.message : 'fetch_failed' };
      }
    })
  );
  return files;
}

function scorePageReadiness(sig, originFiles) {
  const files = originFiles || {};
  const robotsInfo = files['robots.txt'] || {};
  const llmsInfo = files['llms.txt'] || {};
  const sitemapInfo = files['sitemap.xml'] || {};

  const checks = [
    { key: 'http', label: 'HTTPS + 200 OK', max: 15, pts: sig.status === 200 && sig.hasHttps ? 15 : (sig.status === 200 ? 8 : 0) },
    { key: 'title_desc', label: 'Title (30-68) & Meta Desc (>=80)', max: 15, pts: (sig.titleLen >= 25 && sig.titleLen <= 75 ? 8 : (sig.titleLen > 0 ? 4 : 0)) + (sig.descriptionLen >= 80 ? 7 : (sig.descriptionLen >= 30 ? 3 : 0)) },
    { key: 'h1_canon', label: 'H1 + Canonical + Viewport', max: 15, pts: (sig.h1Count === 1 ? 6 : (sig.h1Count > 1 ? 3 : 0)) + (sig.canonical ? 5 : 0) + (sig.hasViewport ? 4 : 0) },
    { key: 'schema', label: 'Schema JSON-LD válido', max: 15, pts: sig.jsonLdValid >= 2 ? 15 : (sig.jsonLdValid === 1 ? 10 : 0) },
    { key: 'geo', label: 'Meta GEO (geo.region / placename)', max: 10, pts: (sig.geoRegion ? 6 : 0) + (sig.geoPlacename ? 4 : 0) },
    { key: 'og', label: 'Open Graph RRSS / WhatsApp', max: 10, pts: (sig.hasOg ? 5 : 0) + (sig.hasOgImage ? 5 : 0) },
    { key: 'llm', label: 'llms.txt + Bots IA + Sitemap', max: 15, pts: (llmsInfo.status === 200 ? 7 : 0) + (robotsInfo.status === 200 && robotsInfo.allowsLlmBots ? 4 : 0) + (sitemapInfo.status === 200 ? 4 : 0) },
    { key: 'speed', label: 'Respuesta HTML rápida (<800ms)', max: 5, pts: sig.responseMs > 0 && sig.responseMs <= 500 ? 5 : (sig.responseMs <= 900 ? 3 : 1) },
  ];

  const total = checks.reduce((acc, c) => acc + c.pts, 0);
  return { score: Math.min(100, total), checks };
}

async function runLiveSeoAudit() {
  const pageResults = await Promise.all(
    PUBLIC_SITE_PAGES.map(async (t) => {
      try {
        const fetched = await safeFetchPublicPage(t.url, { timeoutMs: 7000 });
        return extractSeoSignalsFromHtml(fetched.html, { ...fetched, path: t.path });
      } catch (err) {
        return { path: t.path, status: 0, error: err && err.message ? err.message : 'fetch_failed' };
      }
    })
  );

  const metaFiles = await inspectOriginAiReadiness('https://australdrone.cl');

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    pages: pageResults,
    files: metaFiles,
  };
}

async function compareCompetitor({ ownPath = '/', competitorUrl }) {
  const selectedOwn = PUBLIC_SITE_PAGES.find((p) => p.path === normalizePagePath(ownPath)) || PUBLIC_SITE_PAGES[0];
  const validCompUrl = await validatePublicHttpUrl(competitorUrl);
  const compOrigin = new URL(validCompUrl).origin;

  const [ownFetch, ownFiles, compFetch, compFiles] = await Promise.all([
    safeFetchPublicPage(selectedOwn.url, { timeoutMs: 8000 }),
    inspectOriginAiReadiness('https://australdrone.cl'),
    safeFetchPublicPage(validCompUrl, { timeoutMs: 8000 }),
    inspectOriginAiReadiness(compOrigin),
  ]);

  const ownSignals = extractSeoSignalsFromHtml(ownFetch.html, { ...ownFetch, path: selectedOwn.path });
  const compSignals = extractSeoSignalsFromHtml(compFetch.html, { ...compFetch, path: new URL(compFetch.finalUrl).pathname || '/' });

  const ownScore = scorePageReadiness(ownSignals, ownFiles);
  const compScore = scorePageReadiness(compSignals, compFiles);

  const advantages = [];
  const gapsToImprove = [];

  if ((ownFiles['llms.txt']?.status === 200) && (compFiles['llms.txt']?.status !== 200)) {
    advantages.push('AustralDrone incluye llms.txt oficial para IAs (el competidor no tiene).');
  } else if ((ownFiles['llms.txt']?.status !== 200) && (compFiles['llms.txt']?.status === 200)) {
    gapsToImprove.push('El competidor expone llms.txt; verifica tu archivo en producción.');
  }
  if (ownSignals.jsonLdValid > compSignals.jsonLdValid) {
    advantages.push(`Más bloques Schema JSON-LD válidos (${ownSignals.jsonLdValid} vs ${compSignals.jsonLdValid}).`);
  } else if (compSignals.jsonLdValid > ownSignals.jsonLdValid) {
    gapsToImprove.push(`El competidor usa más Schema JSON-LD (${compSignals.jsonLdValid} tipos: ${compSignals.jsonLdTypes.join(', ') || 'Varios'}).`);
  }
  if (ownSignals.geoRegion && !compSignals.geoRegion) {
    advantages.push(`Etiquetas GEO activas (${ownSignals.geoRegion}${ownSignals.geoPlacename ? ' · ' + ownSignals.geoPlacename : ''}) frente a ausencia en competidor.`);
  }
  if (ownSignals.responseMs > 0 && compSignals.responseMs > 0) {
    if (ownSignals.responseMs < compSignals.responseMs) {
      advantages.push(`Servidor HTML más veloz (${ownSignals.responseMs} ms vs ${compSignals.responseMs} ms).`);
    } else if (compSignals.responseMs + 250 < ownSignals.responseMs) {
      gapsToImprove.push(`El competidor respondió más rápido en TTFB HTML (${compSignals.responseMs} ms vs ${ownSignals.responseMs} ms).`);
    }
  }
  if (compSignals.wordCount > ownSignals.wordCount * 1.4 && compSignals.wordCount > 500) {
    gapsToImprove.push(`El competidor tiene más texto editorial indexable (${compSignals.wordCount} vs ${ownSignals.wordCount} palabras).`);
  } else if (ownSignals.wordCount > compSignals.wordCount) {
    advantages.push(`Mayor densidad de contenido indexable (${ownSignals.wordCount} vs ${compSignals.wordCount} palabras).`);
  }

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    own: { signals: ownSignals, files: ownFiles, score: ownScore },
    competitor: { signals: compSignals, files: compFiles, score: compScore },
    advantages,
    gapsToImprove,
  };
}

function extractPsiMetrics(psiJson, targetUrl, strategy) {
  const lh = psiJson && psiJson.lighthouseResult ? psiJson.lighthouseResult : {};
  const cats = lh.categories || {};
  const audits = lh.audits || {};
  const scorePct = (cat) => (cat && typeof cat.score === 'number' ? Math.round(cat.score * 100) : null);

  const pickAudit = (id) => {
    const a = audits[id];
    if (!a) return null;
    return {
      display: a.displayValue || '-',
      numericValue: typeof a.numericValue === 'number' ? Math.round(a.numericValue * 1000) / 1000 : null,
      score: typeof a.score === 'number' ? Math.round(a.score * 100) : null,
    };
  };

  const crux = psiJson && psiJson.loadingExperience && psiJson.loadingExperience.metrics
    ? psiJson.loadingExperience
    : null;
  const field = crux
    ? {
        overallCategory: crux.overall_category || 'UNKNOWN',
        lcpMs: crux.metrics.LARGEST_CONTENTFUL_PAINT_MS ? crux.metrics.LARGEST_CONTENTFUL_PAINT_MS.percentile : null,
        inpMs: crux.metrics.INTERACTION_TO_NEXT_PAINT ? crux.metrics.INTERACTION_TO_NEXT_PAINT.percentile : null,
        cls: crux.metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE ? crux.metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100 : null,
      }
    : null;

  return {
    ok: true,
    url: (lh && lh.finalUrl) || targetUrl,
    strategy,
    fetchedAt: lh.fetchTime || new Date().toISOString(),
    scores: {
      performance: scorePct(cats.performance),
      seo: scorePct(cats.seo),
      accessibility: scorePct(cats.accessibility),
      bestPractices: scorePct(cats['best-practices']),
    },
    lab: {
      fcp: pickAudit('first-contentful-paint'),
      lcp: pickAudit('largest-contentful-paint'),
      tbt: pickAudit('total-blocking-time'),
      cls: pickAudit('cumulative-layout-shift'),
      speedIndex: pickAudit('speed-index'),
    },
    field,
  };
}

async function runPageSpeedCheck({ targetUrl, strategy = 'mobile' }) {
  const strat = strategy === 'desktop' ? 'desktop' : 'mobile';
  const rawTarget = String(targetUrl || '').trim();
  const normalizedTarget = rawTarget.startsWith('/')
    ? `https://australdrone.cl${rawTarget === '/index.html' ? '/' : rawTarget}`
    : await validatePublicHttpUrl(rawTarget);

  const apiKey = String(process.env.PAGESPEED_API_KEY || '').trim();
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', normalizedTarget);
  endpoint.searchParams.set('strategy', strat);
  endpoint.searchParams.set('locale', 'es');
  for (const cat of ['performance', 'seo', 'accessibility', 'best-practices']) {
    endpoint.searchParams.append('category', cat);
  }
  if (apiKey) endpoint.searchParams.set('key', apiKey);

  const resp = await fetch(endpoint.toString(), {
    method: 'GET',
    signal: AbortSignal.timeout(15000),
  });

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    const msg = (errBody && errBody.error && errBody.error.message) || `Google PageSpeed HTTP ${resp.status}`;
    const quotaLimited = resp.status === 429 || /quota|rate limit/i.test(msg);
    return {
      ok: false,
      url: normalizedTarget,
      strategy: strat,
      quotaLimited,
      hasApiKey: Boolean(apiKey),
      error: quotaLimited && !apiKey
        ? 'Cuota pública de Google PageSpeed alcanzada sin API Key. Agrega PAGESPEED_API_KEY gratuita en Vercel (25.000/día).'
        : msg,
    };
  }

  const data = await resp.json();
  return {
    ...extractPsiMetrics(data, normalizedTarget, strat),
    hasApiKey: Boolean(apiKey),
  };
}

async function submitIndexNow({ urls } = {}) {
  const defaultUrls = PUBLIC_SITE_PAGES.map((p) => `https://australdrone.cl${p.path}`);
  let urlList = defaultUrls;
  if (Array.isArray(urls) && urls.length > 0) {
    urlList = urls
      .map((u) => String(u || '').trim())
      .filter((u) => /^https:\/\/australdrone\.cl(\/.*)?$/i.test(u))
      .slice(0, 20);
    if (urlList.length === 0) {
      throw new Error('Solo se pueden notificar URLs válidas de https://australdrone.cl.');
    }
  }

  const keyLocation = `https://australdrone.cl/${INDEXNOW_KEY}.txt`;
  let keyFileVerified = false;
  try {
    const verifyResp = await fetch(keyLocation, { signal: AbortSignal.timeout(4500) });
    const verifyText = (await verifyResp.text()).trim();
    keyFileVerified = verifyResp.status === 200 && verifyText === INDEXNOW_KEY;
  } catch (_) {}

  const payload = {
    host: 'australdrone.cl',
    key: INDEXNOW_KEY,
    keyLocation,
    urlList,
  };

  const resp = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });

  const detail = await resp.text().catch(() => '');
  const ok = resp.status === 200 || resp.status === 202;

  return {
    ok,
    httpStatus: resp.status,
    key: INDEXNOW_KEY,
    keyLocation,
    keyFileVerified,
    submittedUrls: urlList,
    engines: ['Microsoft Bing', 'ChatGPT Search', 'Microsoft Copilot', 'DuckDuckGo / Yep', 'Yandex', 'Naver', 'Seznam'],
    submittedAt: new Date().toISOString(),
    detail: detail.slice(0, 220),
    message: ok
      ? `Notificación IndexNow aceptada (${resp.status}).`
      : `IndexNow devolvió HTTP ${resp.status}: ${detail.slice(0, 140) || 'Revisa archivo de clave .txt en producción.'}`,
  };
}

function buildWorkspacePayload(cloudState, radarSettings) {
  return {
    emitter: EMITTER_CONFIG,
    categories: CATEGORIES,
    catalog: CATALOG_ITEMS,
    logistics: LOGISTICS_CONFIG,
    presets: PRESETS,
    defaultTerms: DEFAULT_TERMS,
    cloudQuotes: cloudState.quotes || [],
    storageMode: cloudState.storageMode || 'local',
    cloudWarning: cloudState.cloudWarning || null,
    radarSettings: radarSettings || null,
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
      const [cloudState, radarSettings] = await Promise.all([fetchCloudQuotes(), fetchRadarSettings()]);
      return res.status(200).json({
        ok: true,
        token: session.token,
        expiresAt: session.expiresAt,
        workspace: buildWorkspacePayload(cloudState, radarSettings),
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

    if (action === 'analytics_dashboard' && req.method === 'GET') {
      const days = url.searchParams.get('days') || '30';
      const pageFilter = url.searchParams.get('page') || 'all';
      const sourceFilter = url.searchParams.get('source') || 'all';
      const result = await fetchAnalyticsDashboard({ days, pageFilter, sourceFilter });
      return res.status(200).json(result);
    }

    if (action === 'seo_audit' && req.method === 'GET') {
      const result = await runLiveSeoAudit();
      return res.status(200).json(result);
    }

    if (action === 'get_radar_settings' && req.method === 'GET') {
      const settings = await fetchRadarSettings();
      return res.status(200).json({ ok: true, ...settings });
    }

    if (action === 'save_radar_settings' && req.method === 'POST') {
      const saved = await saveRadarSettings({ clarityProjectId: body.clarityProjectId || '' });
      return res.status(200).json(saved);
    }

    if (action === 'competitor_compare' && (req.method === 'GET' || req.method === 'POST')) {
      const ownPath = url.searchParams.get('ownPath') || body.ownPath || '/';
      const competitorUrl = url.searchParams.get('competitorUrl') || body.competitorUrl || '';
      const result = await compareCompetitor({ ownPath, competitorUrl });
      return res.status(200).json(result);
    }

    if (action === 'pagespeed_check' && (req.method === 'GET' || req.method === 'POST')) {
      const targetUrl = url.searchParams.get('url') || body.url || '/';
      const strategy = url.searchParams.get('strategy') || body.strategy || 'mobile';
      const result = await runPageSpeedCheck({ targetUrl, strategy });
      return res.status(200).json(result);
    }

    if (action === 'indexnow_submit' && req.method === 'POST') {
      const result = await submitIndexNow({ urls: body.urls });
      return res.status(200).json(result);
    }

    return res.status(400).json({ ok: false, error: `Acción no soportada: ${action}` });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'Error interno procesando solicitud admin.',
    });
  }
};

module.exports.__internals = {
  isPrivateIpAddress,
  validatePublicHttpUrl,
  extractSeoSignalsFromHtml,
  parseRobotsTxtAiBots,
  scorePageReadiness,
  extractPsiMetrics,
};
