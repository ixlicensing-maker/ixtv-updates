/*
 * Tiempos de intro, resumen y créditos de cada episodio (igual que en la app de Android):
 *
 * 1. TheIntroDB (gratis, sin clave): GET https://api.theintrodb.org/v4/media?tmdb_id=&season=&episode=
 * 2. Respaldo, IntroDB.app (gratis, sin clave): GET https://api.introdb.app/segments?imdb_id=&season=&episode=
 *    para lo que TheIntroDB no tenga. Necesita el ID de IMDb, que se pide a TMDB.
 *
 * El número de TMDB de la serie sale del proveedor (campo "tmdb" de get_series_info) o, si no lo
 * da, de una búsqueda en TMDB por nombre y año (esto y el respaldo necesitan una clave de TMDB:
 * la incluida al empaquetar con build.sh o la que se escriba en Ajustes).
 *
 * Todo se guarda en la tele (también los "no hay datos"), así cada episodio se consulta una vez.
 */
var Skip = (function () {
  'use strict';
  var INTRODB = 'https://api.theintrodb.org/v4';
  var INTRODB_APP = 'https://api.introdb.app';
  var TMDB = 'https://api.themoviedb.org/3';
  var CACHE_MAX = 600;

  // ---------------------------------------------------------------- clave de TMDB

  function tmdbKey() {
    var own = Store.get('tmdbKey', '');
    if (own) return String(own).trim();
    return (window.Config && Config.tmdbKey) ? String(Config.tmdbKey).trim() : '';
  }
  function builtInKey() { return !!(window.Config && Config.tmdbKey); }

  // ---------------------------------------------------------------- caché (localStorage)

  function cacheGet(key) {
    var c = Store.get('skipCache', {});
    return Object.prototype.hasOwnProperty.call(c, key) ? c[key].v : undefined;
  }
  function cacheSet(key, value) {
    var c = Store.get('skipCache', {});
    c[key] = { v: value, t: Date.now() };
    var keys = Object.keys(c);
    if (keys.length > CACHE_MAX) {
      keys.sort(function (a, b) { return c[a].t - c[b].t; });
      keys.slice(0, keys.length - CACHE_MAX).forEach(function (k) { delete c[k]; });
    }
    Store.set('skipCache', c);
  }

  // ---------------------------------------------------------------- red

  /** GET de JSON. Rechaza con { status } (0 = sin conexión). */
  function getJSON(url, headers) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = 12000;
      if (headers) Object.keys(headers).forEach(function (h) { xhr.setRequestHeader(h, headers[h]); });
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { reject({ status: xhr.status }); return; }
        try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject({ status: -1 }); }
      };
      xhr.onerror = function () { reject({ status: 0 }); };
      xhr.ontimeout = function () { reject({ status: 0 }); };
      xhr.send();
    });
  }

  function tmdbGet(path, params) {
    var key = tmdbKey(), bearer = key.indexOf('eyJ') === 0; // el "token" largo es un JWT
    var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); });
    if (!bearer) q.push('api_key=' + encodeURIComponent(key));
    var url = TMDB + path + (q.length ? '?' + q.join('&') : '');
    return getJSON(url, bearer ? { Authorization: 'Bearer ' + key, Accept: 'application/json' } : null);
  }

  // ---------------------------------------------------------------- tramos

  /** Tramo { start, end } en ms; end null = hasta el final. */
  function num(v) { var n = Number(v); return isFinite(n) && v !== null && v !== '' ? n : null; }
  function seg(o, sec) {
    if (!o || typeof o !== 'object') return null;
    var start = num(o.start_ms); if (start == null) start = num(o.startMs);
    var end = num(o.end_ms); if (end == null) end = num(o.endMs);
    if (sec) {
      if (start == null && num(o.start_sec) != null) start = num(o.start_sec) * 1000;
      if (end == null && num(o.end_sec) != null) end = num(o.end_sec) * 1000;
    }
    if (start == null) start = sec ? null : 0;
    if (start == null) return null;
    if (end != null && end <= start) return null;
    return { start: Math.max(0, start), end: end };
  }
  function first(v) { return Array.isArray(v) ? v[0] : v; }

  /** TheIntroDB: {"intro":[{start_ms,end_ms}], "recap":[…], "credits":[…]} */
  function parseIntroDb(d) {
    d = d || {};
    return { intro: seg(first(d.intro)), recap: seg(first(d.recap)), credits: seg(first(d.credits)) };
  }
  /** IntroDB.app: {"intro":{start_ms,end_ms}|null, "recap":…, "outro":…} (o start_sec/end_sec) */
  function parseIntroDbApp(d) {
    d = d || {};
    return { intro: seg(d.intro, true), recap: seg(d.recap, true), credits: seg(d.outro, true) };
  }
  var NONE = { intro: null, recap: null, credits: null };
  function empty(s) { return !s || (!s.intro && !s.recap && !s.credits); }

  // ---------------------------------------------------------------- TMDB: buscar la serie

  function norm(s) {
    s = String(s || '');
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s.toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  /** Sin "(US)", "(2019)" ni subtítulo: la parte más larga de "A: B" o "A - B". */
  function simplify(name) {
    var c = name.replace(/\s*\((US|UK|\d{4})\)\s*$/, '').replace(/&/g, 'and').trim();
    var parts = c.split(/\s*[:–]\s*|\s+-\s+/).filter(function (p) { return p.trim(); });
    if (parts.length > 1) return parts.reduce(function (a, b) { return b.length > a.length ? b : a; });
    return c;
  }
  function hits(d) {
    return ((d && d.results) || []).map(function (m) {
      return { id: m.id, name: m.name || m.original_name || '', orig: m.original_name || '',
        year: m.first_air_date ? Number(String(m.first_air_date).substring(0, 4)) : null };
    }).filter(function (h) { return h.id; });
  }
  function pick(list, name, year, strict) {
    if (!list.length) return null;
    var w = norm(name), i;
    for (i = 0; i < list.length; i++) if (norm(list[i].name) === w && (!year || list[i].year === year)) return list[i].id;
    for (i = 0; i < list.length; i++) if (norm(list[i].name) === w || norm(list[i].orig) === w) return list[i].id;
    return strict ? null : list[0].id;
  }

  /** Prueba nombre + año, nombre solo, lo mismo en español y el nombre simplificado. */
  function searchTv(name, year) {
    var tries = [];
    [name, simplify(name)].filter(function (n, i, a) { return n && a.indexOf(n) === i; }).forEach(function (n) {
      [null, 'es-ES'].forEach(function (lang) {
        if (year) tries.push({ n: n, year: year, lang: lang, strict: false });
        tries.push({ n: n, year: null, lang: lang, strict: true });
      });
    });
    function next(i) {
      if (i >= tries.length) return Promise.resolve(null);
      var t = tries[i], p = { include_adult: 'false', query: t.n };
      if (t.year) p.first_air_date_year = t.year;
      if (t.lang) p.language = t.lang;
      return tmdbGet('/search/tv', p).then(function (d) {
        var id = pick(hits(d), t.n, year, t.strict);
        return id || next(i + 1);
      });
    }
    return next(0);
  }

  /** Número de TMDB de la serie: { id } o { id: null, status }. */
  function tmdbIdOf(ep) {
    if (Number(ep.seriesTmdb) > 0) return Promise.resolve({ id: Number(ep.seriesTmdb) });
    var key = 'tmdb:' + ep.seriesId, c = cacheGet(key);
    if (c > 0) return Promise.resolve({ id: c });
    if (!tmdbKey()) return Promise.resolve({ id: null, status: 'El proveedor no da el número de TMDB y no hay clave de TMDB para buscarlo (Ajustes)' });
    var name = ep.seriesName || '', year = Number(String(ep.seriesYear || '').substring(0, 4)) || null;
    var notFound = 'Serie no encontrada en TMDB con el nombre «' + name + '»' + (year ? ' (' + year + ')' : '');
    var missKey = 'tmdbmiss:' + norm(name) + ':' + (year || '');
    if (cacheGet(missKey)) return Promise.resolve({ id: null, status: notFound });
    return searchTv(name, year).then(function (id) {
      if (!id) { cacheSet(missKey, 1); return { id: null, status: notFound }; }
      cacheSet(key, id);
      return { id: id };
    }, function (e) {
      return { id: null, status: e && (e.status === 401 || e.status === 403) ? 'La clave de TMDB no es válida' : 'No se pudo conectar con TMDB (se volverá a intentar)' };
    });
  }

  function imdbOf(tmdb) {
    var key = 'imdb:' + tmdb, c = cacheGet(key);
    if (c !== undefined) return Promise.resolve(c && c.indexOf('tt') === 0 ? c : null);
    if (!tmdbKey()) return Promise.resolve(null);
    return tmdbGet('/tv/' + tmdb + '/external_ids', {}).then(function (d) {
      var id = d && d.imdb_id && String(d.imdb_id).indexOf('tt') === 0 ? String(d.imdb_id) : null;
      cacheSet(key, id || '-');
      return id;
    }, function () { return null; });
  }

  // ---------------------------------------------------------------- consulta de un episodio

  function primary(tmdb, s, e) {
    var key = 'introdb:' + tmdb + ':' + s + ':' + e, c = cacheGet(key);
    if (c !== undefined) return Promise.resolve(c);
    return getJSON(INTRODB + '/media?tmdb_id=' + tmdb + '&season=' + s + '&episode=' + e).then(function (d) {
      var r = parseIntroDb(d); cacheSet(key, r); return r;
    }, function (err) {
      if (err && err.status === 404) { cacheSet(key, NONE); return NONE; }
      return null; // sin conexión: se reintenta la próxima vez
    });
  }

  function backup(tmdb, s, e) {
    return imdbOf(tmdb).then(function (imdb) {
      if (!imdb) return null;
      var key = 'introdbapp:' + imdb + ':' + s + ':' + e, c = cacheGet(key);
      if (c !== undefined) return c;
      return getJSON(INTRODB_APP + '/segments?imdb_id=' + imdb + '&season=' + s + '&episode=' + e).then(function (d) {
        var r = parseIntroDbApp(d); cacheSet(key, r); return r;
      }, function (err) {
        if (err && err.status === 404) { cacheSet(key, NONE); return NONE; }
        return null;
      });
    });
  }

  /** Tramos del episodio: Promise<{ segments | null, status }>. Nunca falla. */
  function lookup(ep) {
    if (!ep || ep.type !== 'episode' || !ep.seriesId) return Promise.resolve({ segments: null, status: 'Este contenido no es un episodio de una serie' });
    var s = Number(ep.season), e = Number(ep.num);
    if (!(s > 0 && e > 0)) {
      var m = /[Ss](\d{1,2})\s*[Ee](\d{1,3})/.exec(ep.name || '');
      if (m) { s = Number(m[1]); e = Number(m[2]); }
    }
    if (!(s > 0 && e > 0)) return Promise.resolve({ segments: null, status: 'No se sabe la temporada y el episodio de este capítulo' });
    var tag = 'T' + s + 'E' + e;
    return tmdbIdOf(ep).then(function (found) {
      if (!found.id) return { segments: null, status: found.status };
      var tmdb = found.id;
      return primary(tmdb, s, e).then(function (p) {
        var needBackup = !p || !p.intro || !p.credits;
        return (needBackup ? backup(tmdb, s, e) : Promise.resolve(null)).then(function (b) {
          if (!p && !b) return { segments: null, status: 'No se pudo conectar con TheIntroDB (se volverá a intentar)' };
          p = p || NONE; b = b || NONE;
          var segs = { intro: p.intro || b.intro, recap: p.recap || b.recap, credits: p.credits || b.credits };
          if (empty(segs)) return { segments: null, status: 'Serie encontrada en TMDB (n.º ' + tmdb + '), pero ni TheIntroDB ni IntroDB.app tienen datos de ' + tag };
          var sources = [];
          if (!empty(p)) sources.push('TheIntroDB');
          if (!empty(b) && (segs.intro !== p.intro || segs.recap !== p.recap || segs.credits !== p.credits)) sources.push('IntroDB.app');
          var what = [];
          if (segs.intro) what.push('intro');
          if (segs.recap) what.push('resumen');
          if (segs.credits) what.push('créditos');
          return { segments: segs, status: sources.join(' + ') + ': datos de ' + tag + ' ✓ (' + what.join(', ') + ')' };
        });
      });
    }).catch(function () { return { segments: null, status: 'No se pudieron buscar los tiempos de este episodio' }; });
  }

  /** Comprueba una clave de TMDB con una búsqueda sencilla. Promise<boolean>. */
  function checkKey(key) {
    var old = Store.get('tmdbKey', '');
    Store.set('tmdbKey', key);
    return tmdbGet('/search/tv', { query: 'Silo', first_air_date_year: 2023 }).then(function () { Store.set('tmdbKey', old); return true; },
      function () { Store.set('tmdbKey', old); return false; });
  }

  return { lookup: lookup, tmdbKey: tmdbKey, builtInKey: builtInKey, checkKey: checkKey,
    clearCache: function () { Store.set('skipCache', {}); } };
})();
