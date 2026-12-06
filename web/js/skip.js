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
  // En el navegador IntroDB.app rechaza las peticiones de otras páginas (CORS); probar_safari.sh
  // la sirve a través de /_introdbapp. En la tele (app instalada) se llama directamente.
  if (window.Platform && Platform.isBrowser && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) INTRODB_APP = '/_introdbapp';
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
        // Con el servidor de prueba sin pasarela, un 404 no significa "sin datos": no se guarda.
        if (err && err.status === 404 && INTRODB_APP.charAt(0) !== '/') { cacheSet(key, NONE); return NONE; }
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

  /** { tmdb, s, e } del episodio (número de TMDB de la serie) o null. */
  function episodeRef(ep) {
    if (!ep || ep.type !== 'episode' || !ep.seriesId) return Promise.resolve(null);
    var s = Number(ep.season), e = Number(ep.num);
    if (!(s > 0 && e > 0)) {
      var m = /[Ss](\d{1,2})\s*[Ee](\d{1,3})/.exec(ep.name || '');
      if (m) { s = Number(m[1]); e = Number(m[2]); }
    }
    if (!(s > 0 && e > 0)) return Promise.resolve(null);
    return tmdbIdOf(ep).then(function (f) { return f.id ? { tmdb: f.id, s: s, e: e } : null; }, function () { return null; });
  }

  return { lookup: lookup, episodeRef: episodeRef, tmdbKey: tmdbKey, builtInKey: builtInKey, checkKey: checkKey,
    clearCache: function () { Store.set('skipCache', {}); } };
})();

/*
 * Logo oficial del título (el del cartel del cine: "ALIEN ROMULUS", "EXPEND4BLES"…), de TMDB.
 *
 * 1. Número de TMDB: el que da el proveedor (tmdb_id) o, si no, búsqueda por nombre y año.
 * 2. GET /movie|tv/{id}/images → logos (PNG transparente). Se prefiere español, luego inglés,
 *    luego sin idioma; dentro de cada uno, el mejor valorado.
 * 3. Se guarda en el aparato (también "no tiene logo"): cada título se consulta una sola vez.
 * Sin clave de TMDB o sin logo, la app sigue mostrando el título en texto.
 */
