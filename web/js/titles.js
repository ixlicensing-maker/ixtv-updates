/*
 * Nombres limpios, como en la app de Android: sin prefijos de idioma o país ("ES - ", "LAT | ",
 * "[EN]"), sin la calidad al final ("FHD", "4K") y sin etiquetas entre corchetes.
 */
var Titles = (function () {
  'use strict';
  // Solo códigos conocidos (si no, "Dune - 2021" perdería "Dune").
  var CODES = 'ES|ESP|SPA|CAST|CASTELLANO|LAT|LATAM|LATINO|LT|MX|AR|CO|CL|PE|VE|EC|US|USA|UK|EN|ENG|VO|VOSE|MULTI|DUAL|FR|DE|IT|PT|BR|CA|TR|AM|EU|AF|4K|UHD|FHD|HD|SD';
  var PREFIX = new RegExp('^\\s*(?:[\\[(|]\\s*)?(' + CODES + ')\\s*(?:[\\])|:\\-–]|\\s-\\s)\\s*', 'i');
  var QUALITY = /\s*[\(\[]?\b(?:UHD|FHD|HD|SD|4K|8K|HEVC|H265|1080P?|720P?|60FPS|50FPS)\b[\)\]]?\s*$/i;
  var TAGS = /\s*\[[^\]]*\]\s*/g;
  var LANGS = { ES: 'Castellano', ESP: 'Castellano', SPA: 'Castellano', CAST: 'Castellano', CASTELLANO: 'Castellano',
    LAT: 'Latino', LATAM: 'Latino', LATINO: 'Latino', LT: 'Latino', MX: 'Latino', EN: 'Inglés', ENG: 'Inglés', VO: 'V.O.',
    VOSE: 'V.O. subtitulada', MULTI: 'Multi-idioma', DUAL: 'Dual' };

  // Se llama miles de veces con los mismos nombres (filas, búsqueda, versiones): se recuerda.
  var memo = Object.create(null), memoN = 0;
  function clean(name) {
    if (!name) return '';
    var key = String(name), hit = memo[key];
    if (hit !== undefined) return hit;
    if (++memoN > 60000) { memo = Object.create(null); memoN = 1; }
    return (memo[key] = cleanRaw(key));
  }
  function cleanRaw(name) {
    var s = String(name);
    for (var i = 0; i < 3; i++) s = s.replace(PREFIX, '');
    s = s.replace(TAGS, ' ');
    for (var j = 0; j < 3; j++) s = s.replace(QUALITY, '');
    s = s.replace(/\s{2,}/g, ' ').trim();
    if (s === s.toUpperCase() && /[A-Z]{4}/.test(s)) {
      s = s.toLowerCase().replace(/(^|\s|-)([a-záéíóúñü])/g, function (m, a, b) { return a + b.toUpperCase(); });
    }
    return s || String(name).trim();
  }

  /** Idioma indicado en el nombre ("ES - Dune" → Castellano), o null. */
  function language(name) {
    var m = PREFIX.exec(name || '');
    if (m && LANGS[m[1].toUpperCase()]) return LANGS[m[1].toUpperCase()];
    var t = /\[(\w+)\]/.exec(name || '');
    if (t && LANGS[t[1].toUpperCase()]) return LANGS[t[1].toUpperCase()];
    return null;
  }

  function initials(name) { return clean(name).substring(0, 2).toUpperCase(); }

  // Color estable por nombre para el fondo de los logos de canal.
  var ACCENTS = ['#2F6BFF', '#7C4DFF', '#E0457B', '#FF8A3D', '#14B8A6', '#22C55E', '#3FC6E6', '#F2B33D'];
  function accent(key) {
    var h = 0, s = String(key || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return ACCENTS[Math.abs(h) % ACCENTS.length];
  }

  function hhmm(ms) {
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }
  function duration(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h > 0 ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  return { clean: clean, language: language, initials: initials, accent: accent, hhmm: hhmm, duration: duration, esc: esc };
})();
