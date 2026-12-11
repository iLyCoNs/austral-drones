'use strict';

const crypto = require('crypto');

const ALLOWED_ORIGINS = new Set([
  'https://australdrone.cl',
  'https://www.australdrone.cl',
]);

const CHILE_REGION_NAMES = {
  AI: 'Aysén',
  AN: 'Antofagasta',
  AP: 'Arica y Parinacota',
  AR: 'La Araucanía',
  AT: 'Atacama',
  BI: 'Biobío',
  CO: 'Coquimbo',
  LI: 'O’Higgins',
  LL: 'Los Lagos',
  LR: 'Los Ríos',
  MA: 'Magallanes',
  ML: 'Maule',
  NB: 'Ñuble',
  RM: 'Región Metropolitana',
  TA: 'Tarapacá',
  VS: 'Valparaíso',
};

const BOT_UA_REGEX = /bot|crawler|spider|slurp|googlebot|bingbot|gptbot|chatgpt-user|oai-searchbot|perplexitybot|claudebot|anthropic|bytespider|ahrefs|semrush|mj12bot|dotbot|petalbot|facebookexternalhit|whatsapp\/|telegrambot|curl\/|wget\/|python-requests|go-http-client|headlesschrome|lighthouse|pagespeed|gtmetrix/i;