var Logos = (function () {
  'use strict';
  var TMDB = 'https://api.themoviedb.org/3';
  var IMG = 'https://image.tmdb.org/t/p/w500';
  var CACHE_MAX = 800;
  var pending = {};

  function cacheGet(k) {
    var c = Store.get('logoCache', {});
    return Object.prototype.hasOwnProperty.call(c, k) ? c[k].v : undefined;
  }
  function cacheSet(k, v) {
    var c = Store.get('logoCache', {});
    c[k] = { v: v, t: Date.now() };
    var keys = Object.keys(c);
    if (keys.length > CACHE_MAX) {
      keys.sort(function (a, b) { return c[a].t - c[b].t; });
      keys.slice(0, keys.length - CACHE_MAX).forEach(function (x) { delete c[x]; });
    }
    Store.set('logoCache', c);
  }

  function key() { return window.Skip ? Skip.tmdbKey() : ''; }
  function get(path, params) {
    var k = key(), bearer = k.indexOf('eyJ') === 0;
    var q = Object.keys(params || {}).map(function (p) { return p + '=' + encodeURIComponent(params[p]); });
    if (!bearer) q.push('api_key=' + encodeURIComponent(k));
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', TMDB + path + '?' + q.join('&'), true);
      xhr.timeout = 10000;
      if (bearer) { xhr.setRequestHeader('Authorization', 'Bearer ' + k); xhr.setRequestHeader('Accept', 'application/json'); }
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { reject({ status: xhr.status }); return; }
        try { resolve(JSON.parse(xhr.responseText)); } catch (e) { reject({ status: -1 }); }
      };
      xhr.onerror = xhr.ontimeout = function () { reject({ status: 0 }); };
      xhr.send();
    });
  }

  function norm(s) {
    s = String(s || '');
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  }

  /** "Alien: Romulus - 2024" → { name: "Alien: Romulus", year: 2024 } */
  function split(name, year) {
    var n = Titles.clean(name), y = Number(String(year || '').substring(0, 4)) || null;
    var m = /\s*[-–(]\s*((?:19|20)\d{2})\)?\s*$/.exec(n);
    if (m) { if (!y) y = Number(m[1]); n = n.substring(0, m.index); }
    return { name: n.trim(), year: y };
  }

  /** Busca el número de TMDB por nombre (y año si lo hay). */
  function search(kind, name, year) {
    var tries = [];
    [null, 'es-ES'].forEach(function (lang) {
      if (year) tries.push({ lang: lang, year: year });
      tries.push({ lang: lang, year: null });
    });
    var w = norm(name);
    function next(i) {
      if (i >= tries.length) return Promise.resolve(0);
      var t = tries[i], p = { query: name, include_adult: 'false' };
      if (t.lang) p.language = t.lang;
      if (t.year) p[kind === 'tv' ? 'first_air_date_year' : 'year'] = t.year;
      return get('/search/' + kind, p).then(function (d) {
        var list = (d && d.results) || [];
        var exact = list.filter(function (r) {
          return norm(r.title || r.name) === w || norm(r.original_title || r.original_name) === w;
        })[0];
        // Con año, el primero vale; sin año, solo si el nombre coincide.
        var hit = exact || (t.year ? list[0] : null);
        return hit ? hit.id : next(i + 1);
      });
    }
    return next(0);
  }

  function pickLogo(logos) {
    var rank = function (l) { return l.iso_639_1 === 'es' ? 0 : l.iso_639_1 === 'en' ? 1 : !l.iso_639_1 ? 2 : 3; };
    var list = (logos || []).filter(function (l) { return l.file_path && rank(l) < 3; });
    // Los SVG no se ven en algunas teles: mejor PNG.
    list.sort(function (a, b) {
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      var sa = /\.svg$/i.test(a.file_path) ? 1 : 0, sb = /\.svg$/i.test(b.file_path) ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return (b.vote_average || 0) - (a.vote_average || 0);
    });
    return list[0] ? IMG + list[0].file_path : '';
  }

  /**
   * Logo de una película o serie. item = { type: 'movie'|'series', id, name, tmdb?, year? }.
   * Promise<url | ''> (nunca falla).
   */
  function forItem(item) {
    if (!item) return Promise.resolve('');
    var kind = item.type === 'series' || item.type === 'episode' ? 'tv' : 'movie';
    var ownKey = 'item:' + kind + ':' + (item.type === 'episode' ? item.seriesId : item.id);
    var c = cacheGet(ownKey);
    if (c !== undefined) return Promise.resolve(c);
    if (!key()) return Promise.resolve('');
    if (pending[ownKey]) return pending[ownKey];
    var tmdb = Number(item.type === 'episode' ? item.seriesTmdb : item.tmdb) || 0;
    var s = split(item.type === 'episode' ? item.seriesName : item.name, item.type === 'episode' ? item.seriesYear : item.year);
    var idP = tmdb ? Promise.resolve(tmdb) : (s.name ? search(kind, s.name, s.year) : Promise.resolve(0));
    pending[ownKey] = idP.then(function (id) {
      if (!id) return '';
      var tk = 'tmdb:' + kind + ':' + id, tc = cacheGet(tk);
      if (tc !== undefined) return tc;
      return get('/' + kind + '/' + id + '/images', { include_image_language: 'es,en,null' }).then(function (d) {
        var url = pickLogo(d && d.logos);
        cacheSet(tk, url);
        return url;
      });
    }).then(function (url) {
      cacheSet(ownKey, url); delete pending[ownKey]; return url;
    }, function (e) {
      delete pending[ownKey];
      // Sin conexión: se vuelve a intentar otro día; si TMDB no lo tiene, se recuerda.
      if (e && e.status === 404) cacheSet(ownKey, '');
      return '';
    });
    return pending[ownKey];
  }

  /**
   * Pone el logo dentro de [el] en lugar del texto, solo cuando ya se ha descargado la imagen
   * (si no, se queda el texto). [alt] = el título, para lectores de pantalla.
   */
  function apply(el, item, alt) {
    if (!el) return;
    forItem(item).then(function (url) {
      if (!url || !document.body.contains(el)) return;
      var img = new Image();
      img.className = 'title-logo';
      img.alt = alt || '';
      img.onload = function () {
        if (!document.body.contains(el)) return;
        el.textContent = '';
        el.appendChild(img);
        el.classList.add('has-logo');
      };
      img.src = url;
    });
  }

  /** Número de TMDB de una película: el del proveedor (lista o ficha) o buscándola. Promise<n | 0>. */
  function movieTmdb(item) {
    if (!item) return Promise.resolve(0);
    if (Number(item.tmdb) > 0) return Promise.resolve(Number(item.tmdb));
    var ck = 'mid:' + item.id, c = cacheGet(ck);
    if (c !== undefined) return Promise.resolve(c);
    var fromInfo = Api.vodInfo(item.id).then(function (i) { return Number(i.tmdb) || 0; }, function () { return 0; });
    return fromInfo.then(function (id) {
      if (id) return id;
      if (!key()) return 0;
      var s = split(item.name, item.year);
      return s.name ? search('movie', s.name, s.year) : 0;
    }).then(function (id) { cacheSet(ck, id || 0); if (id) item.tmdb = id; return id || 0; }, function () { return 0; });
  }

  /**
   * Reparto de una película o serie desde TMDB: [{ name, role, photo }] (hasta 15; nunca falla).
   * Se guarda en memoria mientras la app está abierta.
   */
  var castMem = {};
  function cast(item, tmdbHint) {
    if (!item || !key()) return Promise.resolve([]);
    var kind = item.type === 'series' ? 'tv' : 'movie';
    var mk = kind + ':' + item.id;
    if (castMem[mk]) return castMem[mk];
    var tmdb = Number(tmdbHint || item.tmdb) || 0;
    var idP;
    if (tmdb) idP = Promise.resolve(tmdb);
    else if (kind === 'movie') idP = movieTmdb(item);
    else { var sp = split(item.name, item.year); idP = sp.name ? search('tv', sp.name, sp.year) : Promise.resolve(0); }
    castMem[mk] = idP.then(function (id) {
      if (!id) return [];
      return get('/' + kind + '/' + id + (kind === 'tv' ? '/aggregate_credits' : '/credits'), { language: 'es-ES' }).then(function (d) {
        return ((d && d.cast) || []).slice(0, 15).map(function (c) {
          var role = c.character || (c.roles && c.roles[0] && c.roles[0].character) || '';
          return { name: c.name || '', role: role, photo: c.profile_path ? 'https://image.tmdb.org/t/p/w185' + c.profile_path : '' };
        }).filter(function (c) { return c.name; });
      });
    }).then(null, function () { delete castMem[mk]; return []; });
    return castMem[mk];
  }

  return { forItem: forItem, apply: apply, movieTmdb: movieTmdb, cast: cast, clearCache: function () { Store.set('logoCache', {}); } };
})();

