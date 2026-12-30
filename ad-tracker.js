(function () {
  'use strict';

  function registerAustralWebMCPTools() {
    try {
      var mc =
        (typeof document !== 'undefined' && document.modelContext) ||
        (typeof navigator !== 'undefined' && navigator.modelContext);
      if (!mc) return;

      var tools = [
        {
          name: 'cotizar_servicio_drone',
          description:
            'Calcula tarifa referencial en CLP para grabacion con dron 4K/FPV, fotografia o MasterPlan 360 segun tipo de propiedad y comuna en Chile / Region de Los Lagos.',
          inputSchema: {
            type: 'object',
            properties: {
              tipo_propiedad: {
                type: 'string',
                enum: [
                  'sitio_5000m2',
                  'parcela_05_2ha',
                  'avance_obras_empresa_evento',
                  'campo_2_5ha',
                  'campo_5_10ha',
                  'campo_10_20ha',
                  'campo_20_50ha',
                  'campo_mas_50ha',
                  'landing_sin_corredora',
                  'pack_dueno_pro',
                  'masterplan_360',
                ],
                description: 'Categoria de servicio audiovisual o digital requerida.',
              },
              ubicacion: {
                type: 'string',
                description: 'Comuna o localidad en Chile (ej. Puerto Montt, Puerto Varas, Chiloe, Santiago).',
              },
              edicion_express: {
                type: 'boolean',
                description: 'Si requiere entrega prioritaria en 24 horas (+$30.000 CLP).',
              },
            },
            required: ['tipo_propiedad'],
          },
          execute: function (args) {
            var basePrices = {
              sitio_5000m2: { nombre: '1 Video Dron 4K Express (Toma Puntual o Sitio hasta 5.000 m2)', clp: 59999 },
              parcela_05_2ha: { nombre: 'Pack Parcela / Propiedad 4K (0,5 a 2 ha · 2 Videos + 5 Fotos)', clp: 129999 },
              avance_obras_empresa_evento: { nombre: 'Media Jornada Dron B2B: Avance de Obras, Empresa, Industria o Evento', clp: 199999 },
              campo_2_5ha: { nombre: 'Campo o Loteo (2 a 5 ha)', clp: 199999 },
              campo_5_10ha: { nombre: 'Campo o Loteo (5 a 10 ha · 2 Videos 4K + 8 Fotos HDR)', clp: 249999 },
              campo_10_20ha: { nombre: 'Campo, Loteo o Planta (10 a 20 ha · 3 Videos 4K + 10 Fotos HDR)', clp: 329999 },
              campo_20_50ha: { nombre: 'Campo Extenso (20 a 50 ha)', clp: 449999 },
              campo_mas_50ha: { nombre: 'Fundo +50 ha', clp: 599999 },
              landing_sin_corredora: { nombre: 'Landing Page Vender Sin Corredora + Dominio .cl NIC.cl', clp: 160000 },
              pack_dueno_pro: { nombre: 'Pack Dueno Pro (Web + Dron 4K + 15 Fotos + Video RRSS)', clp: 320000 },
              masterplan_360: { nombre: 'MasterPlan 360 Interactivo Loteo (Pago Unico)', clp: 490000 },
            };
            var item = basePrices[(args && args.tipo_propiedad) || 'parcela_05_2ha'] || basePrices.parcela_05_2ha;
            var expressFee = args && args.edicion_express ? 30000 : 0;
            var loc = (args && args.ubicacion) ? String(args.ubicacion).trim() : 'Puerto Montt / Los Lagos';
            var out = {
              servicio: item.nombre,
              valor_base_clp: item.clp,
              adicional_express_clp: expressFee,
              estimado_sin_traslado_clp: item.clp + expressFee,
              ubicacion_consultada: loc,
              nota_logistica: /puerto montt/i.test(loc)
                ? 'Sin recargo base de traslado dentro de Puerto Montt.'
                : 'Traslado cotizado segun distancia real desde Puerto Montt (todo Chile).',
              whatsapp_directo: 'https://wa.me/56987491964',
            };
            return { content: [{ type: 'text', text: JSON.stringify(out) }] };
          },
        },
        {
          name: 'comparar_ahorro_sin_corredora',
          description:
            'Estima el ahorro neto en CLP al vender una propiedad directo sin corredora frente al 2.38% (2% + IVA) de comision tradicional.',
          inputSchema: {
            type: 'object',
            properties: {
              valor_propiedad_clp: {
                type: 'number',
                description: 'Precio estimado de venta de la propiedad en pesos chilenos (CLP).',
              },
            },
            required: ['valor_propiedad_clp'],
          },
          execute: function (args) {
            var price = Math.max(1000000, Number(args && args.valor_propiedad_clp) || 50000000);
            var comisionTipica = Math.round(price * 0.0238);
            var packPro = 320000;
            var landingBase = 169990;
            var out = {
              valor_propiedad_clp: price,
              comision_corredora_referencial_clp: comisionTipica,
              ahorro_neto_con_pack_dueno_pro_clp: Math.max(0, comisionTipica - packPro),
              ahorro_neto_con_landing_base_clp: Math.max(0, comisionTipica - landingBase),
              url_planes: 'https://australdrone.cl/vender-sin-corredora.html#precios',
            };
            return { content: [{ type: 'text', text: JSON.stringify(out) }] };
          },
        },
        {
          name: 'obtener_contacto_y_agenda',
          description:
            'Entrega canales directos de AustralDrone.cl, cobertura en todo Chile y enlace al simulador climatico de vuelos.',
          inputSchema: {
            type: 'object',
            properties: {},
          },
          execute: function () {
            var out = {
              empresa: 'AustralDrone.cl',
              telefono_whatsapp: '+56 9 8749 1964',
              whatsapp_url: 'https://wa.me/56987491964',
              email: 'info@australdrone.cl',
              servicio_grabacion_dron_url: 'https://australdrone.cl/servicio-grabacion-dron-puerto-montt.html',
              campos_osorno_rio_bueno_url: 'https://australdrone.cl/dron-osorno-rio-bueno-campos.html',
              valdivia_los_rios_url: 'https://australdrone.cl/dron-valdivia-los-rios-parcelas-campos.html',
              chiloe_parcelas_campos_url: 'https://australdrone.cl/dron-chiloe-parcelas-campos.html',
              hornopiren_carretera_austral_url: 'https://australdrone.cl/dron-hornopiren-carretera-austral.html',
              agenda_climatica_url: 'https://australdrone.cl/agenda.html',
              masterplan_360_url: 'https://australdrone.cl/masterplan360.html',
              vender_sin_corredora_url: 'https://australdrone.cl/vender-sin-corredora.html',
              guia_como_vender_sin_corredor_url: 'https://australdrone.cl/como-vender-sin-corredor-chile.html',
              landing_vender_terreno_url: 'https://australdrone.cl/landing-page-vender-terreno-sin-corredores.html',
            };
            return { content: [{ type: 'text', text: JSON.stringify(out) }] };
          },
        },
      ];

      if (typeof mc.registerTool === 'function') {
        tools.forEach(function (tool) {
          try {
            Promise.resolve(mc.registerTool(tool)).catch(function () {});
          } catch (_) {}
        });
      } else if (typeof mc.provideContext === 'function') {
        try {
          Promise.resolve(mc.provideContext({ tools: tools })).catch(function () {});
        } catch (_) {}
      }
    } catch (_) {}
  }

  registerAustralWebMCPTools();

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
    if (/^\/servicio-(?:de-)?dron(?:e)?(?:-chile|-puerto-montt)?$/i.test(raw) || raw === '/servicio-grabacion-dron' || raw === '/servicio-grabacion-dron-puerto-montt') return '/servicio-grabacion-dron-puerto-montt.html';
    if (raw === '/vender-sin-corredora' || raw === '/ai-solutions' || raw === '/ai-solutions.html') return '/vender-sin-corredora.html';
    if (raw === '/como-vender-sin-corredor-chile') return '/como-vender-sin-corredor-chile.html';
    if (raw === '/seguimiento-avance-obras-dron-chile') return '/seguimiento-avance-obras-dron-chile.html';
    if (raw === '/dron-osorno-rio-bueno-campos') return '/dron-osorno-rio-bueno-campos.html';
    if (raw === '/dron-valdivia-los-rios-parcelas-campos') return '/dron-valdivia-los-rios-parcelas-campos.html';
    if (raw === '/dron-chiloe-parcelas-campos') return '/dron-chiloe-parcelas-campos.html';
    if (raw === '/dron-hornopiren-carretera-austral') return '/dron-hornopiren-carretera-austral.html';
    if (raw === '/landing-page-vender-terreno-sin-corredores') return '/landing-page-vender-terreno-sin-corredores.html';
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
    if (/avance.*obra|inspecci[oó]n/.test(combined)) return 'WhatsApp · Dron Avance de Obras';
    if (/corporativo|industrial|empresa/.test(combined)) return 'WhatsApp · Dron Empresas / Industria';
    if (/evento|comercial|spot/.test(combined)) return 'WhatsApp · Dron Eventos / Publicidad';
    if (/caba[ñn]a|hospedaje|tour.*fpv/.test(combined)) return 'WhatsApp · Dron/FPV Cabañas & Hoteles';
    if (/corredora|alianza mensual/.test(combined)) return 'WhatsApp · Corredoras / Inmobiliarias';
    if (/terragestion/.test(combined)) return 'WhatsApp · Caso Inmobiliaria';
    if (/video 4k|pantalla completa/.test(combined)) return 'WhatsApp · Video Reel 4K';
    if (/cotizar.*dron|grabaci[oó]n.*dron/.test(combined)) return 'WhatsApp · Cotizar Grabación Dron';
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

    var quoteBtn = e.target && e.target.closest ? e.target.closest('#sendQuoteBtn, #q-sticky-wa-btn') : null;
    if (quoteBtn) {
      var mainSendBtn = document.getElementById('sendQuoteBtn');
      var customSummary = (mainSendBtn && mainSendBtn.getAttribute('data-quote-summary')) || quoteBtn.getAttribute('data-quote-summary');
      if (customSummary) {
        emitTrackedEvent('whatsapp_click', {
          ctaLabel: ('WhatsApp · Cotizador (' + customSummary + ')').slice(0, 120),
          ctaTarget: 'https://wa.me/56987491964',
        }, true);
        return;
      }
      var svcSel = document.getElementById('propValueSelect');
      var zoneSel = document.getElementById('zoneSelect');
      var svcTxt = svcSel && svcSel.options && svcSel.selectedIndex >= 0 ? (svcSel.options[svcSel.selectedIndex].text || '').split('—')[0].trim().slice(0, 42) : 'Dron';
      var zoneTxt = zoneSel && zoneSel.options && zoneSel.selectedIndex >= 0 ? (zoneSel.options[zoneSel.selectedIndex].text || '').split('(')[0].trim().slice(0, 28) : '';
      emitTrackedEvent('whatsapp_click', {
        ctaLabel: 'WhatsApp · Cotizador (' + svcTxt + (zoneTxt ? ' · ' + zoneTxt : '') + ')',
        ctaTarget: 'https://wa.me/56987491964',
      }, true);
      return;
    }

    var calcBtn = e.target && e.target.closest ? e.target.closest('#calcPresets button, .preset-price-btn') : null;
    if (calcBtn) {
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Calculadora Ahorro · ' + (calcBtn.textContent || '').trim(),
        ctaTarget: currentPath + '#calculadora',
      }, false);
      return;
    }

    var quoteLocBtn = e.target && e.target.closest ? e.target.closest('#q-btn-search, #q-quick-cities button') : null;
    if (quoteLocBtn) {
      var qLocIn = document.getElementById('q-loc-search');
      var locVal = quoteLocBtn.id === 'q-btn-search'
        ? (qLocIn && qLocIn.value ? qLocIn.value.trim().slice(0, 60) : 'búsqueda mapa')
        : (quoteLocBtn.textContent || '').trim().slice(0, 60);
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Mapa Cotizador · Lugar: ' + locVal,
        ctaTarget: currentPath + '#cotizador-dron',
      }, false);
      return;
    }

    var docCheckBtn = e.target && e.target.closest ? e.target.closest('[data-doc]') : null;
    if (docCheckBtn) {
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Checklist Legal CBR/SAG · Documento marcado',
        ctaTarget: currentPath + '#checklist-cbr',
      }, false);
      return;
    }

    var osornoSimBtn = e.target && e.target.closest ? e.target.closest('#osornoZoneGrid button, #osornoSvcGrid button, #regionalZoneGrid button, #regionalSvcGrid button') : null;
    if (osornoSimBtn) {
      emitTrackedEvent('tool_use', {
        ctaLabel: 'Simulador Regional · ' + (osornoSimBtn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 65),
        ctaTarget: currentPath + '#simulador-campos',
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