const LLM_HOSTS = [
  { re: /(^|\.)(chatgpt\.com|chat\.openai\.com)$/i, name: 'ChatGPT' },
  { re: /(^|\.)perplexity\.ai$/i, name: 'Perplexity' },
  { re: /(^|\.)(gemini\.google\.com|bard\.google\.com)$/i, name: 'Gemini' },
  { re: /(^|\.)claude\.ai$/i, name: 'Claude' },
  { re: /(^|\.)copilot\.microsoft\.com$/i, name: 'Copilot' },
  { re: /(^|\.)grok\.com$/i, name: 'Grok' },
  { re: /(^|\.)meta\.ai$/i, name: 'Meta AI' },
  { re: /(^|\.)(you\.com|phind\.com|poe\.com)$/i, name: 'Buscador IA' },
];

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i.test(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  return false;
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

function safeStr(val, maxLen = 220) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function safeInt(val, min = 0, max = 86400) {
  const n = Math.round(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function decodeHeaderValue(val) {
  const raw = safeStr(val, 140);
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch (_) {
    return raw;
  }
}

function parseUserAgent(ua) {
  const s = String(ua || '');
  let deviceType = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(s)) {
    deviceType = 'tablet';
  } else if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(s)) {
    deviceType = 'mobile';
  }

  let osName = 'Otro';
  if (/iphone|ipad|ipod/i.test(s)) osName = 'iOS';
  else if (/android/i.test(s)) osName = 'Android';
  else if (/windows/i.test(s)) osName = 'Windows';
  else if (/mac os x|macintosh/i.test(s)) osName = 'macOS';
  else if (/linux/i.test(s)) osName = 'Linux';

  let browserName = 'Otro';
  if (/instagram/i.test(s)) browserName = 'Instagram App';
  else if (/fban|fbav|fb_iab/i.test(s)) browserName = 'Facebook App';
  else if (/tiktok|bytedancewebview/i.test(s)) browserName = 'TikTok App';
  else if (/edg\//i.test(s)) browserName = 'Edge';
  else if (/opr\//i.test(s)) browserName = 'Opera';
  else if (/chrome|crios/i.test(s)) browserName = 'Chrome';
  else if (/firefox|fxios/i.test(s)) browserName = 'Firefox';
  else if (/safari/i.test(s)) browserName = 'Safari';

  return { deviceType, osName, browserName };
}

function extractHost(urlStr) {
  if (!urlStr) return '';
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function classifySource({ referrerUrl, utmSource, utmMedium, clickIdType, userAgent }) {
  const host = extractHost(referrerUrl);
  const utm = (utmSource || '').toLowerCase();
  const med = (utmMedium || '').toLowerCase();
  const ua = String(userAgent || '');

  // Explicit UTM AI/LLM or LLM referrer host
  for (const llm of LLM_HOSTS) {
    if (host && llm.re.test(host)) {
      return { sourceCategory: 'llm', sourceName: llm.name, referrerHost: host };
    }
  }
  if (/chatgpt|openai|perplexity|gemini|claude|copilot|llm/i.test(utm)) {
    const label = utm.includes('chatgpt') || utm.includes('openai')
      ? 'ChatGPT'
      : utm.includes('perplexity')
        ? 'Perplexity'
        : utm.includes('gemini')
          ? 'Gemini'
          : utm.includes('claude')
            ? 'Claude'
            : 'Buscador IA';
    return { sourceCategory: 'llm', sourceName: label, referrerHost: host || utm };
  }

  // Google Ads / Organic / Maps
  if (clickIdType === 'gclid' || (utm.includes('google') && /(cpc|ppc|paid|ads)/.test(med))) {
    return { sourceCategory: 'google', sourceName: 'Google Ads', referrerHost: host || 'google.com' };
  }
  if (host === 'maps.google.com' || (host.includes('google.') && /\/maps/.test(referrerUrl || '')) || utm === 'google_maps') {
    return { sourceCategory: 'google', sourceName: 'Google Maps', referrerHost: host || 'maps.google.com' };
  }
  if (/(^|\.)google\.[a-z.]+$/i.test(host) || utm === 'google') {
    return { sourceCategory: 'google', sourceName: 'Google Orgánico', referrerHost: host || 'google.cl' };
  }

  // Social networks (referrer host, UTM, fbclid/ttclid, or in-app browser UA)
  if (/instagram/i.test(host) || /instagram/i.test(utm) || /instagram/i.test(ua)) {
    return { sourceCategory: 'social', sourceName: 'Instagram', referrerHost: host || 'instagram.com' };
  }
  if (/facebook|fb\.me/i.test(host) || clickIdType === 'fbclid' || /facebook|\bfb\b/i.test(utm) || /fban|fbav/i.test(ua)) {
    return { sourceCategory: 'social', sourceName: 'Facebook / Meta', referrerHost: host || 'facebook.com' };
  }
  if (/tiktok/i.test(host) || clickIdType === 'ttclid' || /tiktok/i.test(utm) || /tiktok/i.test(ua)) {
    return { sourceCategory: 'social', sourceName: 'TikTok', referrerHost: host || 'tiktok.com' };
  }
  if (/youtube|youtu\.be/i.test(host) || /youtube/i.test(utm)) {
    return { sourceCategory: 'social', sourceName: 'YouTube', referrerHost: host || 'youtube.com' };
  }
  if (/linkedin/i.test(host) || /linkedin/i.test(utm)) {
    return { sourceCategory: 'social', sourceName: 'LinkedIn', referrerHost: host || 'linkedin.com' };
  }
  if (/wa\.me|whatsapp/i.test(host) || /whatsapp/i.test(utm)) {
    return { sourceCategory: 'social', sourceName: 'WhatsApp', referrerHost: host || 'wa.me' };
  }

  // Other search engines
  if (/(bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org|yandex\.)/i.test(host) || /(bing|duckduckgo|yahoo)/.test(utm)) {
    const label = host.includes('bing') || utm.includes('bing')
      ? 'Bing'
      : host.includes('duckduckgo') || utm.includes('duckduckgo')
        ? 'DuckDuckGo'
        : 'Otro Buscador';
    return { sourceCategory: 'bing_other', sourceName: label, referrerHost: host };
  }

  // Same-site internal navigation fallback
  if (/(^|\.)australdrone\.cl$/i.test(host) || /\.vercel\.app$/i.test(host)) {
    return { sourceCategory: 'direct', sourceName: 'Directo / Sitio', referrerHost: host };
  }

  if (host) {
    return { sourceCategory: 'bing_other', sourceName: host.replace(/^www\./, ''), referrerHost: host };
  }

  if (utm) {
    return { sourceCategory: 'social', sourceName: safeStr(utmSource, 40), referrerHost: utm };
  }

  return { sourceCategory: 'direct', sourceName: 'Directo', referrerHost: '' };
}

function normalizeChileRegion(countryCode, regionCode) {
  if (!regionCode) return '';
  if (countryCode === 'CL' && CHILE_REGION_NAMES[regionCode]) {
    return CHILE_REGION_NAMES[regionCode];
  }
  return regionCode;
}

const DEFAULT_CLARITY_ID = 'zr5yaq8jga';
const CLARITY_ID_RE = /^[a-z0-9_-]{6,32}$/i;
let clarityCache = { id: '', expiresAt: 0 };

function buildSupabaseHeaders(serviceKey, extra = {}) {
  const key = String(serviceKey || '').trim();
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
    ...extra,
  };
  if (!key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function getClarityProjectId() {
  const envId = safeStr(process.env.CLARITY_PROJECT_ID || '', 40);
  const now = Date.now();
  if (clarityCache.expiresAt > now) {
    return clarityCache.id;
  }

  let resolved = CLARITY_ID_RE.test(envId) ? envId : DEFAULT_CLARITY_ID;
  const url = String(process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (url && key) {
    try {
      const table = process.env.SUPABASE_QUOTES_TABLE || 'australdrone_quotes';
      const base = url.replace(/\/+$/, '');
      const resp = await fetch(`${base}/rest/v1/${table}?id=eq.__ad_radar_settings__&select=payload&limit=1`, {
        method: 'GET',
        headers: buildSupabaseHeaders(key),
        signal: AbortSignal.timeout(2500),
      });
      if (resp.ok) {
        const rows = await resp.json().catch(() => []);
        const p = rows && rows[0] && rows[0].payload;
        if (p && Object.prototype.hasOwnProperty.call(p, 'clarityProjectId')) {
          const cloudId = safeStr(p.clarityProjectId, 40);
          resolved = CLARITY_ID_RE.test(cloudId) ? cloudId : '';
        }
      }
    } catch (_) {}
  }

  clarityCache = { id: resolved, expiresAt: now + 60000 };
  return resolved;
}

async function insertAnalyticsRow(row) {
  const url = String(process.env.SUPABASE_URL || '').trim();
  const key = String(process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) {
    return { saved: false, reason: 'supabase_not_configured' };
  }
  const table = process.env.SUPABASE_ANALYTICS_TABLE || 'australdrone_analytics_events';
  const base = url.replace(/\/+$/, '');
  const resp = await fetch(`${base}/rest/v1/${table}`, {
    method: 'POST',
    headers: buildSupabaseHeaders(key, { Prefer: 'return=minimal' }),
    body: JSON.stringify(row),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    if (errText.includes('42P01') || errText.includes('does not exist') || resp.status === 404) {
      return { saved: false, reason: 'table_not_initialized' };
    }
    throw new Error(`Supabase HTTP ${resp.status}: ${errText.slice(0, 120)}`);
  }
  return { saved: true };
}

module.exports = async (req, res) => {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const ua = String(req.headers['user-agent'] || '');
  if (!ua || BOT_UA_REGEX.test(ua)) {
    return res.status(200).json({ ok: true, ignored: 'bot' });
  }

  let body = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body || '{}');
    } catch (_) {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body;
  }

  const sessionId = safeStr(body.sessionId, 64);
  const pagePath = safeStr(body.pagePath, 160) || '/';
  const rawType = safeStr(body.eventType, 32) || 'pageview';
  const allowedTypes = new Set(['pageview', 'engagement', 'whatsapp_click', 'form_submit', 'cta_click', 'tool_use']);
  const eventType = allowedTypes.has(rawType) ? rawType : 'pageview';

  if (!sessionId) {
    return res.status(400).json({ ok: false, error: 'sessionId required' });
  }

  const referrerUrl = safeStr(body.referrerUrl, 500);
  const utmSource = safeStr(body.utmSource, 80);
  const utmMedium = safeStr(body.utmMedium, 80);
  const utmCampaign = safeStr(body.utmCampaign, 120);
  const utmContent = safeStr(body.utmContent, 120);
  const utmTerm = safeStr(body.utmTerm, 120);
  const clickIdType = safeStr(body.clickIdType, 20) || null;

  const sourceInfo = classifySource({
    referrerUrl,
    utmSource,
    utmMedium,
    clickIdType,
    userAgent: ua,
  });

  const uaInfo = parseUserAgent(ua);
  const countryCode = safeStr(req.headers['x-vercel-ip-country'], 8) || 'CL';
  const regionCode = safeStr(req.headers['x-vercel-ip-country-region'], 16);
  const cityName = decodeHeaderValue(req.headers['x-vercel-ip-city']) || safeStr(body.fallbackCity, 80) || '';
  const latNum = Number(req.headers['x-vercel-ip-latitude']);
  const lonNum = Number(req.headers['x-vercel-ip-longitude']);

  const journeyArr = Array.isArray(body.journey)
    ? body.journey.slice(0, 12).map((p) => safeStr(p, 120)).filter(Boolean)
    : [pagePath];

  const row = {
    id: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    session_id: sessionId,
    visitor_id: safeStr(body.visitorId, 64) || null,
    event_type: eventType,
    page_path: pagePath,
    page_title: safeStr(body.pageTitle, 140) || null,
    referrer_url: referrerUrl || null,
    referrer_host: sourceInfo.referrerHost || null,
    source_category: sourceInfo.sourceCategory,
    source_name: sourceInfo.sourceName,
    utm_source: utmSource || null,
    utm_medium: utmMedium || null,
    utm_campaign: utmCampaign || null,
    utm_content: utmContent || null,
    utm_term: utmTerm || null,
    click_id_type: clickIdType,
    cta_label: safeStr(body.ctaLabel, 140) || null,
    cta_target: safeStr(body.ctaTarget, 180) || null,
    duration_sec: safeInt(body.durationSec, 0, 14400),
    scroll_pct: safeInt(body.scrollPct, 0, 100),
    device_type: uaInfo.deviceType,
    os_name: uaInfo.osName,
    browser_name: uaInfo.browserName,
    country_code: countryCode,
    region_name: normalizeChileRegion(countryCode, regionCode) || null,
    city_name: cityName || null,
    latitude: Number.isFinite(latNum) ? latNum : null,
    longitude: Number.isFinite(lonNum) ? lonNum : null,
    landing_path: safeStr(body.landingPath, 160) || pagePath,
    journey_json: journeyArr,
  };

  try {
    const [result, clarityId] = await Promise.all([
      insertAnalyticsRow(row),
      eventType === 'pageview' ? getClarityProjectId() : Promise.resolve(''),
    ]);
    const payloadOut = { ok: true, ...result };
    if (eventType === 'pageview') {
      payloadOut.clarityId = clarityId || '';
      payloadOut.sourceCategory = sourceInfo.sourceCategory;
      payloadOut.sourceName = sourceInfo.sourceName;
      payloadOut.city = cityName || '';
      payloadOut.region = row.region_name || '';
    }
    return res.status(200).json(payloadOut);
  } catch (err) {
    return res.status(200).json({ ok: false, error: err && err.message ? err.message : 'track_failed' });
  }
};