/*
 * "Lo más popular": una sola fila que mezcla lo que más se ve ahora según TMDB
 *   - tendencias de la semana (todo el mundo)
 *   - populares en España, en Latinoamérica (México) y en EE. UU.
 * y se queda solo con lo que tiene el proveedor, en orden de popularidad. Lo que aparece en varias
 * listas sube. Las listas de TMDB se piden una vez al día (unas 12 consultas por tipo).
 */
var Popular = (function () {
  'use strict';
  var TMDB = 'https://api.themoviedb.org/3';
  var DAY = 24 * 3600000, PAGES = 3, MAX = 60;
  var mem = {}, index = {};

  function key() { return window.Skip ? Skip.tmdbKey() : ''; }
  function get(path, params) {
    var k = key(), bearer = k.indexOf('eyJ') === 0;
    var q = Object.keys(params).map(function (p) { return p + '=' + encodeURIComponent(params[p]); });
    if (!bearer) q.push('api_key=' + encodeURIComponent(k));
    return new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', TMDB + path + '?' + q.join('&'), true);
      xhr.timeout = 12000;
      if (bearer) { xhr.setRequestHeader('Authorization', 'Bearer ' + k); xhr.setRequestHeader('Accept', 'application/json'); }
      xhr.onload = function () { var d = null; try { d = JSON.parse(xhr.responseText); } catch (e) { /* nada */ } resolve(xhr.status === 200 ? d : null); };
      xhr.onerror = xhr.ontimeout = function () { resolve(null); };
      xhr.send();
    });
  }

  function norm(s) {
    s = String(s || '');
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  }
  /** "LT - Alien: Romulus - 2024" → { n: "alienromulus", year: 2024 } */
  function parse(name, year) {
    var c = Titles.clean(name), y = Number(String(year || '').substring(0, 4)) || 0;
    var m = /\s*[-–(]\s*((?:19|20)\d{2})\)?\s*$/.exec(c);
    if (m) { if (!y) y = Number(m[1]); c = c.substring(0, m.index); }
    return { n: norm(c), year: y };
  }

  /** Las fuentes de TMDB para películas o series. */
  function sources(tv) {
    var t = tv ? 'tv' : 'movie';
    var regional = function (region, lang) {
      return tv ? { path: '/discover/tv', params: { sort_by: 'popularity.desc', watch_region: region, with_watch_monetization_types: 'flatrate', language: lang } }
        : { path: '/movie/popular', params: { region: region, language: lang } };
    };
    return [
      { path: '/trending/' + t + '/week', params: { language: 'es-ES' } },
      regional('ES', 'es-ES'),
      regional('MX', 'es-MX'),
      regional('US', 'en-US')
    ];
  }

  /** Lista mezclada de TMDB: [{ id, titles: [..normalizados], year }], de más a menos popular. */
  function trending(tv) {
    var ck = 'popular:' + (tv ? 'tv' : 'movie');
    var c = Store.get(ck, null);
    if (c && Date.now() - c.t < DAY && c.items && c.items.length) return Promise.resolve(c.items);
    if (!key()) return Promise.resolve(c && c.items ? c.items : []);
    var calls = [];
    sources(tv).forEach(function (s, si) {
      for (var p = 1; p <= PAGES; p++) {
        (function (page) {
          var params = {}; Object.keys(s.params).forEach(function (k) { params[k] = s.params[k]; });
          params.page = page;
          calls.push(get(s.path, params).then(function (d) { return { src: si, page: page, results: (d && d.results) || [] }; }));
        })(p);
      }
    });
    return Promise.all(calls).then(function (pages) {
      var by = {};
      pages.forEach(function (pg) {
        pg.results.forEach(function (r, i) {
          var rank = (pg.page - 1) * 20 + i;               // 0 = el más popular de esa lista
          var e = by[r.id] || (by[r.id] = { id: r.id, titles: [], year: 0, score: 0 });
          if (!e.bd && r.backdrop_path) e.bd = r.backdrop_path;
          if (!e.ov && r.overview) e.ov = String(r.overview).slice(0, 400);
          e.score += 1 - rank / (PAGES * 20);              // en varias listas, suma
          [r.title, r.name, r.original_title, r.original_name].forEach(function (t) {
            var n = norm(t); if (n && e.titles.indexOf(n) < 0) e.titles.push(n);
          });
          var d = r.release_date || r.first_air_date;
          if (d && !e.year) e.year = Number(String(d).substring(0, 4)) || 0;
        });
      });
      var items = Object.keys(by).map(function (k) { return by[k]; })
        .sort(function (a, b) { return b.score - a.score; })
        .map(function (e) { return { id: e.id, titles: e.titles, year: e.year, bd: e.bd || '', ov: e.ov || '' }; });
      if (items.length) Store.set(ck, { t: Date.now(), items: items });
      return items.length ? items : (c && c.items) || [];
    });
  }

  /** Idioma preferido según el de la tele: es-ES → Castellano; otro español → Latino. */
  function langOrder() {
    var l = String(navigator.language || 'es-ES');
    if (/^es-ES/i.test(l) || /^es$/i.test(l)) return ['Castellano', 'Latino', 'Inglés', 'V.O.'];
    if (/^es/i.test(l)) return ['Latino', 'Castellano', 'Inglés', 'V.O.'];
    return ['Inglés', 'V.O.', 'Castellano', 'Latino'];
  }

  /**
   * Fila "Lo más popular": [item] del proveedor (películas: tv=false; series: tv=true).
   * Sin clave de TMDB o sin coincidencias: lista vacía (la fila no se muestra).
   */
  function row(tv) {
    var mk = tv ? 'tv' : 'movie';
    if (mem[mk] && Date.now() - mem[mk].t < DAY) return Promise.resolve(mem[mk].list);
    return trending(tv).then(function (trend) {
      return match(trend, tv, MAX, true).then(function (out) { mem[mk] = { t: Date.now(), list: out }; return out; });
    }).catch(function () { return []; });
  }

  /**
   * Títulos del proveedor que están en una lista de TMDB [{ id, titles, year, bd, ov }], en el
   * orden de la lista. Coinciden por número de TMDB o por nombre (y año ±1 si se sabe).
   */
  function match(trend, tv, max, decorate) {
    if (!trend.length) return Promise.resolve([]);
    return (tv ? Api.seriesList(null) : Api.vodStreams(null)).then(function (all) {
        // Índice del catálogo por número de TMDB y por nombre normalizado (se reutiliza un minuto:
        // varias filas lo piden seguidas y el catálogo puede ser enorme).
        var ik = tv ? 'tv' : 'movie', ix = index[ik];
        if (!ix || ix.n !== all.length || Date.now() - ix.t > 60000) {
          ix = index[ik] = { n: all.length, t: Date.now(), byTmdb: {}, byName: {} };
          all.forEach(function (it) {
            if (it.tmdb) (ix.byTmdb[it.tmdb] = ix.byTmdb[it.tmdb] || []).push(it);
            var p = parse(it.name, it.year);
            if (!p.n) return;
            it._y = p.year;
            (ix.byName[p.n] = ix.byName[p.n] || []).push(it);
          });
        }
        var byTmdb = ix.byTmdb, byName = ix.byName;
        var order = langOrder();
        var rankLang = function (it) { var i = order.indexOf(Titles.language(it.name)); return i < 0 ? order.length : i; };
        var out = [], used = {};
        for (var i = 0; i < trend.length && out.length < max; i++) {
          var t = trend[i], cands = (byTmdb[t.id] || []).slice();
          t.titles.forEach(function (n) {
            (byName[n] || []).forEach(function (it) {
              // Mismo nombre: el año tiene que cuadrar (±1) si se sabe.
              if (t.year && it._y && Math.abs(t.year - it._y) > 1) return;
              if (cands.indexOf(it) < 0) cands.push(it);
            });
          });
          cands = cands.filter(function (it) { return !used[it.id]; });
          if (!cands.length) continue;
          cands.sort(function (a, b) { return rankLang(a) - rankLang(b); });
          var pick = Api.markVersions ? Api.markVersions(cands) : cands[0];
          cands.forEach(function (it) { used[it.id] = 1; });
          if (!pick.tmdb) pick.tmdb = t.id;
          // Para el destacado: fondo panorámico y sinopsis de TMDB.
          if (decorate && t.bd) pick.tmdbBackdrop = 'https://image.tmdb.org/t/p/w1280' + t.bd;
          if (decorate && t.ov && !pick.plot) pick.tmdbPlot = t.ov;
          out.push(pick);
        }
        return out;
    });
  }

  /**
   * Fila inteligente (Cine latino, Doramas…): una búsqueda "discover" de TMDB definida en las
   * reglas, cruzada con lo que tiene el proveedor. La lista de TMDB se guarda 3 días.
   */
  function discover(def) {
    var tv = (def.kind || 'vod') === 'series';
    var ck = 'disc:' + (tv ? 'tv:' : 'movie:') + JSON.stringify([def.path, def.params || {}]);
    var c = Store.get(ck, null);
    var lists;
    if (c && Date.now() - c.t < 3 * DAY && c.items) lists = Promise.resolve(c.items);
    else if (!key()) lists = Promise.resolve(c && c.items ? c.items : []);
    else {
      var calls = [], pages = Math.min(Number(def.pages) || 3, 10);
      for (var pg = 1; pg <= pages; pg++) {
        var params = {}; Object.keys(def.params || {}).forEach(function (k) { params[k] = def.params[k]; });
        params.page = pg;
        calls.push(get(def.path, params));
      }
      lists = Promise.all(calls).then(function (res) {
        var seen = {}, items = [];
        res.forEach(function (d) {
          ((d && d.results) || []).forEach(function (r) {
            if (seen[r.id]) return;
            seen[r.id] = 1;
            var titles = [];
            [r.title, r.name, r.original_title, r.original_name].forEach(function (t) { var n = norm(t); if (n && titles.indexOf(n) < 0) titles.push(n); });
            var d2 = r.release_date || r.first_air_date;
            items.push({ id: r.id, titles: titles, year: d2 ? Number(String(d2).substring(0, 4)) || 0 : 0 });
          });
        });
        if (items.length) Store.set(ck, { t: Date.now(), items: items });
        return items.length ? items : (c && c.items) || [];
      });
    }
    return lists.then(function (trend) { return match(trend, tv, 80, false); }).then(function (out) {
      return out.length >= 6 ? out : [];
    }).catch(function () { return []; });
  }

  return { row: row, discover: discover, tmdb: get, match: match, norm: norm, hasKey: function () { return !!key(); },
    clear: function () { mem = {}; Store.set('popular:movie', null); Store.set('popular:tv', null); } };
})();


