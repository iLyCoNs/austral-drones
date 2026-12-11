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
    defaultDesc: 'Solución llave en mano para venta directa sin comisión de corretaje: Landing Page exclusiva + dominio anual + filmación Dron 4K con trazado digital de deslindes + 15 fotos terrestres HDR + 1 video vertical RRSS.',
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

  // 3. Dron 4K & FPV
  {
    code: 'DRON-5K',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Sitio hasta 5.000 m²',
    defaultDesc: 'Captura aérea 4K en terreno (tramo hasta 5.000 m²), 1 video vertical editado con títulos animados, música en tendencia y datos clave listo para publicación en redes o ficha web.',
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
    title: 'Pack Parcelas / Sitios RRSS 4K (0,5 a 2 Hectáreas)',
    defaultDesc: 'Pack completo de 2 videos verticales 4K editados con rótulos de rol, factibilidad agua/luz y música en tendencia más 5 fotografías aéreas panorámicas en alta resolución.',
    unit: 'Pack',
    defaultQty: 1,
    unitPrice: 129999,
    internalCost: 25000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Pack $129.999',
  },
  {
    code: 'DRON-5HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo 2 a 5 Hectáreas',
    defaultDesc: 'Rodaje aéreo de 2 a 5 hectáreas destacando accesos, orientación y entorno: Pack de 2 videos editados (1 panorámico 16:9 + 1 vertical 9:16) más 5 fotografías aéreas en alta resolución.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 199999,
    internalCost: 35000,
    defaultTax: 'IVA 19% Vta',
    badge: '2 a 5 Ha',
  },
  {
    code: 'DRON-20HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Campo / Loteo 5 a 20 Ha',
    defaultDesc: 'Jornada extendida en 4K para campos de 5 a 20 hectáreas: Pack de 3 videos (1 panorámico YouTube 16:9 + 2 reels verticales 9:16) más 10 fotografías aéreas estratégicas.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 299999,
    internalCost: 50000,
    defaultTax: 'IVA 19% Vta',
    badge: '5 a 20 Ha',
  },
  {
    code: 'DRON-50HA',
    category: 'dron',
    title: 'Producción Aérea Dron 4K — Fundo 20 a 50 Hectáreas',
    defaultDesc: 'Cobertura exhaustiva para fundos de 20 a 50 hectáreas: Pack de 4 videos (1 master 16:9 + 3 cápsulas verticales 9:16) más 15 fotografías aéreas panorámicas.',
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
    defaultDesc: 'Proyecto a medida para grandes fundos, estancias o loteos extensos (> 50 ha): 2 videos panorámicos 16:9 + 4 reels verticales 9:16 + 15 fotografías aéreas HDR.',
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
    title: 'Filmación Cinematográfica 4K + Deslindes Digitales',
    defaultDesc: 'Postproducción publicitaria premium con etalonaje de color profesional, trazado gráfico animado de deslindes en pantalla, tipografía corporativa y música licenciada.',
    unit: 'Video',
    defaultQty: 1,
    unitPrice: 220000,
    internalCost: 45000,
    defaultTax: 'IVA 19% Vta',
    badge: 'Cinematic $220k',
  },
  {
    code: 'DRON-FPV',
    category: 'dron',
    title: 'Tour FPV Inmersivo One-Shot (Casas / Bosques)',
    defaultDesc: 'Operación en dupla técnica para recorridos continuos de alta precisión sin cortes atravesando jardines, interiores habitacionales o bosque nativo en 4K estabilizado.',
    unit: 'Serv.',
    defaultQty: 1,
    unitPrice: 260000,
    internalCost: 70000,
    defaultTax: 'IVA 19% Vta',
    badge: 'CineFPV $260k',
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
  if (raw === '/ai-solutions') return '/ai-solutions.html';
  if (raw === '/masterplan360') return '/masterplan360.html';
  if (raw === '/agenda') return '/agenda.html';
  return raw;
}

async function fetchAnalyticsDashboard({ days = 30, pageFilter = 'all', sourceFilter = 'all' }) {
  const table = process.env.SUPABASE_ANALYTICS_TABLE || 'australdrone_analytics_events';
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    return {
      ok: true,
      setupRequired: true,
      storageMode: 'local',
      tableName: table,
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
  };
}

function extractTagContent(html, regex) {
  const m = html.match(regex);
  return m && m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
}

async function runLiveSeoAudit() {
  const targets = [
    { path: '/', url: 'https://australdrone.cl/', expectedGeo: 'CL' },
    { path: '/ai-solutions.html', url: 'https://australdrone.cl/ai-solutions.html', expectedGeo: 'CL' },
    { path: '/masterplan360.html', url: 'https://australdrone.cl/masterplan360.html', expectedGeo: 'CL' },
    { path: '/agenda.html', url: 'https://australdrone.cl/agenda.html', expectedGeo: 'CL' },
  ];

  const pageResults = await Promise.all(
    targets.map(async (t) => {
      try {
        const res = await fetch(t.url, { signal: AbortSignal.timeout(7000) });
        const html = await res.text();
        const title = extractTagContent(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
        const description = extractTagContent(html, /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)
          || extractTagContent(html, /<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["']/i);
        const canonical = extractTagContent(html, /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
        const robots = extractTagContent(html, /<meta[^>]*name=["']robots["'][^>]*content=["']([^"']+)["']/i);
        const geoRegion = extractTagContent(html, /<meta[^>]*name=["']geo\.region["'][^>]*content=["']([^"']+)["']/i);
        const geoPlacename = extractTagContent(html, /<meta[^>]*name=["']geo\.placename["'][^>]*content=["']([^"']+)["']/i);
        const h1Raw = extractTagContent(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const h1 = h1Raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const jsonLdBlocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
        let jsonLdValid = 0;
        for (const blk of jsonLdBlocks) {
          try {
            JSON.parse(blk[1]);
            jsonLdValid += 1;
          } catch (_) {}
        }
        const hasTracker = html.includes('ad-tracker.js');
        return {
          path: t.path,
          status: res.status,
          title,
          titleLen: title.length,
          descriptionLen: description.length,
          canonical,
          robots,
          geoRegion,
          geoPlacename,
          h1,
          jsonLdCount: jsonLdBlocks.length,
          jsonLdValid,
          hasTracker,
        };
      } catch (err) {
        return { path: t.path, status: 0, error: err && err.message ? err.message : 'fetch_failed' };
      }
    })
  );

  const metaFiles = {};
  await Promise.all(
    ['robots.txt', 'sitemap.xml', 'llms.txt'].map(async (fname) => {
      try {
        const r = await fetch(`https://australdrone.cl/${fname}`, { signal: AbortSignal.timeout(7000) });
        const txt = await r.text();
        const lastmods = [...txt.matchAll(/<lastmod>([^<]+)<\/lastmod>/gi)].map((m) => m[1]);
        const allowsLlmBots = /GPTBot|PerplexityBot|ClaudeBot|Google-Extended/i.test(txt);
        metaFiles[fname] = {
          status: r.status,
          bytes: txt.length,
          lines: txt.split(/\r?\n/).length,
          lastmods,
          allowsLlmBots,
        };
      } catch (err) {
        metaFiles[fname] = { status: 0, error: err && err.message ? err.message : 'fetch_failed' };
      }
    })
  );

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    pages: pageResults,
    files: metaFiles,
  };
}

function buildWorkspacePayload(cloudState) {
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

    return res.status(400).json({ ok: false, error: `Acción no soportada: ${action}` });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : 'Error interno procesando solicitud admin.',
    });
  }
};
