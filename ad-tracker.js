(function () {
  'use strict';

  try {
    var params = new URLSearchParams(window.location.search || '');
    if (params.get('notrack') === '1') return;
    if (window.localStorage && localStorage.getItem('ad_ignore_tracking') === '1') return;
    if (window.navigator && navigator.webdriver && params.get('testtrack') !== '1') return;
  } catch (_) {}

  var TRACK_ENDPOINT = (function () {
    var h = (window.location.hostname || '').toLowerCase();
    if (h.endsWith('.vercel.app') || h === 'localhost' || h === '127.0.0.1') {
      return '/api/track';
    }
    return 'https://austral-drones.vercel.app/api/track';
  })();

  function normPath(p) {
    var raw = String(p || '/').split('?')[0].split('#')[0].trim() || '/';
    if (raw === '/index.html') return '/';
    if (raw === '/ai-solutions') return '/ai-solutions.html';
    if (raw === '/masterplan360') return '/masterplan360.html';
    if (raw === '/agenda') return '/agenda.html';
    return raw;
  }

  function genId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function getVisitorId() {
    try {
      var k = 'ad_vid_v1';
      var v = localStorage.getItem(k);
      if (!v) {
        v = genId('v');
        localStorage.setItem(k, v);
      }
      return v;
    } catch (_) {
      return genId('v');
    }
  }

  function parseCampaignParams() {
    var p = new URLSearchParams(window.location.search || '');
    var clickIdType = p.get('gclid')
      ? 'gclid'
      : p.get('fbclid')
        ? 'fbclid'
        : p.get('ttclid')
          ? 'ttclid'
          : '';
    return {
      utmSource: (p.get('utm_source') || '').trim().slice(0, 80),
      utmMedium: (p.get('utm_medium') || '').trim().slice(0, 80),
      utmCampaign: (p.get('utm_campaign') || '').trim().slice(0, 120),
      utmContent: (p.get('utm_content') || '').trim().slice(0, 120),
      utmTerm: (p.get('utm_term') || '').trim().slice(0, 120),
      clickIdType: clickIdType,
    };
  }

  function isExternalRef(ref) {
    if (!ref) return false;
    try {
      var refHost = new URL(ref).hostname.toLowerCase();
      var curHost = (window.location.hostname || '').toLowerCase();
      return refHost && refHost !== curHost && !refHost.endsWith('australdrone.cl');
    } catch (_) {
      return false;
    }
  }

  var currentPath = normPath(window.location.pathname);
  var currentUtm = parseCampaignParams();
  var currentRef = document.referrer || '';

  function getSessionContext() {
    var key = 'ad_session_ctx_v1';
    var hasCampaign = Boolean(currentUtm.utmSource || currentUtm.utmCampaign || currentUtm.clickIdType);
    var extRef = isExternalRef(currentRef);
    var ctx = null;
    try {
      ctx = JSON.parse(sessionStorage.getItem(key) || 'null');
    } catch (_) {
      ctx = null;
    }
    if (!ctx || !ctx.sessionId || hasCampaign || extRef) {
      ctx = {
        sessionId: genId('s'),
        landingPath: currentPath,
        initialReferrer: currentRef,
        initialUtm: currentUtm,
        journey: [currentPath],
      };
    } else {
      if (!Array.isArray(ctx.journey)) ctx.journey = [ctx.landingPath || currentPath];
      if (ctx.journey[ctx.journey.length - 1] !== currentPath) {
        ctx.journey.push(currentPath);
      }
      if (ctx.journey.length > 15) ctx.journey = ctx.journey.slice(-15);
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(ctx));
    } catch (_) {}
    return ctx;
  }

  var visitorId = getVisitorId();
  var sessionCtx = getSessionContext();

  var activeMs = 0;
  var visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
  var maxScrollPct = 0;
  var lastReportedSec = -1;
  var lastReportedScroll = -1;

  function computeActiveSec() {
    var ms = activeMs + (visibleSince ? Math.max(0, Date.now() - visibleSince) : 0);
    return Math.min(14400, Math.round(ms / 1000));
  }

  function updateScroll() {
    try {
      var doc = document.documentElement;
      var body = document.body;
      var totalH = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0, 1);
      var pos = (window.scrollY || window.pageYOffset || 0) + (window.innerHeight || 0);
      var pct = Math.max(0, Math.min(100, Math.round((pos / totalH) * 100)));
      if (pct > maxScrollPct) maxScrollPct = pct;
    } catch (_) {}
  }

  document.addEventListener('scroll', updateScroll, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (visibleSince) {
        activeMs += Math.max(0, Date.now() - visibleSince);
        visibleSince = 0;
      }
      flushEngagement();
    } else {
      visibleSince = Date.now();
    }
  });

  function buildPayload(eventType, extra) {
    updateScroll();
    var utm = sessionCtx.initialUtm || {};
    var payload = {
      sessionId: sessionCtx.sessionId,
      visitorId: visitorId,
      eventType: eventType,
      pagePath: currentPath,
      pageTitle: (document.title || '').slice(0, 140),
      referrerUrl: sessionCtx.initialReferrer || currentRef || '',
      utmSource: utm.utmSource || '',
      utmMedium: utm.utmMedium || '',
      utmCampaign: utm.utmCampaign || '',
      utmContent: utm.utmContent || '',
      utmTerm: utm.utmTerm || '',
      clickIdType: utm.clickIdType || '',
      durationSec: computeActiveSec(),
      scrollPct: maxScrollPct,
      landingPath: sessionCtx.landingPath || currentPath,
      journey: sessionCtx.journey || [currentPath],
    };
    if (extra) {
      if (extra.ctaLabel) payload.ctaLabel = extra.ctaLabel;
      if (extra.ctaTarget) payload.ctaTarget = extra.ctaTarget;
    }
    return payload;
  }

  var clarityLoaded = false;

  function pushClarityTag(k, v) {
    if (!v || typeof window.clarity !== 'function') return;
    try {
      window.clarity('set', k, String(v).slice(0, 120));
    } catch (_) {}
  }

  function initMicrosoftClarity(clarityId, meta) {
    var cleanId = String(clarityId || '').trim();
    if (!/^[a-z0-9_-]{6,32}$/i.test(cleanId)) return;

    if (typeof window.clarity !== 'function') {
      window.clarity = function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
      };
    }

    if (!clarityLoaded) {
      clarityLoaded = true;
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.clarity.ms/tag/' + encodeURIComponent(cleanId);
      var first = document.getElementsByTagName('script')[0];
      if (first && first.parentNode) first.parentNode.insertBefore(s, first);
      else if (document.head) document.head.appendChild(s);
    }

    try {
      window.clarity('identify', visitorId, sessionCtx.sessionId, currentPath);
    } catch (_) {}

    pushClarityTag('landing_page', sessionCtx.landingPath || currentPath);
    pushClarityTag('current_page', currentPath);
    if (currentUtm.utmCampaign) pushClarityTag('utm_campaign', currentUtm.utmCampaign);
    if (meta) {
      if (meta.sourceName) {
        pushClarityTag('source', meta.sourceName + (meta.sourceCategory ? ' (' + meta.sourceCategory + ')' : ''));
      }
      var geo = [meta.city, meta.region].filter(Boolean).join(', ');
      if (geo) pushClarityTag('city_geo', geo);
    }
  }

  function sendPayload(payload, preferBeacon, onResponse) {
    var body = JSON.stringify(payload);
    if (preferBeacon && navigator.sendBeacon) {
      try {
        var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(TRACK_ENDPOINT, blob)) return;
      } catch (_) {}
    }
    try {
      fetch(TRACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: body,
        keepalive: Boolean(preferBeacon),
        mode: 'cors',
      })
        .then(function (r) {
          return r && r.ok && onResponse ? r.json() : null;
        })
        .then(function (data) {
          if (data && onResponse) onResponse(data);
        })
        .catch(function () {});
    } catch (_) {}
  }

  function emitTrackedEvent(eventType, extra, preferBeacon) {
    sendPayload(buildPayload(eventType, extra), preferBeacon);
    if (clarityLoaded && typeof window.clarity === 'function') {
      if (extra && extra.ctaLabel) pushClarityTag('intent_plan', extra.ctaLabel);
      try {
        window.clarity('event', eventType);
      } catch (_) {}
    }
  }

  function flushEngagement() {
    var sec = computeActiveSec();
    updateScroll();
    if (sec === lastReportedSec && maxScrollPct === lastReportedScroll) return;
    if (sec < 2 && maxScrollPct < 15) return;
    lastReportedSec = sec;
    lastReportedScroll = maxScrollPct;
    sendPayload(buildPayload('engagement'), true);
  }

  window.addEventListener('pagehide', flushEngagement);

  function classifyWhatsAppCta(anchor) {
    var href = anchor.getAttribute('href') || '';
    var txt = (anchor.textContent || '').replace(/\s+/g, ' ').trim();
    var combined = (href + ' ' + txt).toLowerCase();
    if (/160\.000|base digital|crear.*landing page/.test(combined)) return 'WhatsApp · Landing Base ($160k)';
    if (/due[ñn]o pro|320\.000/.test(combined)) return 'WhatsApp · Pack Dueño Pro ($320k)';
    if (/m[aá]xima conversi[oó]n|480\.000/.test(combined)) return 'WhatsApp · Máxima Conversión IA ($480k)';
    if (/multipropiedad|300\.000/.test(combined)) return 'WhatsApp · Ecosistema Multipropiedad ($300k+)';
    if (/ahorro de/.test(combined)) return 'WhatsApp · Calculadora de Ahorro';
    if (/masterplan|360/.test(combined)) return 'WhatsApp · Cotizar MasterPlan 360°';
    if (/caba[ñn]a|hospedaje/.test(combined)) return 'WhatsApp · Dron/FPV Cabañas';
    if (/corredora|alianza mensual/.test(combined)) return 'WhatsApp · Corredoras / Inmobiliarias';
    if (/terragestion/.test(combined)) return 'WhatsApp · Caso Inmobiliaria';
    if (/video 4k|pantalla completa/.test(combined)) return 'WhatsApp · Video Reel 4K';
    if (/parcelas|terreno|pack.*videos/.test(combined)) return 'WhatsApp · Pack Parcelas & Terrenos';
    if (txt && txt.length >= 3) return 'WhatsApp · ' + txt.slice(0, 60);
    return 'WhatsApp · Contacto Directo';
  }

  document.addEventListener('click', function (e) {
    var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (anchor) {
      var href = anchor.getAttribute('href') || '';
      if (/wa\.me|whatsapp\.com/i.test(href)) {
        emitTrackedEvent('whatsapp_click', {
          ctaLabel: classifyWhatsAppCta(anchor),
          ctaTarget: href.split('?')[0].slice(0, 120),
        }, true);
        return;
      }
      if (/altobonito-1\.vercel\.app/i.test(href)) {
        emitTrackedEvent('tool_use', { ctaLabel: 'Demo Externo · Alto Bonito Básico', ctaTarget: href }, true);
        return;
      }
      if (/austral-360-premium\.vercel\.app/i.test(href)) {
        emitTrackedEvent('tool_use', { ctaLabel: 'Demo Externo · MasterPlan Premium + IA', ctaTarget: href }, true);
        return;
      }
    }

    var calcBtn = e.target && e.target.closest ? e.target.closest('#calcPresets button') : null;
    if (calcBtn) {
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Calculadora Ahorro · ' + (calcBtn.textContent || '').trim(),
        ctaTarget: currentPath + '#comparativa',
      }, false);
      return;
    }

    var modelBtn = e.target && e.target.closest ? e.target.closest('#btnModelBasic, #btnModelPremium') : null;
    if (modelBtn) {
      emitTrackedEvent('tool_use', {
        ctaLabel: modelBtn.id === 'btnModelBasic' ? 'Visor MasterPlan · Cambio a Básico Alto Bonito' : 'Visor MasterPlan · Cambio a Premium IA',
        ctaTarget: currentPath,
      }, false);
      return;
    }

    var searchBtn = e.target && e.target.closest ? e.target.closest('#search-btn') : null;
    if (searchBtn) {
      var qInput = document.getElementById('loc-search');
      var qVal = qInput && qInput.value ? qInput.value.trim().slice(0, 60) : 'búsqueda mapa';
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Agenda Clima · Lugar: ' + qVal,
        ctaTarget: currentPath,
      }, false);
    }
  }, true);

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    var locEl = form.querySelector('[name="location"]');
    var svcEl = form.querySelector('[name="service"]');
    var locVal = locEl && locEl.value ? locEl.value.trim().slice(0, 50) : '';
    var svcVal = svcEl && svcEl.value ? svcEl.value.trim().slice(0, 60) : '';
    var label = 'Formulario Web' + (svcVal ? ' · ' + svcVal : '') + (locVal ? ' (' + locVal + ')' : '');
    emitTrackedEvent('form_submit', {
      ctaLabel: label.slice(0, 140),
      ctaTarget: currentPath,
    }, true);
  }, true);

  setTimeout(function () {
    sendPayload(buildPayload('pageview'), false, function (data) {
      if (data && data.clarityId) {
        initMicrosoftClarity(data.clarityId, data);
      }
    });
  }, 350);
})();