/*
 * Subtítulos de internet (Wyzie Subs, sub.wyzie.io) para cuando el proveedor no los da.
 * Búsqueda por número de TMDB (+ temporada/episodio). La clave (gratis: 1.000 peticiones al día
 * entre todos; buscar = 1, descargar = 1) va en Config.subsKey (local.properties: subs.api.key).
 * Los subtítulos los pinta la propia app (#subs), con ajuste de sincronización.
 */
var Subs = (function () {
  'use strict';
  var BASE = 'https://sub.wyzie.io';
  var PER_LANG = 6;
  var NAMES = { es: 'Español', en: 'Inglés', pt: 'Portugués', fr: 'Francés', it: 'Italiano', de: 'Alemán' };

  function key() { return (window.Config && Config.subsKey) || ''; }
  function available() { return !!key(); }
  function langName(c) { return NAMES[c] || String(c || '').toUpperCase(); }

  function request(url, binary) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = 20000;
      if (binary) xhr.responseType = 'arraybuffer';
      xhr.onload = function () { if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.response); else reject({ status: xhr.status }); };
      xhr.onerror = xhr.ontimeout = function () { reject({ status: 0 }); };
      xhr.send();
    });
  }

  /** { tmdb, s?, e? } del título, o null. */
  function ref(it) {
    if (!it) return Promise.resolve(null);
    if (it.type === 'episode') return Skip.episodeRef(it);
    return Logos.movieTmdb(it).then(function (id) { return id ? { tmdb: id } : null; });
  }

  /** Resultados en [langs], los mejores primero. Rechaza si falla la red. */
  function search(r, langs) {
    var url = BASE + '/search?id=' + r.tmdb + (r.s && r.e ? '&season=' + r.s + '&episode=' + r.e : '') +
      '&language=' + langs.join(',') + '&format=srt&sort=downloads&limit=60&key=' + encodeURIComponent(key());
    return request(url).then(function (txt) {
      var d = []; try { d = JSON.parse(txt); } catch (e) { /* nada */ }
      if (!Array.isArray(d)) d = [];
      var list = d.filter(function (x) { return x && x.url; }).map(function (x) {
        var code = String(x.language || '').toLowerCase();
        return { url: x.url, lang: code.split('-')[0], code: code, release: x.release || x.fileName || '',
          hi: x.isHearingImpaired === true || x.isHearingImpaired === 'true', downloads: Number(x.downloadCount) || 0,
          encoding: x.encoding || '', ai: x.ai === true || x.machine === true || x.source === 'ai' };
      });
      list.sort(function (a, b) {
        var la = langs.indexOf(a.lang), lb = langs.indexOf(b.lang);
        if (la < 0) la = 99; if (lb < 0) lb = 99;
        if (la !== lb) return la - lb;
        if (a.ai !== b.ai) return a.ai ? 1 : -1;
        if (a.hi !== b.hi) return a.hi ? 1 : -1;
        return b.downloads - a.downloads;
      });
      // Por idioma: como mucho PER_LANG, sin repetir versión. Las traducciones automáticas
      // (vienen una por cada país: es-AR, es-MX…) solo si no hay ninguna hecha por personas, y una sola.
      var out = [], count = {}, seen = {}, human = {};
      list.forEach(function (x) { if (!x.ai) human[x.lang] = true; });
      list.forEach(function (x) {
        if (langs.indexOf(x.lang) < 0) return;
        if (x.ai && (human[x.lang] || count[x.lang])) return;
        var k = x.lang + '|' + String(x.release).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!x.ai && x.release && seen[k]) return;
        if ((count[x.lang] || 0) >= PER_LANG) return;
        seen[k] = 1; count[x.lang] = (count[x.lang] || 0) + 1;
        out.push(x);
      });
      return out;
    });
  }

  function label(r) {
    var n = r.downloads >= 1000 ? (r.downloads / 1000).toFixed(1).replace('.', ',') + ' mil' : String(r.downloads);
    if (r.ai) return langName(r.lang) + ' · traducción automática';
    var rel = String(r.release || '');
    return langName(r.lang) + (r.hi ? ' (para sordos)' : '') + (rel ? ' · ' + (rel.length > 42 ? rel.substring(0, 40) + '…' : rel) : '') +
      (r.downloads ? ' · ' + n + ' descargas' : '');
  }

  function decode(buf, enc) {
    if (typeof buf === 'string') return buf;
    var bytes = new Uint8Array(buf);
    if (window.TextDecoder) {
      var tryDec = function (e) { try { return new TextDecoder(e).decode(bytes); } catch (x) { return null; } };
      var t = tryDec(enc || 'utf-8') || tryDec('utf-8');
      if (t && t.indexOf('�') >= 0) t = tryDec('windows-1252') || t; // español en Latin-1
      return t || '';
    }
    var out = ''; for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }

  /** SRT o WebVTT → [{ s, e, t }] ordenado. */
  function parse(raw) {
    var lines = String(raw || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
    var rx = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
    var ms = function (h, m, s, f) { return ((Number(h) || 0) * 3600 + Number(m) * 60 + Number(s)) * 1000 + Number((f + '00').substring(0, 3)); };
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var g = rx.exec(lines[i]);
      if (!g) continue;
      var st = ms(g[1], g[2], g[3], g[4]), en = ms(g[5], g[6], g[7], g[8]), txt = [];
      while (i + 1 < lines.length && lines[i + 1].trim()) { i++; txt.push(lines[i].replace(/<[^>]+>|\{\\[^}]*\}/g, '').trim()); }
      if (txt.length && en > st) out.push({ s: st, e: en, t: txt.join('\n') });
    }
    out.sort(function (a, b) { return a.s - b.s; });
    return out;
  }

  function download(r) {
    return request(r.url, true).then(function (buf) { return parse(decode(buf, r.encoding)); });
  }

  /** Línea que toca en [ms] (o null). */
  function at(cues, ms) {
    var lo = 0, hi = cues.length - 1, best = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (cues[mid].s <= ms) { best = mid; lo = mid + 1; } else hi = mid - 1; }
    for (var k = best; k >= 0 && k >= best - 2; k--) if (ms < cues[k].e) return cues[k];
    return null;
  }

  // Las teles instaladas antes de tener la clave la reciben con las actualizaciones (version.json),
  // porque js/config.js es el del paquete instalado y no se actualiza solo.
  if (window.Config && Config.remote && (!key() || !Config.tmdbKey)) {
    try {
      var vx = new XMLHttpRequest();
      vx.open('GET', Config.remote + 'version.json?t=' + Date.now(), true);
      vx.timeout = 8000;
      vx.onload = function () {
        try {
          var v = JSON.parse(vx.responseText);
          if (v && v.subsKey && !key()) Config.subsKey = v.subsKey;
          if (v && v.tmdbKey && window.Config && !Config.tmdbKey) Config.tmdbKey = v.tmdbKey;
        } catch (e) { /* nada */ }
      };
      vx.send();
    } catch (e) { /* nada */ }
  }

  return { available: available, ref: ref, search: search, download: download, label: label, at: at, langName: langName };
})();

/*
 * "Ver en otro idioma": la misma película (o el mismo episodio: serie + temporada + número) en
 * otra lista de idioma del proveedor (Castellano, Latino, Inglés…). Se cruza por número de TMDB si
 * el proveedor lo da, o por nombre (sin prefijo de idioma) y año ±1.
 */
var Versions = (function () {
  'use strict';
  var mem = {};

  function norm(s) {
    s = String(s || '');
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  }
  function parse(name, year) {
    var c = Titles.clean(name), y = Number(String(year || '').substring(0, 4)) || 0;
    var m = /\s*[-–(]\s*((?:19|20)\d{2})\)?\s*$/.exec(c);
    if (m) { if (!y) y = Number(m[1]); c = c.substring(0, m.index); }
    return { n: norm(c), year: y };
  }
  function same(a, b, ta, tb) {
    if (ta && tb) return ta === tb;
    if (!a.n || a.n !== b.n) return false;
    return !(a.year && b.year && Math.abs(a.year - b.year) > 1);
  }

  /** Otras versiones de [it]: Promise<[{ lang, list, index }]> (lista para el reproductor). */
  function find(it) {
    if (!it || (it.type !== 'movie' && it.type !== 'episode')) return Promise.resolve([]);
    var mk = it.type + ':' + it.id;
    if (mem[mk]) return mem[mk];
    var p = it.type === 'movie' ? movie(it) : episode(it);
    mem[mk] = p.catch(function () { delete mem[mk]; return []; });
    return mem[mk];
  }

  function movie(it) {
    var me = parse(it.name, it.year), cur = Titles.language(it.name) || '';
    return Api.vodStreams(null).then(function (all) {
      var out = [], seen = {};
      seen[cur] = 1;
      all.forEach(function (x) {
        if (x.id === it.id) return;
        var l = Titles.language(x.name);
        if (!l || seen[l]) return;
        if (!same(me, parse(x.name, x.year), Number(it.tmdb) || 0, Number(x.tmdb) || 0)) return;
        seen[l] = 1;
        out.push({ lang: l, list: [x], index: 0 });
      });
      return out;
    });
  }

  function episode(ep) {
    var full = ep.seriesFull || ep.seriesName || '', me = parse(full, ep.seriesYear);
    var cur = Titles.language(full) || '';
    return Api.seriesList(null).then(function (all) {
      var cands = [], seen = {};
      seen[cur] = 1;
      all.forEach(function (x) {
        if (String(x.id) === String(ep.seriesId)) return;
        var l = Titles.language(x.name);
        if (!l || seen[l]) return;
        if (!same(me, parse(x.name, x.year), Number(ep.seriesTmdb) || 0, Number(x.tmdb) || 0)) return;
        seen[l] = 1;
        cands.push({ lang: l, series: x });
      });
      return Promise.all(cands.map(function (c) {
        return Api.seriesInfo(c.series.id).then(function (info) {
          var season = info.seasons.filter(function (s) { return Number(s.num) === Number(ep.season); })[0];
          if (!season) return null;
          var idx = -1;
          season.episodes.forEach(function (e, i) { if (idx < 0 && Number(e.num) === Number(ep.num)) idx = i; });
          if (idx < 0) return null;
          season.episodes.forEach(function (e) {
            e.icon = e.image || c.series.icon;
            e.seriesName = Titles.clean(c.series.name);
            e.seriesFull = c.series.name;
            e.seriesId = c.series.id;
            e.seriesTmdb = info.tmdb || c.series.tmdb || 0;
            e.seriesYear = info.year || c.series.year || '';
          });
          return { lang: c.lang, list: season.episodes, index: idx };
        }, function () { return null; });
      })).then(function (r) { return r.filter(Boolean); });
    });
  }

  return { find: find };
})();

/**
 * Números de TMDB para los títulos que el proveedor manda sin él. Se buscan poco a poco y por
 * detrás (uno cada ~0,4 s, solo sin nada reproduciéndose) y se guardan en el aparato: así la misma
 * película escrita distinto en dos listas («El Padrino» / «The Godfather») sale una sola vez.
 * Lo que no se encuentra no se vuelve a buscar en 30 días.
 */
var TmdbIds = (function () {
  'use strict';
  var TMDB = 'https://api.themoviedb.org/3';
  var KEY = 'tmdbids:v1';
  var data = null, loading = null, dirty = 0, running = false, changedAt = 0;
  var MISS_DAYS = 30;

  function key() { return window.Skip ? Skip.tmdbKey() : ''; }
  function k(type, n, y) { return (type === 'series' ? 's' : 'm') + ':' + n + ':' + (y || 0); }

  function load() {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    loading = (Api.disk ? Api.disk.get(KEY) : Promise.resolve(null)).then(function (d) {
      data = d && d.hit ? d : { hit: {}, miss: {} };
      return data;
    }, function () { data = { hit: {}, miss: {} }; return data; });
    return loading;
  }
  function save() { if (data && Api.disk) { Api.disk.put(KEY, data); dirty = 0; } }

  /** Número aprendido para un título (0 si no se sabe). Síncrono: lo que ya está cargado. */
  function peek(type, n, y) {
    if (!data || !n) return 0;
    return data.hit[k(type, n, y)] || (y ? data.hit[k(type, n, 0)] || 0 : 0);
  }

  function get(path, params) {
    var kk = key(), bearer = kk.indexOf('eyJ') === 0;
    var q = Object.keys(params).map(function (p) { return p + '=' + encodeURIComponent(params[p]); });
    if (!bearer) q.push('api_key=' + encodeURIComponent(kk));
    return new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', TMDB + path + '?' + q.join('&'), true);
      xhr.timeout = 10000;
      if (bearer) { xhr.setRequestHeader('Authorization', 'Bearer ' + kk); xhr.setRequestHeader('Accept', 'application/json'); }
      xhr.onload = function () { var d = null; try { d = JSON.parse(xhr.responseText); } catch (e) { /* nada */ } resolve({ status: xhr.status, d: d }); };
      xhr.onerror = xhr.ontimeout = function () { resolve({ status: 0, d: null }); };
      xhr.send();
    });
  }
  function norm(s) {
    s = String(s || '');
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  }

  /** Busca un título; devuelve el número o 0. */
  function lookup(job) {
    var tv = job.type === 'series';
    var p = { query: job.q, language: 'es-ES', include_adult: 'false' };
    if (job.y) p[tv ? 'first_air_date_year' : 'year'] = job.y;
    return get(tv ? '/search/tv' : '/search/movie', p).then(function (r) {
      if (r.status === 429) return -1;                 // demasiadas: esperar
      if (r.status !== 200 || !r.d) return r.status === 0 ? -1 : 0;
      var list = r.d.results || [];
      for (var i = 0; i < list.length; i++) {
        var x = list[i], d = x.release_date || x.first_air_date || '', yy = Number(String(d).substring(0, 4)) || 0;
        var names = [x.title, x.name, x.original_title, x.original_name].map(norm);
        if (names.indexOf(job.n) < 0) continue;
        if (job.y && yy && Math.abs(job.y - yy) > 1) continue;
        return x.id;
      }
      return 0;
    });
  }

  function idle() { return !(window.Playback && Playback.active()) && !document.hidden; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /** Repasa el catálogo y busca lo que falta (se puede llamar varias veces; corre uno a la vez). */
  function run() {
    if (running || !key() || !window.Api || !Api.sources().length) return;
    running = true;
    load().then(function () {
      return Promise.all([Api.vodStreams(null).then(null, function () { return []; }), Api.seriesList(null).then(null, function () { return []; })]);
    }).then(function (r) {
      var jobs = [], seen = {}, now = Date.now();
      r[0].concat(r[1]).forEach(function (it) {
        if (Number(it.tmdb)) return;
        var p = Api.titleParse(it);
        if (!p.n || p.n.length < 2) return;
        var kk = k(it.type, p.n, p.y);
        if (seen[kk] || data.hit[kk]) return;
        var miss = data.miss[kk];
        if (miss && now - miss < MISS_DAYS * 86400000) return;
        seen[kk] = 1;
        var q = Titles.clean(it.name).replace(/\s*[-–(]?\s*(?:19|20)\d{2}\)?\s*$/, '').trim();
        if (q) jobs.push({ type: it.type, n: p.n, y: p.y, q: q, k: kk });
      });
      var i = 0, found = 0;
      function next() {
        if (i >= jobs.length) return Promise.resolve();
        if (!idle()) return wait(5000).then(next);
        var job = jobs[i];
        return lookup(job).then(function (id) {
          if (id < 0) return wait(10000).then(next);   // red o límite de TMDB: reintentar luego
          i++;
          if (id) { data.hit[job.k] = id; found++; } else data.miss[job.k] = Date.now();
          if (++dirty >= 25) { save(); if (found) { changedAt = Date.now(); found = 0; } }
          return wait(400).then(next);
        });
      }
      return next();
    }).then(function () { save(); changedAt = Date.now(); running = false; }, function () { save(); running = false; });
  }

  load();
  function stats() { return { hit: data ? Object.keys(data.hit).length : 0, miss: data ? Object.keys(data.miss).length : 0, running: running }; }
  return { peek: peek, run: run, stats: stats, changed: function () { return changedAt; } };
})();
