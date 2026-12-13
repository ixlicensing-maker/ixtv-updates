/*
 * Cliente Xtream Codes (mismas llamadas que la app de Android: player_api.php).
 * Todo se pide por categoría y bajo demanda, para no llenar la poca memoria de las teles.
 */
var Api = (function () {
  'use strict';
  var acc = null;          // primera lista Xtream { server, user, pass } (compatibilidad)
  // Listas activas. Con una cuenta IxTV puede haber varias (Xtream y M3U) y se ven todas juntas.
  // Cada lista tiene una [key]: la primera Xtream usa '' (ids sin cambios, para no perder favoritos);
  // las demás anteponen "key~" a sus ids de canales, películas, series y categorías.
  var sources = [];
  var cache = {};          // url → datos (las listas grandes se guardan aquí mientras la app está abierta)
  var cacheOrder = [];
  var CACHE_MAX = 60;

  function setAccount(a) {
    cache = {}; cacheOrder = []; groups = {}; mem = {}; memVal = {};
    catalog = a && a.catalog && a.catalog.cats && a.catalog.cats.length ? a.catalog : null;
    if (a && a.sources) {
      sources = a.sources.map(function (x, i) {
        var s = { key: x.key || '', lid: x.lid || '', name: x.name || ('Lista ' + (i + 1)), kind: x.kind === 'm3u' ? 'm3u' : 'xtream' };
        if (s.kind === 'xtream') {
          s.server = normalizeServer(x.server); s.user = x.user || ''; s.pass = x.pass || ''; s.provider = x.provider || '';
          // En la web (https) el navegador no deja usar http://: sin intermediario se prueba con https.
          if (pageHttps && !PROXY) s.server = s.server.replace(/^http:\/\//i, 'https://').replace(/:80$/, '');
        }
        else { s.m3u = x.m3u || ''; s.epg = x.epg || ''; s.country = x.country || ''; }
        return s;
      }).filter(function (s) { return s.kind === 'm3u' ? !!s.m3u : !!(s.server && s.user); });
    } else if (a) {
      sources = [{ key: '', name: 'Lista', kind: 'xtream', server: a.server, user: a.user, pass: a.pass }];
    } else sources = [];
    acc = null;
    for (var i = 0; i < sources.length; i++) if (sources[i].kind === 'xtream') { acc = sources[i]; break; }
  }
  function account() { return acc; }
  function sourceList() { return sources.slice(); }

  /** id compuesto de una lista: "key~id" (o el id tal cual en la lista principal). */
  function cid(src, raw) { return src.key ? src.key + '~' + raw : raw; }
  /** Separa un id compuesto: { src, raw }. */
  function split(id) {
    var s = String(id == null ? '' : id), i = s.indexOf('~');
    if (i > 0) {
      var key = s.slice(0, i);
      for (var j = 0; j < sources.length; j++) if (sources[j].key === key) return { src: sources[j], raw: s.slice(i + 1) };
      return { src: null, raw: s.slice(i + 1) };
    }
    for (var k = 0; k < sources.length; k++) if (!sources[k].key) return { src: sources[k], raw: id };
    return { src: acc, raw: id };
  }
  function xtreams() { return sources.filter(function (s) { return s.kind === 'xtream'; }); }
  function many(list) { return list.length > 1; }

  // Versión web publicada (https): el navegador bloquea todo lo que vaya por http://.
  var pageHttps = location.protocol === 'https:';
  // Por eso, en la web, lo que va por http:// (datos, imágenes y vídeo de la lista) pasa por un
  // intermediario con https: el de la app IxTV web de Lovable (devuelve los mismos bytes, admite
  // Range y reescribe las listas .m3u8 para que los trozos también pasen por él).
  var PROXY = pageHttps ? ((typeof Config !== 'undefined' && Config.webProxy) || 'https://ixtv.lovable.app/api/public/stream') : '';
  /** Dirección que puede abrir el navegador: las http:// van por el intermediario. */
  function webUrl(u) {
    return PROXY && /^http:\/\//i.test(u || '') ? PROXY + '?url=' + encodeURIComponent(u) : u;
  }

  /** "servidor.com:8080" → "http://servidor.com:8080" (sin barra final ni player_api.php). */
  function normalizeServer(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = (pageHttps ? 'https://' : 'http://') + s;
    // "https://servidor:80" (o :8080) no existe: esos puertos son sin cifrar.
    if (!pageHttps) s = s.replace(/^https:\/\/([^\/]+:(80|8080))(\/|$)/i, 'http://$1$3');
    s = s.replace(/\/(player_api\.php|get\.php|panel_api\.php).*$/i, '');
    return s.replace(/\/+$/, '');
  }

  function enc(v) { return encodeURIComponent(v); }

  function apiUrl(action, params, src) {
    var a = src || acc;
    var u = a.server + '/player_api.php?username=' + enc(a.user) + '&password=' + enc(a.pass);
    if (action) u += '&action=' + action;
    if (params) Object.keys(params).forEach(function (k) { u += '&' + k + '=' + enc(params[k]); });
    return u;
  }

  // ---- Si no se puede conectar con el servidor de la lista: ¿hay internet? Si lo hay, lo más
  // probable en España es que la operadora lo bloquee (por orden judicial). Solo se informa.
  var BLOCKED = 'Tu operador de internet está bloqueando este servidor. No es un fallo de tu cuenta ni de IxTV.';
  var netCheck = { at: 0, ok: null };
  function internetOk() {
    if (netCheck.ok !== null && Date.now() - netCheck.at < 60000) return Promise.resolve(netCheck.ok);
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest(), done = function (ok) { netCheck = { at: Date.now(), ok: ok }; resolve(ok); };
      x.open('GET', 'https://ixlicensing-maker.github.io/ixtv-updates/tv/version.json?t=' + Date.now(), true);
      x.timeout = 6000;
      x.onload = function () { done(x.status > 0 && x.status < 500); };
      x.onerror = x.ontimeout = function () { done(false); };
      try { x.send(); } catch (e) { done(false); }
    });
  }
  function netFail(timeout) {
    return internetOk().then(function (ok) {
      if (!ok) return new Error('No hay conexión a internet. Revisa el wifi o el cable de red.');
      // En el navegador (https) solo valen servidores con conexión segura: muchos no la tienen.
      if (pageHttps) return new Error('Este servidor no funciona en el navegador: no admite conexión segura (https) o tu operador lo bloquea. ' +
        'Usa la app IxTV de la tele, del móvil o del ordenador, que sí lo cargan.');
      return new Error(timeout
        ? 'El servidor de tu lista no responde, aunque tu internet funciona. Si la cuenta está activa, puede que tu operador de internet lo esté bloqueando.'
        : 'No se puede conectar con el servidor de tu lista, aunque tu internet funciona. Lo más probable es que tu operador de internet lo esté bloqueando: no es un fallo de tu cuenta ni de IxTV.');
    });
  }

  function getJSON(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', webUrl(url), true);
      xhr.timeout = timeoutMs || 45000;
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { reject(new Error('El servidor respondió ' + xhr.status)); return; }
        var text = xhr.responseText || '';
        if (/Acceso Denegado/i.test(text)) { reject(new Error(BLOCKED)); return; }
        try { resolve(text ? JSON.parse(text) : null); } catch (e) {
          // Una página web en vez de datos: URL equivocada o la página de bloqueo de la operadora.
          reject(new Error(/^\s*</.test(text) ? 'El servidor ha devuelto una página web en vez de datos. Revisa la URL; si es correcta, ' +
            'puede que tu operador de internet esté bloqueando este servidor.' : 'Respuesta no válida del servidor'));
        }
      };
      xhr.onerror = function () { netFail(false).then(reject); };
      xhr.ontimeout = function () { netFail(true).then(reject); };
      xhr.send();
    });
  }

  function cached(url, timeoutMs) {
    if (cache[url]) return Promise.resolve(cache[url]);
    return getJSON(url, timeoutMs).then(function (data) {
      cache[url] = data;
      cacheOrder.push(url);
      while (cacheOrder.length > CACHE_MAX) delete cache[cacheOrder.shift()];
      return data;
    });
  }

  function clearCache() { cache = {}; cacheOrder = []; groups = {}; mem = {}; memVal = {}; freshAfter = Date.now(); }

  function getText(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', webUrl(url), true);
      xhr.timeout = timeoutMs || 60000;
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) reject(new Error('La lista respondió ' + xhr.status));
        else resolve(xhr.responseText || '');
      };
      xhr.onerror = function () { reject(new Error('No se pudo descargar la lista')); };
      xhr.ontimeout = function () { reject(new Error('La lista tarda demasiado en responder')); };
      xhr.send();
    });
  }

  // ---------------------------------------------------------------- catálogo guardado en el aparato
  // Las listas completas (canales, películas, series y categorías) se guardan en IndexedDB.
  // Al abrir la app se enseña lo guardado al momento y, si tiene más de unas horas, se actualiza por
  // detrás. Así un proveedor lento solo se nota la primera vez.

  var Disk = (function () {
    var opening = null;
    function open() {
      if (opening) return opening;
      opening = new Promise(function (resolve) {
        try {
          var r = indexedDB.open('ixtv-catalogo', 1);
          r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
          r.onsuccess = function () { resolve(r.result); };
          r.onerror = r.onblocked = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
      return opening;
    }
    function tx(mode, fn) {
      return open().then(function (db) {
        if (!db) return null;
        return new Promise(function (resolve) {
          try {
            var q = fn(db.transaction('kv', mode).objectStore('kv'));
            q.onsuccess = function () { resolve(q.result || null); };
            q.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      });
    }
    return {
      get: function (k) { return tx('readonly', function (st) { return st.get(k); }); },
      put: function (k, v) { return tx('readwrite', function (st) { return st.put(v, k); }); },
      clear: function () { return tx('readwrite', function (st) { return st.clear(); }); }
    };
  })();

  var TTL = 6 * 3600 * 1000;   // a partir de aquí lo guardado se renueva por detrás
  var mem = {};                // clave → promesa con los datos
  var memVal = {};             // clave → datos ya listos
  var refreshing = {};
  var freshAfter = 0;          // "Recargar listas": lo guardado antes se renueva

  function fresh(key, fetcher) {
    return fetcher().then(function (d) {
      memVal[key] = d;
      Disk.put(key, { t: Date.now(), d: d });
      return d;
    });
  }

  function revalidate(key, fetcher) {
    if (refreshing[key]) return;
    refreshing[key] = 1;
    fresh(key, fetcher).then(function (d) {
      mem[key] = Promise.resolve(d); delete refreshing[key]; groups = {};
    }, function () { delete refreshing[key]; });
  }

  /** Datos de [key]: de memoria, de lo guardado (y se renueva si es viejo) o descargados. */
  function stored(key, fetcher) {
    if (mem[key]) return mem[key];
    var p = Disk.get(key).then(function (hit) {
      if (hit && hit.d) {
        memVal[key] = hit.d;
        if (Date.now() - hit.t > TTL || hit.t < freshAfter) revalidate(key, fetcher);
        return hit.d;
      }
      return fresh(key, fetcher);
    });
    mem[key] = p;
    p.catch(function () { if (mem[key] === p) delete mem[key]; });
    return p;
  }

  /** Lo que ya haya de [key] (memoria o guardado), sin descargar nada; null si no hay. */
  function peek(key, fetcher) {
    if (memVal[key]) return Promise.resolve(memVal[key]);
    return Disk.get(key).then(function (hit) {
      if (!hit || !hit.d) return null;
      if (!mem[key]) {
        memVal[key] = hit.d; mem[key] = Promise.resolve(hit.d);
        if (Date.now() - hit.t > TTL || hit.t < freshAfter) revalidate(key, fetcher);
      }
      return memVal[key];
    });
  }

  function srcKey(src, what) { return 'v1|' + (src.kind === 'm3u' ? src.m3u : src.server + '|' + src.user) + '|' + what; }

  // ---------------------------------------------------------------- listas M3U (TDT, canales gratis…)


  function attr(line, name) {
    var m = new RegExp(name + '="([^"]*)"', 'i').exec(line);
    return m ? m[1] : '';
  }

  /** Descarga y lee una lista M3U: { cats: [{id, name}], items: [...] } (solo canales en directo). */
  function m3u(src) {
    return stored(srcKey(src, 'm3u' + (pageHttps ? 's' : '')), function () { return parseM3u(src); });
  }

  function parseM3u(src) {
    return getText(src.m3u, 90000).then(function (text) {
      var lines = text.split(/\r?\n/), items = [], cats = [], catIds = {}, cur = null, n = 0;
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i].trim();
        if (!l) continue;
        if (l.indexOf('#EXTINF') === 0) {
          var comma = l.lastIndexOf(',');
          var name = (comma >= 0 ? l.slice(comma + 1).trim() : '') || attr(l, 'tvg-name') || 'Canal';
          cur = { name: name, logo: attr(l, 'tvg-logo'), group: attr(l, 'group-title') || 'Otros', epg: attr(l, 'tvg-id') };
        } else if (l.charAt(0) !== '#' && cur) {
          // En la web (https) no se pueden abrir canales http://: se omiten.
          if (!(pageHttps && /^http:\/\//i.test(l))) {
            var cat = catIds[cur.group];
            if (!cat) { cat = catIds[cur.group] = cid(src, 'g' + cats.length); cats.push({ id: cat, name: cur.group }); }
            n++;
            items.push({ type: 'live', id: cid(src, 'c' + n), name: cur.name, icon: cur.logo, epg: cur.epg, cat: cat,
              num: n, archive: false, url: l, src: src.key });
          }
          cur = null;
        }
      }
      return { cats: cats, items: items };
    });
  }

  var GRACE = 4000;    // lo que se espera a una lista lenta cuando las demás ya han contestado
  var lateTimer = null;

  /**
   * Une los resultados de varias listas. Una lista que falla no tumba las demás, y una lista lenta
   * no hace esperar: cuando alguna ya trae contenido, se espera como mucho GRACE a las otras. Lo que
   * llega tarde se queda en memoria y se avisa (Api.onLate) para volver a pintar.
   */
  function merge(promises) {
    return new Promise(function (resolve, reject) {
      var n = promises.length, parts = [], done = 0, errors = [], finished = false, timer = null;
      if (!n) { resolve([]); return; }
      function finish() {
        if (finished) return;
        finished = true; clearTimeout(timer);
        var out = [];
        for (var i = 0; i < n; i++) if (parts[i]) out = out.concat(parts[i]);
        if (!out.length && errors.length && done === n) reject(errors[0]); else resolve(out);
      }
      promises.forEach(function (p, i) {
        p.then(function (x) { parts[i] = x || []; }, function (e) { errors.push(e); }).then(function () {
          done++;
          if (finished) { late(); return; }
          if (done === n) { finish(); return; }
          if (!timer && parts[i] && parts[i].length) timer = setTimeout(finish, GRACE);
        });
      });
    });
  }

  function late() {
    clearTimeout(lateTimer);
    lateTimer = setTimeout(function () { if (api.onLate) api.onLate(); }, 800);
  }

  // ---------------------------------------------------------------- cuenta

  /** Comprueba usuario y contraseña. Devuelve user_info (caducidad, conexiones…). */
  function login(server, user, pass) {
    var a = { server: normalizeServer(server), user: String(user || '').trim(), pass: String(pass || '').trim() };
    if (!a.server || !a.user || !a.pass) return Promise.reject(new Error('Rellena servidor, usuario y contraseña'));
    // En la web, un servidor http:// se prueba primero con https:// (mismo puerto y, si no, el normal).
    if (pageHttps && !PROXY && /^http:\/\//i.test(a.server)) {
      var host = a.server.replace(/^http:\/\//i, '');
      var tries = ['https://' + host];
      if (/:\d+$/.test(host)) tries.push('https://' + host.replace(/:\d+$/, ''));
      var tryNext = function (i) {
        if (i >= tries.length) return Promise.reject(new Error('En la versión web el servidor tiene que funcionar con https:// y este no lo admite. Pide a tu proveedor la dirección https o usa la app de la tele o del móvil.'));
        return login(tries[i], a.user, a.pass).catch(function (e) {
          if (/incorrectos|no está activa/.test(e.message)) throw e;
          return tryNext(i + 1);
        });
      };
      return tryNext(0);
    }
    var prev = acc;
    acc = a;
    return getJSON(apiUrl(null), 45000).then(function (info) {
      var ui = info && info.user_info;
      if (!ui || String(ui.auth) !== '1') throw new Error('Usuario o contraseña incorrectos');
      if (ui.status && String(ui.status).toLowerCase() !== 'active') throw new Error('La cuenta no está activa (' + ui.status + ')');
      setAccount(a);
      return { account: a, info: info };
    }, function (e) { acc = prev; throw e; });
  }

  // ---------------------------------------------------------------- listas

  function arr(x) { return Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.keys(x).map(function (k) { return x[k]; }) : []); }

  /** Nombre de categoría comparable entre proveedores: "€V€NTOS  FÚTBOL ∞" → "eventos futbol". */
  function catKey(name) {
    var t = String(name || '').toLowerCase().replace(/€/g, 'e');
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* teles antiguas */ }
    return t.replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // ---------------------------------------------------------------- categorías propias de IxTV
  // Con varias listas, las categorías de cada proveedor se reparten en las de IxTV (Deportes,
  // Infantil · Latino…) según las palabras de su nombre. Lo que no encaja se queda con su nombre.

  // [etiqueta, palabras (coinciden si una palabra del nombre EMPIEZA así), palabras exactas]
  var VOD_THEMES = [
    ['Estrenos', ['estreno', 'novedad', 'nuevo', 'nueva', 'recien', 'cartelera', 'premiere'], ['new', 'cine', 'cines', 'theaters']],
    ['En emisión', ['emision', 'airing', 'ongoing'], []],
    ['4K', ['uhd', 'ultrahd'], ['4k']],
    ['Infantil', ['infantil', 'kid', 'nino', 'nina', 'animad', 'animacion', 'cartoon', 'pixar', 'dreamwork', 'familia', 'family', 'children'], []],
    ['Anime', ['anime', 'manga'], []],
    ['Documentales', ['docu', 'naturaleza'], []],
    ['Navidad', ['navidad', 'navide', 'christmas', 'xmas'], []],
    ['Netflix', ['netflix'], []],
    ['Disney+', ['disney'], []],
    ['HBO Max', ['hbo'], ['max']],
    ['Prime Video', ['amazon', 'prime'], []],
    ['Apple TV+', ['apple'], []],
    ['Paramount+', ['paramount'], []],
    ['Star+ y Hulu', ['hulu'], ['star']],
    ['Novelas y doramas', ['novela', 'telenovela', 'turca', 'turco', 'dorama', 'kdrama', 'corean', 'korean', 'asiatic'], []],
    ['Acción', ['accion', 'action', 'aventura', 'adventure', 'belic', 'guerra', 'war'], []],
    ['Comedia', ['comedia', 'comedy', 'humor'], []],
    ['Terror', ['terror', 'horror', 'miedo'], []],
    ['Suspense y crimen', ['suspens', 'thriller', 'crimen', 'crime', 'policia', 'misterio', 'mystery', 'intriga'], []],
    ['Ciencia ficción y fantasía', ['ficcion', 'scifi', 'fantas', 'superhero', 'superheroe', 'marvel', 'dc'], ['sci', 'fi']],
    ['Romance', ['romance', 'romantic', 'amor'], []],
    ['Drama', ['drama'], []],
    ['Clásicos', ['clasic', 'classic', 'retro', 'antigua'], []],
    ['Sagas y colecciones', ['saga', 'coleccion', 'collection', 'trilog'], []],
    ['Deportes', ['deport', 'sport', 'futbol', 'football', 'boxeo', 'wwe', 'ufc'], []],
    ['Música y conciertos', ['music', 'concierto', 'concert'], []],
    ['Religión', ['religio', 'cristian', 'biblic', 'faith'], []],
    ['Stand-up', ['standup'], ['stand']],
    ['Reality', ['reality', 'realities'], []],
    ['Adultos', ['xxx', 'adult', 'erotic'], ['18']]
  ];
  var LIVE_THEMES = [
    ['Eventos y PPV', ['evento', 'event', 'ppv', 'payperview'], []],
    ['Deportes', ['deport', 'sport', 'futbol', 'football', 'soccer', 'liga', 'champions', 'dazn', 'espn', 'nba', 'nfl', 'mlb', 'nhl', 'formula', 'tenis', 'tennis', 'golf', 'ufc', 'boxeo', 'boxing', 'wwe', 'motogp', 'beinsport', 'tudn', 'winsport'], ['f1', 'bein', 'tyc', 'gol']],
    ['Cine y series 24/7', ['cine', 'movie', 'pelicula', 'serie', 'cinema', 'hbo', 'film'], ['24', '247', 'vod']],
    ['Infantil', ['infantil', 'kid', 'nino', 'cartoon', 'disney', 'nick', 'anime'], []],
    ['Noticias', ['noticia', 'news', 'informativ'], []],
    ['Documentales', ['docu', 'discovery', 'history', 'historia', 'natgeo', 'geographic'], []],
    ['Música', ['music', 'musica', 'radio'], []],
    ['Religión', ['religio', 'cristian', 'catolic', 'evangel'], []],
    ['4K', ['uhd'], ['4k']],
    ['Adultos', ['xxx', 'adult'], ['18']]
  ];
  var LANGS = [
    ['Castellano', ['castellano', 'espana', 'spain', 'espanol', 'spanish'], ['es', 'esp', 'cast', 'spa']],
    ['Latino', ['latino', 'latam', 'latin', 'mexic'], ['lat', 'la', 'mx']],
    ['Inglés', ['ingles', 'english', 'usa', 'britan'], ['en', 'eng', 'us', 'uk']],
    ['Subtitulado', ['subtitul', 'vose', 'vos'], ['sub', 'subs']]
  ];
  var COUNTRIES = [
    ['España', ['espana', 'spain', 'espanol', 'castellano', 'movistar', 'tdt'], ['es', 'esp']],
    ['México', ['mexic'], ['mx', 'mex']],
    ['Argentina', ['argentin'], ['ar', 'arg']],
    ['Colombia', ['colombi'], ['co', 'col']],
    ['Chile', ['chile'], ['cl']],
    ['Perú', ['peru'], ['pe']],
    ['Venezuela', ['venezuel'], ['ve', 'ven']],
    ['Ecuador', ['ecuador'], ['ec']],
    ['Uruguay', ['uruguay'], ['uy']],
    ['Paraguay', ['paraguay'], ['py']],
    ['Bolivia', ['bolivia'], ['bo']],
    ['Centroamérica y Caribe', ['centroameric', 'caribe', 'dominican', 'puerto', 'costarica', 'guatemal', 'hondur', 'salvador', 'panama', 'cuba', 'nicaragu'], ['rd', 'cr', 'gt', 'hn', 'sv', 'pa', 'pr', 'cu', 'ni']],
    ['Latinoamérica', ['latino', 'latam', 'latin'], ['lat']],
    ['Estados Unidos', ['estadosunidos', 'usa', 'america'], ['us']],
    ['Reino Unido', ['britan', 'england', 'kingdom'], ['uk', 'gb']],
    ['Brasil', ['brasil', 'brazil'], ['br']],
    ['Portugal', ['portug'], ['pt']],
    ['Francia', ['franc'], ['fr']],
    ['Italia', ['itali'], ['it']],
    ['Alemania', ['aleman', 'german', 'deutsch'], ['de']],
    ['Canadá', ['canad'], ['ca']]
  ];

  // ---------------------------------------------------------------- reglas desde internet
  // Las listas de palabras de arriba son las de fábrica. Si hay un reglas.json publicado (junto a
  // las actualizaciones, en GitHub Pages), se usan las suyas: así se corrigen categorías mal
  // colocadas sin publicar una versión nueva de la app.
  var ADULT_DEF = '(^|[^a-z0-9])(xxx|porn|adult|adulto|adultos|erotic|erotica|erotico|playboy|hustler|brazzers|onlyfans)|\\+ ?18\\b|\\b18 ?\\+';
  var ADULT = new RegExp(ADULT_DEF, 'i');
  var SMART = null;            // filas inteligentes de Películas y Series (null = las de fábrica)
  function okRules(x) {
    if (!Array.isArray(x) || !x.length) return false;
    for (var i = 0; i < x.length; i++) {
      var r = x[i];
      if (!Array.isArray(r) || typeof r[0] !== 'string' || !Array.isArray(r[1]) || !Array.isArray(r[2])) return false;
    }
    return true;
  }
  function applyRules(r) {
    if (!r || typeof r !== 'object') return;
    if (okRules(r.vod_themes)) VOD_THEMES = r.vod_themes;
    if (okRules(r.live_themes)) LIVE_THEMES = r.live_themes;
    if (okRules(r.langs)) LANGS = r.langs;
    if (okRules(r.countries)) COUNTRIES = r.countries;
    if (typeof r.adult === 'string' && r.adult) { try { ADULT = new RegExp(r.adult, 'i'); } catch (e) { /* se queda la de fábrica */ } }
    if (Array.isArray(r.smart)) SMART = r.smart;
  }
  function rulesUrl() {
    var C = window.Config || {};
    if (C.rules) return C.rules;
    var base = C.remote || (window.IxBuild && IxBuild.base) || '';
    return base ? base.replace(/(tv|web)\/?$/, '') + 'reglas.json' : '';
  }
  /** Al abrir: las reglas guardadas al momento y, por detrás, las de internet por si cambiaron. */
  function loadRules() {
    applyRules(Store.get('rules', null));
    var url = rulesUrl();
    if (!url) return;
    getJSON(url + '?t=' + Math.floor(Date.now() / 600000), 15000).then(function (r) {
      if (!r || typeof r !== 'object') return;
      var before = JSON.stringify(Store.get('rules', null));
      if (JSON.stringify(r) === before) return;
      Store.set('rules', r);
      applyRules(r);
    }, function () { /* sin internet: las guardadas */ });
  }

  /** ¿Es de adultos? (nombre de categoría o de canal) */
  function isAdultName(name) {
    var t = String(name || '').toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* tele antigua */ }
    return ADULT.test(t);
  }
  // Categorías de adultos vistas (id → 1). Se guardan para ocultar también favoritos y "vistos".
  var adultCats = Store.get('adultCats', {}) || {};
  var adultDirty = false;
  function markAdult(cats) {
    cats.forEach(function (c) {
      if (!adultCats[c.id] && isAdultName(c.name)) { adultCats[c.id] = 1; adultDirty = true; }
    });
    if (adultDirty) { adultDirty = false; Store.set('adultCats', adultCats); }
  }
  // ---- Perfil infantil: el perfil con el avatar de niño solo ve lo infantil (categorías de
  // dibujos, familia, Disney…), en todas las secciones, también buscando y en Inicio.
  var KIDS = /(infantil|kids?\b|ninos|ninas|nino|nina|peques|cartoon|animac|animad|anime|disney|pixar|dreamworks|nick|junior|baby|bebe|familia|family|dibujos|clan\b|boomerang|discovery kids|panda|cartoonito|pocoyo|paw patrol|peppa)/;
  var kidCats = Store.get('kidCats', {}) || {};
  /** Perfil infantil: avatar «niño», o perfil llamado Niños / Kids / Infantil sin otro avatar. */
  function isKidsProfile(name, avatar) {
    if (avatar) return avatar === 'kid';
    var n = String(name || '').toLowerCase().trim();
    try { n = n.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* tele antigua */ }
    return /^(ninos?|ninas?|kids?|infantil|peques?)$/.test(n);
  }
  function kidsMode() { return isKidsProfile(Store.get('sync.profile', ''), Store.get('sync.avatar', null)); }
  function isKidName(name) {
    var t = String(name || '').toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* tele antigua */ }
    return KIDS.test(t) && !ADULT.test(t);
  }
  function markKids(cats) {
    var dirty = false;
    cats.forEach(function (c) { if (!kidCats[c.id] && isKidName(c.name)) { kidCats[c.id] = 1; dirty = true; } });
    if (dirty) Store.set('kidCats', kidCats);
  }
  /** ¿Hay que esconder este título o canal? (control parental y perfil infantil) */
  function hiddenItem(it) {
    if (!it) return false;
    if (kidsMode() && it.type !== 'episode' && !kidCats[it.cat]) return true;
    if (Parental.unlocked()) return false;
    return !!adultCats[it.cat] || (it.type === 'live' && isAdultName(it.name));
  }
  function safeList(list) {
    var kids = kidsMode(), open = Parental.unlocked();
    if (open && !kids) return list;
    return (list || []).filter(function (it) {
      if (!it) return true;
      if (kids && it.type !== 'episode' && !kidCats[it.cat]) return false;
      return open || !(adultCats[it.cat] || (it.type === 'live' && isAdultName(it.name)));
    });
  }

  function words(name) { return catKey(name).replace(/\b(\d+)\s*7\b/, '$17').split(' '); }

  /** Siglas escritas en MAYÚSCULAS en el nombre original ("EN", "ES", "LAT"…). */
  function caps(name) {
    var out = {};
    String(name || '').split(/[^A-Za-z0-9ÁÉÍÓÚÑ]+/).forEach(function (w) { if (w && w === w.toUpperCase() && /[A-Z]/.test(w)) out[w.toLowerCase()] = 1; });
    return out;
  }

  /** Con [upper], las siglas cortas (es, en, la…) solo cuentan en mayúsculas: "en" o "de" son palabras normales. */
  function match(ws, rules, upper) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      for (var j = 0; j < ws.length; j++) {
        var w = ws[j];
        if (!w) continue;
        if (r[2].indexOf(w) >= 0 && (!upper || w.length > 3 || upper[w])) return i;
        for (var k = 0; k < r[1].length; k++) if (w.indexOf(r[1][k]) === 0) return i;
      }
    }
    // Palabras pegadas ("sci-fi" → "sci fi", "stand up"): se prueban también juntas.
    var joined = ws.join('');
    for (var a = 0; a < rules.length; a++) for (var b = 0; b < rules[a][1].length; b++) {
      if (rules[a][1][b].length > 5 && joined.indexOf(rules[a][1][b]) >= 0) return a;
    }
    return -1;
  }

  /** Nombre limpio para lo que no encaja: sin adornos ni prefijos de proveedor. */
  function cleanName(name) {
    var t = String(name || '').replace(/[^\w\sáéíóúüñÁÉÍÓÚÜÑ+&'.,()-]/g, ' ').replace(/\s*[|]\s*/g, ' ')
      .replace(/^\s*(srs|vod|mov|ser|live|tv)\s*[-:]?\s+/i, '').replace(/\s+/g, ' ').trim();
    return t || String(name || '');
  }

  /** Categoría del proveedor → { key, label, order } de IxTV. */
  function classify(name, kind, src) {
    var ws = words(name), up = caps(name);
    // "EN EMISIÓN", "EN VIVO"…: ahí "en" es español, no inglés.
    for (var i = 0; i < ws.length - 1; i++) {
      if (ws[i] === 'en' && /^(emision|vivo|directo|casa|familia|espanol|castellano|latino|cines?|estreno)/.test(ws[i + 1])) ws[i] = '';
    }
    if (kind === 'live') {
      var th = match(ws, LIVE_THEMES), co = match(ws, COUNTRIES, up);
      var country = co >= 0 ? COUNTRIES[co][0] : (src && src.country ? countryName(src.country) : '');
      if (th >= 0) {
        var lbl = LIVE_THEMES[th][0] + (country && th !== 0 && th !== 2 ? ' · ' + country : '');
        return { key: 'l' + th + ':' + (lbl), label: lbl, order: th * 100 + (co >= 0 ? co : 50) };
      }
      if (country) return { key: 'lc:' + country, label: 'Canales de ' + country, order: 2000 + (co >= 0 ? co : 50) };
    } else {
      var t = match(ws, VOD_THEMES), l = match(ws, LANGS, up);
      if (t >= 0) {
        var label = VOD_THEMES[t][0] + (l >= 0 ? ' · ' + LANGS[l][0] : '');
        return { key: 'v' + t + ':' + label, label: label, order: t * 10 + (l >= 0 ? l : 5) };
      }
      if (l >= 0) return { key: 'vl:' + l, label: (kind === 'series' ? 'Series' : 'Películas') + ' en ' + LANGS[l][0].toLowerCase().replace('subtitulado', 'versión original subtitulada'), order: 900 + l };
    }
    var clean = cleanName(name);
    return { key: 'n:' + catKey(clean), label: clean, order: 5000 };
  }

  function countryName(code) {
    var c = String(code || '').toLowerCase();
    for (var i = 0; i < COUNTRIES.length; i++) if (COUNTRIES[i][2].indexOf(c) >= 0) return COUNTRIES[i][0];
    return '';
  }

  /** ¿Se reparten las categorías en las de IxTV? (Ajustes → Categorías). */
  function ixtvCats() {
    var m = Store.get('catMode', '');
    if (m) return m === 'ixtv';
    return xtreams().length + sources.filter(function (x) { return x.kind === 'm3u'; }).length > 1;
  }

  var groups = {}; // id de categoría unida → ids de las categorías de cada lista

  /**
   * Categorías de todas las listas juntas, sin decir de qué lista viene cada una: las que se llaman
   * igual en varias listas se unen en una sola.
   */
  function categories(kind) { // kind: live | vod | series
    var list = sources.filter(function (s) { return s.kind === 'xtream' || kind === 'live'; });
    return merge(list.map(function (src) {
      return src.kind === 'm3u' ? m3u(src).then(function (d) { return d.cats; })
        : stored(srcKey(src, kind + '_cats'), function () {
          return getJSON(apiUrl('get_' + kind + '_categories', null, src), 60000).then(function (l) {
            return arr(l).map(function (c) { return { id: cid(src, String(c.category_id)), name: c.category_name || '' }; });
          });
        }).then(function (l) { reportCats(src, kind, l); return l; });
    })).then(function (cats) {
      markAdult(cats);
      markKids(cats);
      if (!Parental.unlocked()) cats = cats.filter(function (c) { return !adultCats[c.id]; });
      // Perfil infantil: solo sus categorías, tal cual (sin agrupar con las demás).
      if (kidsMode()) return cats.filter(function (c) { return kidCats[c.id]; });
      if (catalog && Store.get('catMode', '') !== 'provider') {
        var curated = curatedCategories(kind, cats);
        if (curated) return curated;
      }
      var smart = ixtvCats();
      if (!many(list) && !smart) return cats;
      var out = [], byKey = {};
      cats.forEach(function (c) {
        var cl = smart ? classify(c.name, kind, srcOf(c.id)) : { key: catKey(c.name) || c.id, label: c.name, order: 0 };
        var g = byKey[cl.key];
        if (!g) { g = byKey[cl.key] = { id: c.id, name: cl.label, order: cl.order, pos: out.length, ids: [] }; out.push(g); }
        g.ids.push(c.id);
      });
      if (smart) out.sort(function (a, b) { return a.order - b.order || a.pos - b.pos; });
      return out.map(function (g) {
        if (g.ids.length > 1) { g.id = 'm:' + kind + ':' + catKey(g.name); groups[g.id] = g.ids; }
        return { id: g.id, name: g.name };
      });
    }).then(function (out) { return kind === 'live' ? dropEmpty(out) : out; });
  }

  /**
   * Quita las categorías de canales que no tienen ningún canal (el proveedor las anuncia vacías).
   * Solo con la lista completa de canales ya guardada (no espera a descargarla: con proveedores
   * lentos la guía tardaría en salir); si falta la de alguna lista, se dejan todas.
   */
  function dropEmpty(out) {
    if (!out || !out.length) return out;
    var missing = false;
    return Promise.all(sources.map(function (src) {
      var p = src.kind === 'm3u' ? m3u(src).then(function (d) { return d.items; }) : peek(srcKey(src, 'live'), fullFetcher(src, 'live'));
      return p.then(function (l) { if (!l) missing = true; return l || []; }, function () { missing = true; return []; });
    })).then(function (lists) {
      if (missing) return out;
      var all = [].concat.apply([], lists);
      if (!all.length) return out;
      var has = {};
      all.forEach(function (it) { if (it.cat) has[it.cat] = 1; });
      return out.filter(function (c) {
        var ids = groups[c.id] || [c.id];
        for (var i = 0; i < ids.length; i++) if (has[ids[i]]) return true;
        return false;
      });
    }, function () { return out; });
  }

  function srcOf(id) { return split(id).src; }

  /**
   * Envía a la tienda las categorías de un proveedor del catálogo (solo id y nombre), para que el
   * administrador las pueda clasificar aunque el proveedor no deje entrar a la tienda. Solo si
   * cambiaron o una vez al día.
   */
  function reportCats(src, kind, list) {
    try {
      if (!src.provider || !list || !list.length || typeof Ixtv === 'undefined') return;
      var cats = list.map(function (c) { return { id: split(c.id).raw, name: c.name }; });
      var h = 0, str = JSON.stringify(cats);
      for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
      var key = 'catrep:' + src.provider + ':' + kind, prev = Store.get(key, null);
      if (prev && prev.h === h && Date.now() - prev.t < 86400000) return;
      Ixtv.report(src.provider, kind, cats).then(function () { Store.set(key, { h: h, t: Date.now() }); }, function () { /* otra vez será */ });
    } catch (e) { /* nunca molesta */ }
  }

  // ---------------------------------------------------------------- catálogo IxTV (panel de la tienda)
  // El administrador decide en qué categoría IxTV va cada categoría de cada proveedor, o la oculta.
  // Las que aún no ha revisado salen en "Añadidos recientemente". Las listas sin proveedor conocido
  // (TDT, listas propias) siguen con la clasificación automática.
  var catalog = null;
  var RECENT = 'Añadidos recientemente';
  function curatedCategories(kind, cats) {
    var defs = catalog.cats.filter(function (c) { return c.k === kind; });
    if (!defs.length) return null;
    var byTarget = {}, recent = [], others = [], hidden = 0;
    cats.forEach(function (c) {
      var sp = split(c.id), src = sp.src;
      if (!src || !src.provider) { others.push(c); return; }
      var rules = (catalog.rules[src.provider] || {})[kind] || {};
      var t = rules[sp.raw];
      if (t === '-') { hidden++; return; }
      if (t && byTarget[t] !== undefined) { byTarget[t].push(c.id); return; }
      if (t) { byTarget[t] = [c.id]; return; }
      recent.push(c.id);
    });
    var out = [];
    defs.forEach(function (d) {
      var ids = byTarget[d.id];
      if (!ids || !ids.length) return;
      var id = 'm:' + kind + ':x' + d.id;
      groups[id] = ids;
      out.push({ id: id, name: d.n });
    });
    // Listas sin proveedor del catálogo: como siempre (clasificación automática).
    if (others.length) {
      var byKey = {}, auto = [];
      others.forEach(function (c) {
        var cl = classify(c.name, kind, srcOf(c.id)), g = byKey[cl.key];
        if (!g) { g = byKey[cl.key] = { name: cl.label, order: cl.order, ids: [] }; auto.push(g); }
        g.ids.push(c.id);
      });
      auto.sort(function (a, b) { return a.order - b.order; });
      auto.forEach(function (g) {
        // Si se llama igual que una del catálogo, se une a ella.
        for (var i = 0; i < out.length; i++) if (catKey(out[i].name) === catKey(g.name)) { groups[out[i].id] = groups[out[i].id].concat(g.ids); return; }
        var id = g.ids.length > 1 ? 'm:' + kind + ':' + catKey(g.name) : g.ids[0];
        if (g.ids.length > 1) groups[id] = g.ids;
        out.push({ id: id, name: g.name });
      });
    }
    if (recent.length) {
      var rid = 'm:' + kind + ':recent';
      groups[rid] = recent;
      out.push({ id: rid, name: RECENT });
    }
    return out;
  }

  /** Quita repetidos (la misma película o serie en dos listas): se queda la primera. */
  // ---------------------------------------------------------------- un mismo título, varias versiones
  // La misma película o serie puede venir de varias listas, en varios idiomas o calidades
  // («ES | Dune (2024)», «Dune [LAT] 4K»…). Se juntan en una sola tarjeta: por el número de TMDB
  // (del proveedor o aprendido por detrás, ver TmdbIds) y, si no hay, por el nombre limpio y el año.

  /** Orden de idiomas preferido (el del aparato). */
  function langOrder() {
    var l = String(navigator.language || 'es-ES');
    if (/^es-ES/i.test(l) || /^es$/i.test(l)) return ['Castellano', 'Latino', 'Multi-idioma', 'Dual', 'V.O. subtitulada', 'Inglés', 'V.O.'];
    if (/^es/i.test(l)) return ['Latino', 'Castellano', 'Multi-idioma', 'Dual', 'V.O. subtitulada', 'Inglés', 'V.O.'];
    return ['Inglés', 'V.O.', 'Multi-idioma', 'Dual', 'Castellano', 'Latino', 'V.O. subtitulada'];
  }
  var SHORT = { 'Castellano': 'ES', 'Latino': 'LAT', 'Inglés': 'EN', 'V.O.': 'VO', 'V.O. subtitulada': 'VOSE', 'Multi-idioma': 'MULTI', 'Dual': 'DUAL' };
  function langShort(l) { return SHORT[l] || String(l || '').substring(0, 4).toUpperCase(); }
  function isUhd(name) { return /(^|[^a-z0-9])(4k|uhd|2160p?)([^a-z0-9]|$)/i.test(name || ''); }

  /** Nombre comparable y año de un título: { n, y }. */
  function titleParse(it) {
    // Se recuerda en el propio título (mismo nombre y año): collapse lo pide muchas veces.
    var tp = it._tp;
    if (tp && tp.src === it.name && tp.yr === it.year) return tp.v;
    var v = titleParseRaw(it);
    try { Object.defineProperty(it, '_tp', { value: { src: it.name, yr: it.year, v: v }, writable: true, configurable: true, enumerable: false }); } catch (e) { /* nada */ }
    return v;
  }
  function titleParseRaw(it) {
    var c = Titles.clean(it.name || ''), y = Number(String(it.year || '').substring(0, 4)) || 0;
    var m = /\s*[-–(]?\s*((?:19|20)\d{2})\)?\s*$/.exec(c);
    if (m && m.index > 0) { if (!y) y = Number(m[1]); c = c.substring(0, m.index); }
    try { c = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return { n: c.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, ''), y: y };
  }
  function tmdbOf(it, p) {
    var t = Number(it.tmdb) || 0;
    if (!t && window.TmdbIds) t = TmdbIds.peek(it.type, p.n, p.y);
    return t;
  }

  /**
   * Junta las versiones de un mismo título. Devuelve una tarjeta por título (la del idioma preferido)
   * con ._versions (todas, ordenadas) y ._langs (etiquetas: ES, LAT, EN, 4K…). Los canales no se tocan.
   */
  function collapse(items) {
    if (!items || !items.length) return items || [];
    var flat = [], ids = {};
    items.forEach(function (it) {
      (it._versions || [it]).forEach(function (v) {
        var k = v.type + ':' + v.id;
        if (!ids[k]) { ids[k] = 1; flat.push(v); }
      });
    });
    var groups = [], byT = {}, byN = {};
    flat.forEach(function (it) {
      if (it.type !== 'movie' && it.type !== 'series') { groups.push({ list: [it], solo: true }); return; }
      var p = titleParse(it), t = tmdbOf(it, p), g = null;
      if (t) g = byT[it.type + t] || null;
      if (!g && p.n) {
        (byN[it.type + p.n] || []).some(function (c) {
          if (t && c.t && c.t !== t) return false;
          if (p.y && c.y && Math.abs(p.y - c.y) > 1) return false;
          g = c; return true;
        });
      }
      if (!g) { g = { t: t, y: p.y, list: [] }; groups.push(g); if (p.n) (byN[it.type + p.n] = byN[it.type + p.n] || []).push(g); }
      if (t) { if (!g.t) g.t = t; byT[it.type + t] = g; }
      if (p.y && !g.y) g.y = p.y;
      g.list.push(it);
    });
    var order = langOrder();
    var rank = function (it) {
      var i = order.indexOf(Titles.language(it.name));
      return (i < 0 ? order.length : i) * 2 + (isUhd(it.name) ? 1 : 0);
    };
    return groups.map(function (g) {
      if (g.solo || g.list.length < 2) {
        var one = g.list[0];
        if (one._versions) { one._versions = null; one._langs = null; }
        return one;
      }
      var list = g.list.map(function (it, i) { return { it: it, r: rank(it), i: i }; })
        .sort(function (a, b) { return a.r - b.r || a.i - b.i; }).map(function (x) { return x.it; });
      var rep = mark(list);
      if (!rep.tmdb && g.t) rep.tmdb = g.t;
      return rep;
    });
  }
  /** [list] = versiones de un título, la preferida primero: la primera lleva ._versions y ._langs. */
  function mark(list) {
    var labels = [];
    list.forEach(function (it) {
      var l = Titles.language(it.name);
      var sh = l ? langShort(l) : '';
      if (sh && labels.indexOf(sh) < 0) labels.push(sh);
    });
    if (list.some(function (it) { return isUhd(it.name); }) && labels.indexOf('4K') < 0) labels.push('4K');
    list.forEach(function (it) { it._versions = null; it._langs = null; });
    var rep = list[0];
    if (list.length > 1) { rep._versions = list; rep._langs = labels; }
    return rep;
  }
  function dedupe(items) { return collapse(items); }

  /** Todas las versiones de [item] (películas o series) en todas las listas. */
  var verIndex = {};
  function versionsOf(item) {
    if (!item || (item.type !== 'movie' && item.type !== 'series')) return Promise.resolve([item]);
    var kind = item.type === 'series' ? 'series' : 'vod';
    return (kind === 'series' ? seriesList(null) : vodStreams(null)).then(function (all) {
      var ix = verIndex[kind];
      if (!ix || ix.n !== all.length || ix.at < (window.TmdbIds ? TmdbIds.changed() : 0)) {
        ix = verIndex[kind] = { n: all.length, at: Date.now(), byId: {} };
        collapse(all.slice()).forEach(function (rep) {
          (rep._versions || [rep]).forEach(function (v) { ix.byId[v.id] = rep._versions || [rep]; });
        });
      }
      return ix.byId[item.id] || [item];
    }, function () { return [item]; });
  }

  /** Categoría unida ("m:kind:nombre"): pide cada parte y lo junta. */
  function grouped(catId, fn) {
    var kind = catId.split(':')[1];
    var ids = groups[catId];
    var p = ids ? Promise.resolve(ids) : categories(kind).then(function () { return groups[catId] || []; });
    return p.then(function (list) {
      return merge(list.map(function (id) { return fn(id); }));
    }).then(function (items) { return kind === 'live' ? items : dedupe(items); });
  }

  /** Para [catId] (o todas las listas si no hay), llama a fn(src, rawCatId). */
  function perSource(catId, fn, liveOk) {
    if (catId && String(catId).indexOf('m:') === 0) return grouped(String(catId), function (id) { return perSource(id, fn, liveOk); });
    if (catId) { var sp = split(catId); return sp.src ? fn(sp.src, sp.raw) : Promise.resolve([]); }
    return merge(sources.filter(function (s) { return s.kind === 'xtream' || liveOk; }).map(function (s) { return fn(s, null); }));
  }

  var KINDS = {
    live: { action: 'get_live_streams', map: function (src, list) {
      return arr(list).filter(function (s) { return !/^\s*#{2,}/.test(s.name || ''); }).map(function (s) {
        return { type: 'live', id: cid(src, s.stream_id), name: s.name || '', icon: s.stream_icon || '', epg: s.epg_channel_id || '',
          cat: cid(src, String(s.category_id || '')), num: s.num, archive: Number(s.tv_archive) === 1, src: src.key };
      });
    } },
    vod: { action: 'get_vod_streams', map: function (src, list) {
      return arr(list).map(function (s) {
        return { type: 'movie', id: cid(src, s.stream_id), name: s.name || '', icon: s.stream_icon || '', rating: Number(s.rating) || 0,
          ext: s.container_extension || 'mp4', cat: cid(src, String(s.category_id || '')), added: Number(s.added) || 0, year: s.year || '',
          tmdb: Number(s.tmdb || s.tmdb_id) || 0, src: src.key };
      });
    } },
    series: { action: 'get_series', map: function (src, list) {
      return arr(list).map(function (s) {
        return { type: 'series', id: cid(src, s.series_id), name: s.name || '', icon: s.cover || '', rating: Number(s.rating) || 0,
          plot: s.plot || '', genre: s.genre || '', year: s.releaseDate || s.release_date || s.year || '', added: Number(s.last_modified) || 0,
          backdrop: firstOf(s.backdrop_path), cat: cid(src, String(s.category_id || '')), tmdb: Number(s.tmdb || s.tmdb_id) || 0, src: src.key };
      });
    } }
  };

  /** Lista completa de una lista Xtream (todo de una vez; se guarda en el aparato). */
  function fullFetcher(src, kind) {
    return function () { return getJSON(apiUrl(KINDS[kind].action, null, src), 180000).then(function (l) { return KINDS[kind].map(src, l); }); };
  }
  function full(src, kind) { return stored(srcKey(src, kind), fullFetcher(src, kind)); }

  /**
   * Contenido de una lista para [cat] (o todo). Si la lista completa ya está guardada se filtra
   * aquí (al momento); si no, se pide solo esa categoría y la lista completa se baja por detrás.
   */
  function streams(src, kind, cat) {
    if (src.kind === 'm3u') {
      if (kind !== 'live') return Promise.resolve([]);
      return m3u(src).then(function (d) { return cat == null ? d.items : d.items.filter(function (it) { return it.cat === cid(src, cat); }); });
    }
    if (cat == null) return full(src, kind);
    var catId = cid(src, cat);
    return peek(srcKey(src, kind), fullFetcher(src, kind)).then(function (d) {
      if (d) return d.filter(function (it) { return it.cat === catId; });
      full(src, kind).catch(function () { /* se reintenta otro día */ });
      var params = {}; params.category_id = cat;
      return cached(apiUrl(KINDS[kind].action, params, src), 90000).then(function (l) { return KINDS[kind].map(src, l); });
    });
  }

  /** Todo (o una categoría) sin lo de adultos si el control parental está puesto. */
  function guarded(kind, catId, liveOk) {
    // Para "todo" hacen falta las categorías ya vistas (para saber cuáles son de adultos).
    var ready = catId || (Parental.unlocked() && !kidsMode()) ? Promise.resolve() : categories(kind).then(null, function () { /* sigue */ });
    return ready.then(function () {
      return perSource(catId, function (src, cat) { return streams(src, kind, cat); }, liveOk);
    }).then(safeList).then(function (list) { return catId && kind !== 'live' ? collapse(list) : list; });
  }
  function liveStreams(catId) { return guarded('live', catId, true); }
  function vodStreams(catId) { return guarded('vod', catId); }
  function seriesList(catId) { return guarded('series', catId); }

  /**
   * Un título guardado (favoritos, "Continuar viendo") puede apuntar a una lista que ya no existe o
   * que cambió de posición en la cuenta (las listas se renumeran al añadir o quitar una): entonces
   * daba "Serie no disponible" o abría otra cosa. Aquí se comprueba que sigue existiendo y, si no,
   * se busca el mismo título por nombre en las listas actuales. Devuelve el título (corregido o no).
   */
  function nameKey(n) {
    var t = String(n || '').toLowerCase();
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* tele antigua */ }
    return t.replace(/[^a-z0-9]+/g, '');
  }
  function resolveItem(item) {
    var kind = item && (item.type === 'series' ? 'series' : item.type === 'movie' ? 'vod' : item.type === 'live' ? 'live' : null);
    if (!kind || !item.id) return Promise.resolve(item);
    var sp = split(item.id);
    return (kind === 'series' ? seriesList(null) : kind === 'vod' ? vodStreams(null) : liveStreams(null)).then(function (all) {
      var i;
      if (sp.src) for (i = 0; i < all.length; i++) if (String(all[i].id) === String(item.id)) return item;
      var k = nameKey(item.name);
      if (!k) return item;
      for (i = 0; i < all.length; i++) {
        if (nameKey(all[i].name) === k) {
          var out = {};
          for (var a in item) out[a] = item[a];
          for (var b in all[i]) out[b] = all[i][b];
          return out;
        }
      }
      return item;
    }, function () { return item; });
  }

  /** Año de un título: el del proveedor o el del nombre ("Dune (2021)", "Dune - 2021"). */
  function yearOf(it) {
    var y = Number(String(it.year || '').substring(0, 4)) || 0;
    if (y) return y;
    var m = /(?:\(|\s-\s|\s)((?:19|20)\d{2})\)?\s*$/.exec(String(it.name || ''));
    return m ? Number(m[1]) : 0;
  }

  /** Recuerda el resultado mientras la lista sea la misma (Inicio, Películas y Series lo piden varias veces). */
  var derived = {};
  function fromList(name, kind, fn) {
    return (kind === 'series' ? seriesList(null) : vodStreams(null)).then(function (all) {
      var k = name + ':' + kind, c = derived[k];
      if (c && c.all === all && c.n === all.length && c.kids === kidsMode()) return c.v.slice();
      var v = fn(all);
      derived[k] = { all: all, n: all.length, kids: kidsMode(), v: v };
      return v.slice();
    });
  }

  /** Lo último que han subido los proveedores (las tres últimas semanas, como mucho 60). */
  function recentlyAdded(kind) {
    return fromList('recent', kind, function (all) {
      var dated = all.filter(function (it) { return it.added > 0; });
      if (dated.length < 10) return [];
      dated.sort(function (a, b) { return b.added - a.added; });
      var cutoff = dated[0].added - 21 * 86400;
      return dedupe(dated.filter(function (it) { return it.added >= cutoff; })).slice(0, 60);
    });
  }

  /** Estrenos: títulos de este año y del anterior, lo último subido primero. */
  function newReleases(kind) {
    var now = new Date().getFullYear();
    return fromList('releases', kind, function (all) {
      var list = all.filter(function (it) { var y = yearOf(it); return y >= now - 1 && y <= now + 1; });
      list.sort(function (a, b) { return (b.added || 0) - (a.added || 0) || yearOf(b) - yearOf(a); });
      list = dedupe(list).slice(0, 60);
      return list.length >= 8 ? list : [];
    });
  }

  /** Filas inteligentes de las reglas (o las de fábrica) para películas (vod) o series. */
  var SMART_DEF = [
    { title: 'Cine latino', kind: 'vod', path: '/discover/movie', pages: 5,
      params: { with_origin_country: 'MX|CO|AR|CL|PE|VE|UY|EC|BO|PY|DO|CU|GT|CR|PA|SV|HN|NI|PR', sort_by: 'popularity.desc', language: 'es-MX' } },
    { title: 'Cine español', kind: 'vod', path: '/discover/movie', pages: 5,
      params: { with_origin_country: 'ES', sort_by: 'popularity.desc', language: 'es-ES' } },
    { title: 'Anime', kind: 'vod', path: '/discover/movie', pages: 3,
      params: { with_original_language: 'ja', with_genres: '16', sort_by: 'popularity.desc', language: 'es-ES' } },
    { title: 'Series latinas', kind: 'series', path: '/discover/tv', pages: 5,
      params: { with_origin_country: 'MX|CO|AR|CL|PE|VE|UY|EC|BO|PY|DO|CU|GT|CR|PA|SV|HN|NI|PR', sort_by: 'popularity.desc', language: 'es-MX' } },
    { title: 'Series españolas', kind: 'series', path: '/discover/tv', pages: 5,
      params: { with_origin_country: 'ES', sort_by: 'popularity.desc', language: 'es-ES' } },
    { title: 'Doramas', kind: 'series', path: '/discover/tv', pages: 5,
      params: { with_original_language: 'ko', sort_by: 'popularity.desc', language: 'es-ES' } },
    { title: 'Anime', kind: 'series', path: '/discover/tv', pages: 5,
      params: { with_original_language: 'ja', with_genres: '16', sort_by: 'popularity.desc', language: 'es-ES' } }
  ];
  function smartRows(kind) {
    return (SMART || SMART_DEF).filter(function (d) { return d && d.title && d.path && (d.kind || 'vod') === kind; });
  }

  /** Al arrancar: baja (o renueva) por detrás las listas completas, una detrás de otra. */
  function warm() {
    var jobs = [];
    sources.forEach(function (src) {
      if (src.kind === 'm3u') jobs.push(function () { return m3u(src); });
      else ['live', 'vod', 'series'].forEach(function (k) {
        jobs.push(function () { return categories(k); });
        jobs.push(function () { return full(src, k); });
      });
    });
    var i = 0;
    (function next() {
      if (i >= jobs.length) return;
      var job = jobs[i++];
      job().then(next, next);
    })();
  }

  function firstOf(x) { return Array.isArray(x) ? (x[0] || '') : (x || ''); }

  function vodInfo(id) {
    var sp = split(id);
    if (!sp.src || sp.src.kind !== 'xtream') return Promise.resolve({});
    return cached(apiUrl('get_vod_info', { vod_id: sp.raw }, sp.src), 30000).then(function (d) {
      var i = (d && d.info) || {};
      return { plot: i.plot || i.description || '', genre: i.genre || '', year: i.releasedate || i.release_date || '',
        rating: Number(i.rating) || 0, duration: i.duration || '', backdrop: firstOf(i.backdrop_path),
        cover: i.movie_image || i.cover_big || '', director: i.director || '', cast: i.cast || i.actors || '',
        audioCodec: (i.audio && i.audio.codec_name) || '', tmdb: Number(i.tmdb_id || i.tmdb) || 0 };
    });
  }

  function seriesInfo(id) {
    var sp = split(id);
    if (!sp.src || sp.src.kind !== 'xtream') return Promise.reject(new Error('Serie no disponible'));
    return cached(apiUrl('get_series_info', { series_id: sp.raw }, sp.src), 45000).then(function (d) {
      d = d || {};
      var eps = d.episodes || {}, seasons = Object.keys(eps).sort(function (a, b) { return Number(a) - Number(b); });
      var info = d.info || {};
      return {
        plot: info.plot || '', genre: info.genre || '', year: info.releaseDate || info.release_date || '', rating: Number(info.rating) || 0,
        tmdb: Number(info.tmdb || info.tmdb_id) || 0, director: info.director || '', cast: info.cast || info.actors || '',
        backdrop: firstOf(info.backdrop_path), cover: info.cover || '',
        seasons: seasons.map(function (n) {
          return { num: n, episodes: arr(eps[n]).map(function (e) {
            var ei = e.info || {};
            return { type: 'episode', id: cid(sp.src, e.id), name: e.title || ('Episodio ' + e.episode_num), num: Number(e.episode_num) || 0,
              season: Number(n), ext: e.container_extension || 'mp4', plot: ei.plot || '', image: ei.movie_image || '',
              durationSecs: Number(ei.duration_secs) || 0, audioCodec: (ei.audio && ei.audio.codec_name) || '' };
          }) };
        })
      };
    });
  }

  /** Programa actual y siguiente de un canal (los títulos vienen en base64). */
  function shortEpg(streamId) {
    var sp = split(streamId);
    if (!sp.src || sp.src.kind !== 'xtream') return Promise.resolve([]);
    return getJSON(apiUrl('get_short_epg', { stream_id: sp.raw, limit: 2 }, sp.src), 15000).then(function (d) {
      return arr(d && d.epg_listings).map(function (p) {
        return { title: b64(p.title), desc: b64(p.description),
          start: Number(p.start_timestamp) * 1000, stop: Number(p.stop_timestamp) * 1000 };
      });
    }, function () { return []; });
  }

  /**
   * Programación de un canal para la guía (lo emitido hoy y lo que viene): get_simple_data_table;
   * si el proveedor no la da, get_short_epg con los próximos 20 programas.
   */
  function epg(streamId) {
    var sp = split(streamId);
    if (!sp.src || sp.src.kind !== 'xtream') return Promise.resolve([]);
    function parse(d) {
      var seen = {};
      return arr(d && d.epg_listings).map(function (p) {
        return { title: b64(p.title), desc: b64(p.description),
          start: Number(p.start_timestamp) * 1000, stop: Number(p.stop_timestamp || p.end_timestamp) * 1000 };
      }).filter(function (p) {
        if (!(p.stop > p.start) || seen[p.start]) return false;
        seen[p.start] = 1;
        return true;
      }).sort(function (a, b) { return a.start - b.start; });
    }
    // Sin la caché general: la guía guarda la suya (son muchos canales).
    return getJSON(apiUrl('get_simple_data_table', { stream_id: sp.raw }, sp.src), 15000).then(function (d) {
      var list = parse(d);
      if (list.length) return list;
      return getJSON(apiUrl('get_short_epg', { stream_id: sp.raw, limit: 20 }, sp.src), 15000).then(parse);
    }).catch(function () { return []; });
  }

  function b64(s) {
    if (!s) return '';
    try { return decodeURIComponent(escape(atob(s))); } catch (e) { return String(s); }
  }

  // ---------------------------------------------------------------- direcciones de vídeo

  function streamUrl(item, hls) { return webUrl(rawStreamUrl(item, hls)); }
  function rawStreamUrl(item, hls) {
    if (item.url) return item.url; // canal de una lista M3U
    var sp = split(item.id), a = sp.src && sp.src.kind === 'xtream' ? sp.src : acc;
    if (!a) return '';
    var base = a.server, u = enc(a.user), p = enc(a.pass), id = sp.raw;
    if (item.type === 'live') return base + '/live/' + u + '/' + p + '/' + id + (hls ? '.m3u8' : '.ts');
    if (item.type === 'movie') return base + '/movie/' + u + '/' + p + '/' + id + '.' + (item.ext || 'mp4');
    return base + '/series/' + u + '/' + p + '/' + id + '.' + (item.ext || 'mp4');
  }

  var api = {
    setAccount: setAccount, account: account, warm: warm, onLate: null, sources: sourceList, classify: classify, normalizeServer: normalizeServer, login: login, clearCache: clearCache,
    splitId: split, sourceList: function () { return sources; }, webUrl: webUrl,
    categories: categories, liveStreams: liveStreams, vodStreams: vodStreams, seriesList: seriesList,
    vodInfo: vodInfo, seriesInfo: seriesInfo, shortEpg: shortEpg, epg: epg, streamUrl: streamUrl,
    collapse: collapse, markVersions: mark, versionsOf: versionsOf, titleParse: titleParse, langShort: langShort, disk: Disk,
    recentlyAdded: recentlyAdded, newReleases: newReleases, smartRows: smartRows, hiddenItem: hiddenItem, safeList: safeList,
    isAdultName: isAdultName, loadRules: loadRules, resolveItem: resolveItem, kidsMode: kidsMode, isKidsProfile: isKidsProfile
  };
  try { loadRules(); } catch (e) { /* nunca impide arrancar */ }
  return api;
})();

/*
 * Control parental: lo de adultos (categorías y canales) no se ve en ningún sitio hasta que se
 * desbloquea con el PIN de 4 cifras. Se vuelve a bloquear al cerrar la app (o a las 4 horas).
 * El PIN se guarda en el aparato (resumido, no tal cual). ¿Olvidado? Cerrar sesión lo borra.
 */
var Parental = (function () {
  'use strict';
  var until = 0, SESSION = 4 * 3600000;
  function hash(pin) {
    var s = 'ixtv:' + String(pin), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) | 0;
    return 'p' + (h >>> 0).toString(36);
  }
  function hasPin() { return !!Store.get('parentalPin', ''); }
  function setPin(pin) { Store.set('parentalPin', hash(pin)); }
  function check(pin) { return hasPin() && Store.get('parentalPin', '') === hash(pin); }
  function unlocked() { return Date.now() < until; }
  function unlock() { until = Date.now() + SESSION; }
  function lock() { until = 0; }
  function forget() { until = 0; Store.set('parentalPin', ''); }
  return { hasPin: hasPin, setPin: setPin, check: check, unlocked: unlocked, unlock: unlock, lock: lock, forget: forget };
})();

/*
 * Cuentas IxTV (ixlicensing.tech): un solo código de cliente trae todas sus listas
 * (Xtream, M3U y las listas públicas como la TDT). También "Entrar con QR".
 */
var Ixtv = (function () {
  'use strict';
  var URL = 'https://sknumpbqndzwinajuzda.supabase.co/functions/v1/ixtv-app';

  function post(body) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', URL, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 30000;
      xhr.onload = function () {
        var d = null;
        try { d = JSON.parse(xhr.responseText || 'null'); } catch (e) { /* nada */ }
        if (xhr.status >= 200 && xhr.status < 300 && d && d.ok) { resolve(d); return; }
        var err = new Error((d && d.message) || 'No se pudo conectar con IxTV (' + xhr.status + ')');
        err.status = xhr.status; err.code = d && d.error;
        reject(err);
      };
      xhr.onerror = function () { var e = new Error('Sin conexión con IxTV. Revisa internet.'); e.status = 0; reject(e); };
      xhr.ontimeout = function () { var e = new Error('IxTV tarda demasiado en responder'); e.status = 0; reject(e); };
      xhr.send(JSON.stringify(body));
    });
  }

  function device() {
    var d = window.IxDesktop; // app de Windows / Mac
    if (d) return { name: 'IxTV en ' + (d.platform === 'mac' ? 'Mac' : d.platform === 'windows' ? 'Windows' : 'ordenador'), platform: 'desktop-' + d.platform };
    var ua = navigator.userAgent || '';
    var where = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(ua) ? 'móvil' : 'navegador';
    return { name: 'IxTV en ' + (Platform.isBrowser ? where : 'tele ' + Platform.name), platform: Platform.isTizen ? 'tizen' : Platform.isWebOS ? 'webos' : 'web' };
  }
  function short(id) { return String(id || '').replace(/[^a-z0-9]/gi, '').slice(0, 6); }

  /** Respuesta del servidor → cuenta guardada en la tele. */
  function toAccount(r, token) {
    var sources = [], first = true;
    (r.lists || []).forEach(function (l) {
      if (l.kind === 'm3u') { if (l.m3u_url) sources.push({ key: 'm' + short(l.id), name: l.name, kind: 'm3u', m3u: l.m3u_url, epg: l.epg_url || '' }); return; }
      if (!l.server || !l.username) return;
      sources.push({ key: first ? '' : 'x' + short(l.id), lid: l.id || '', name: l.name, kind: 'xtream', server: l.server, user: l.username, pass: l.password || '',
        provider: l.provider_id || '' });
      first = false;
    });
    (r.public_lists || []).forEach(function (l) {
      if (l.m3u_url) sources.push({ key: 'p' + short(l.id), name: l.name, kind: 'm3u', m3u: l.m3u_url, epg: l.epg_url || '', country: l.country || '' });
    });
    var a = r.account || {};
    return { ixtv: true, token: r.token || token, name: a.name || '', hint: a.code_hint || '', expires: a.expires_at || null,
      status: a.status || '', renew: r.renew_url || RENEW, sources: sources, catalog: r.catalog || null,
      devices: typeof a.devices === 'number' ? a.devices : null, maxDevices: a.max_devices || null };
  }

  function save(acc) {
    Store.setAccount(acc); Store.set('userInfo', {}); Api.setAccount(acc);
    if (window.Sync) Sync.now();   // recién entrado: favoritos y «Continuar viendo» de la cuenta
    return acc;
  }

  function loginCode(code) {
    code = String(code || '').trim();
    if (!code) return Promise.reject(new Error('Escribe tu código de cliente (IX-XXXX-XXXX)'));
    return post({ action: 'login_code', code: code, device: device() }).then(function (r) { return save(toAccount(r)); });
  }

  /** Empieza "Entrar con QR": { device_code, user_code, verify_url, expires_in, interval }. */
  function deviceStart() { return post({ action: 'device_start', device: device() }); }

  /** Pregunta si ya se aprobó en el móvil: devuelve la cuenta, o null si aún no. */
  function devicePoll(deviceCode) {
    return post({ action: 'device_poll', device_code: deviceCode }).then(function (r) {
      return r.status === 'ok' && r.token ? save(toAccount(r)) : null;
    });
  }

  /** Categorías de un proveedor del catálogo (ver Api.reportCats). */
  function report(provider, kind, cats) {
    var a = Store.account();
    if (!a || !a.ixtv || !a.token) return Promise.reject(new Error('sin cuenta'));
    return post({ action: 'report_categories', token: a.token, provider_id: provider, kind: kind, cats: cats });
  }

  function logout() {
    var a = Store.account();
    if (a && a.ixtv && a.token) post({ action: 'logout', token: a.token }).catch(function () { /* da igual */ });
  }

  /** Página de la tienda donde se renueva (el producto IxTV). */
  var RENEW = 'https://www.ixlicensing.tech/product/272';
  function renewUrl() {
    var a = Store.account();
    return a && a.renew && /\/product\//.test(a.renew) ? a.renew : RENEW;
  }
  /**
   * «Renovar»: en el móvil, el navegador y el ordenador abre la tienda; en las teles sale un QR para
   * pagar desde el móvil. Con la misma cuenta de la tienda, el código de cliente no cambia y la app
   * coge el nuevo periodo sola.
   */
  function renew(title, note, more) {
    var url = renewUrl(), short = url.replace(/^https?:\/\/(www\.)?/, '');
    var phoneOrPc = window.Platform ? Platform.isBrowser !== false : true;
    var opts = phoneOrPc ? [{ label: 'Renovar ahora', action: function () { try { window.open(url, '_blank', 'noopener'); } catch (e) { location.href = url; } } }] : [];
    var extra = null;
    if (window.QRGen) {
      extra = document.createElement('div');
      extra.className = 'renew-qr';
      extra.appendChild(QRGen.canvas(url, 240));
      var t = document.createElement('p');
      t.innerHTML = 'Escanéalo con el móvil o entra en <b></b>';
      t.querySelector('b').textContent = short;
      extra.appendChild(t);
    }
    UI.choose(title || 'Renovar tu suscripción', opts.concat(more || []),
      (note ? note + ' ' : '') + 'Renueva en ' + short + ' con la misma cuenta de la tienda: tu código de cliente sigue siendo el mismo y la app se actualiza sola.', extra);
  }

  function expiryText(a) {
    if (!a || !a.expires) return 'sin fecha de caducidad';
    return new Date(a.expires).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  /**
   * Aviso de que la suscripción vence pronto (7 días o menos): una ventana, como mucho una vez al
   * día, con la fecha y dónde renovar. El mismo aviso va al administrador por Telegram.
   */
  var recheck = null;
  function expiryNotice(n) {
    if (!n || !n.expires) return;
    var ms = Date.parse(n.expires) - Date.now();
    if (!(ms > 0) || ms > 7 * 86400000) return;
    var today = new Date().toDateString();
    if (Store.get('expiryNoticeDay', '') === today) return;
    Store.set('expiryNoticeDay', today);
    var days = Math.ceil(ms / 86400000);
    var when = days <= 1 ? 'mañana' : 'en ' + days + ' días';
    var web = String(n.renew || 'https://ixlicensing.tech').replace(/^https?:\/\//, '').replace(/\/$/, '');
    void web;
    renew('Tu suscripción vence ' + when, 'Vence el ' + expiryText(n) + '.');
  }

  /** Al arrancar: refresca listas y caducidad. Si la cuenta ya no vale, vuelve al inicio de sesión. */
  function check() {
    var a = Store.account();
    if (!a || !a.ixtv || !a.token) return;
    post({ action: 'session', token: a.token }).then(function (r) {
      var n = toAccount(r, a.token);
      Store.setAccount(n);
      // (lid: dato nuevo para la sincronización; que falte en la cuenta guardada no es un cambio de listas)
      var same = function (l) { return JSON.stringify((l || []).map(function (x) { var c = {}; for (var k in x) if (k !== 'lid') c[k] = x[k]; return c; })); };
      if (same(n.sources) !== same(a.sources)) {
        Api.setAccount(n);
        if (!Playback.active()) App.home();
        UI.toast('Tus listas se han actualizado');
      } else if ((n.catalog && n.catalog.v) !== (a.catalog && a.catalog.v)) {
        Api.setAccount(n); // catálogo IxTV nuevo: se aplica al cambiar de pantalla
      }
      expiryNotice(n);
      if (window.Sync) Sync.now();
      // Teles que nunca se apagan: se vuelve a comprobar cada 6 horas.
      clearTimeout(recheck); recheck = setTimeout(check, 6 * 3600000);
    }, function (e) {
      if (e.status === 402) {
        renew('Tu suscripción ha caducado', '', [{ label: 'Ya he renovado: comprobar', action: check }]);
      } else if (e.status === 401 || e.status === 403 || e.status === 404) {
        Store.logout(); Api.clearCache();
        if (Playback.active()) Playback.stop();
        App.loginScreen(e.status === 401 ? 'Este aparato se ha desvinculado de tu cuenta IxTV. Vuelve a entrar.' : e.message);
      }
      // Sin conexión: se sigue con las listas guardadas.
    });
  }

  return { loginCode: loginCode, deviceStart: deviceStart, devicePoll: devicePoll, logout: logout, check: check, expiryText: expiryText, report: report, post: post,
    renew: renew, renewUrl: renewUrl };
})();
/*
 * Registro de errores: cuelgues de la app y fallos al reproducir se mandan a la tienda (panel
 * "Errores de las apps") para saber qué falla antes de que un cliente avise. Nunca van usuarios,
 * contraseñas ni direcciones completas: se quitan aquí y otra vez en el servidor. Como mucho 30
 * por hora; lo que no se pudo mandar se guarda y se manda al abrir la próxima vez.
 */
var Report = (function () {
  'use strict';
  var queue = [], seen = {}, timer = null, hourStart = Date.now(), hourCount = 0, MAX_HOUR = 30;

  function platform() {
    if (window.IxDesktop) return 'desktop';
    if (window.Platform && Platform.isTizen) return 'samsung';
    if (window.Platform && Platform.isWebOS) return 'lg';
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || /\/movil\//.test(location.pathname)) return 'iphone';
    return 'web';
  }
  function model() {
    var ua = navigator.userAgent || '', m, os, br;
    if (window.IxDesktop) return 'Ordenador ' + (IxDesktop.platform || '');
    if ((m = /Tizen ?([\d.]+)/i.exec(ua))) return 'Samsung Tizen ' + m[1];
    if (/Web0S|webOS/i.test(ua)) { m = /Chrome\/(\d+)/.exec(ua); return 'LG webOS' + (m ? ' (Chrome ' + m[1] + ')' : ''); }
    if ((m = /(?:iPhone|CPU) OS ([\d_]+)/.exec(ua))) os = 'iOS ' + m[1].replace(/_/g, '.');
    else os = /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : '';
    if ((m = /Edg\/(\d+)/.exec(ua))) br = 'Edge ' + m[1];
    else if ((m = /Firefox\/(\d+)/.exec(ua))) br = 'Firefox ' + m[1];
    else if ((m = /Chrome\/(\d+)/.exec(ua))) br = 'Chrome ' + m[1];
    else if ((m = /Version\/([\d.]+).*Safari/.exec(ua))) br = 'Safari ' + m[1];
    else br = '';
    return (br + ' ' + os).trim();
  }
  function version() { return String((window.Config && Config.build) || (window.IxBuild && IxBuild.build) || ''); }

  /** Quita credenciales: direcciones → solo el servidor; nuestros archivos → solo su nombre. */
  function scrub(t, max) {
    var s = String(t == null ? '' : t);
    s = s.replace(/[^\s()'"]*\/((?:js|lib)\/[\w.\-]+\.js)(\?[^\s:()]*)?/g, '$1');
    s = s.replace(/\b((?:https?|rtmp|rtsp|udp|wss?):\/\/)([^\s"'<>\/?#]+)[^\s"'<>]*/gi, function (x, sc, h) { return sc + h.replace(/^[^@]*@/, ''); });
    s = s.replace(/\/(live|movie|series|timeshift|hls)\/[^\/\s]+\/[^\/\s]+\//gi, '/$1/…/…/');
    s = s.replace(/\b(username|user|password|pass|pwd|token|key|api_key|apikey|auth|code)=([^&\s"']+)/gi, '$1=…');
    s = s.replace(/[\w.+\-]+@[\w\-]+\.[\w.\-]+/g, '…@…');
    s = s.replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '…');
    return s.slice(0, max || 500);
  }
  function host(url) { var m = /^[a-z]+:\/\/([^\/?#]+)/i.exec(String(url || '')); return m ? m[1].replace(/^[^@]*@/, '') : ''; }

  /** Apunta un error. kind: 'js' | 'player' | 'crash'. */
  function add(kind, message, detail, context) {
    try {
      message = scrub(message, 500);
      if (!message) return;
      var k = kind + '|' + message;
      seen[k] = (seen[k] || 0) + 1;
      if (seen[k] > 3) return;                           // el mismo error, como mucho 3 veces por sesión
      if (Date.now() - hourStart > 3600000) { hourStart = Date.now(); hourCount = 0; }
      if (++hourCount > MAX_HOUR) return;
      var ctx = null;
      if (context) { ctx = {}; for (var c in context) if (context[c] != null && context[c] !== '') ctx[c] = scrub(context[c], 120); }
      queue.push({ kind: kind, message: message, detail: detail ? scrub(detail, 4000) : null, context: ctx });
      if (!timer) timer = setTimeout(flush, 15000);
    } catch (e) { /* el registro nunca molesta */ }
  }
  function flush() {
    timer = null;
    if (!queue.length || typeof Ixtv === 'undefined' || !Ixtv.post) return;
    var batch = queue.splice(0, 10);
    Ixtv.post({ action: 'report_errors', platform: platform(), version: version(), device: model(), errors: batch }).then(function () {
      if (queue.length) timer = setTimeout(flush, 5000);
    }, function () {
      // Sin conexión: se guarda (como mucho 20) para la próxima vez.
      try { Store.set('pendingErrors', (Store.get('pendingErrors', []) || []).concat(batch).slice(-20)); } catch (e) { /* nada */ }
    });
  }

  /** Fallo al reproducir (ya sin más reintentos). */
  function player(message, item, extra) {
    var u = '';
    try { u = item ? item.url || (window.Api && Api.streamUrl(item, false)) || '' : ''; } catch (e) { /* nada */ }
    var ctx = { stream: item && item.type, channel: item && item.name, host: host(u) };
    if (extra) for (var k in extra) ctx[k] = extra[k];
    add('player', message, null, ctx);
  }

  window.addEventListener('error', function (e) {
    if (!e || !e.message || /^Script error\.?$/.test(e.message) || /ResizeObserver/.test(e.message)) return;
    add('js', e.message, (e.error && e.error.stack) || ((e.filename || '') + ':' + (e.lineno || 0) + ':' + (e.colno || 0)), { screen: location.hash || '' });
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    if (!r || !(r instanceof Error)) return;            // rechazos "esperados" (sin red…) no son errores de la app
    if (r.status !== undefined) return;                 // errores de conexión con IxTV
    add('js', 'Promesa: ' + r.message, r.stack);
  });
  // Lo que quedó pendiente de la última vez.
  setTimeout(function () {
    try {
      var p = Store.get('pendingErrors', []) || [];
      if (p.length) { Store.set('pendingErrors', []); queue = queue.concat(p); flush(); }
    } catch (e) { /* nada */ }
  }, 20000);

  return { add: add, player: player, scrub: scrub, flush: flush, platform: platform, model: model };
})();

/*
 * Sincronización entre los aparatos de una cuenta IxTV: favoritos y «Continuar viendo» (minuto en
 * que se quedó cada película o episodio). Cada aparato manda lo que cambia en él y recibe lo que
 * cambia en los demás (acción "sync" de la tienda). Gana siempre el cambio más reciente.
 * Las claves son las del proveedor ("movie:1234"), iguales en todas las apps de IxTV.
 * Solo con cuentas IxTV y listas Xtream (las listas M3U no tienen números fijos).
 */
var Sync = (function () {
  'use strict';
  var timer = null, busy = false, applying = false;
  var EMPTY = function () { return { fav: {}, pos: {} }; };

  /** Perfil de este aparato: null = aún no se ha elegido, '' = no sincronizar, 'Nombre' = perfil. */
  function profile() { var p = Store.get('sync.profile', null); return p == null ? null : String(p); }
  function account() { var a = Store.account(); return a && a.ixtv && a.token ? a : null; }
  function on() { return !!(account() && profile()); }
  function dirty() { var d = Store.get('sync.dirty', null); return d && d.fav && d.pos ? d : EMPTY(); }

  /** "movie:x1a2~123" (clave de este aparato) → { ck: "movie:123", lst, type } (o null si no es Xtream). */
  function canon(localKey) {
    var i = String(localKey).indexOf(':');
    if (i < 0) return null;
    var type = localKey.slice(0, i), id = localKey.slice(i + 1), sp = Api.splitId(id);
    if (!sp.src || sp.src.kind !== 'xtream' || !sp.raw) return null;
    return { ck: type + ':' + sp.raw, lst: sp.src.lid || '', type: type };
  }
  /** Al revés: clave de otro aparato → id de este (en la lista indicada o en la primera Xtream). */
  function local(ck, lst) {
    var i = ck.indexOf(':'), type = ck.slice(0, i), raw = ck.slice(i + 1);
    var src = null, list = Api.sourceList();
    for (var j = 0; j < list.length; j++) if (list[j].kind === 'xtream' && ((lst && list[j].lid === lst) || (!lst && !src))) { src = list[j]; if (lst) break; }
    if (!src) for (var k = 0; k < list.length; k++) if (list[k].kind === 'xtream') { src = list[k]; break; }
    if (!src) return null;
    var id = src.key ? src.key + '~' + raw : raw;
    return { type: type, id: id, key: type + ':' + id, src: src };
  }

  function entryOf(part, c, val, at) {
    if (!val) return c.lst ? { at: at, del: true, x: { lst: c.lst } } : { at: at, del: true };
    var it = part === 'fav' ? val : (val.item || {});
    var e = { at: at, t: it.type || c.type, n: String(it.name || '').slice(0, 160), x: {} };
    var img = it.icon || it.image;
    if (img && /^https?:\/\//.test(img)) e.i = img;
    if (c.lst) e.x.lst = c.lst;
    if (it.ext) e.x.ext = it.ext;
    if (it.season) e.x.se = Number(it.season);
    if (it.num) e.x.ep = Number(it.num);
    if (part === 'pos') { e.ms = Math.round(val.ms || 0); e.dur = Math.round(val.dur || 0); }
    return e;
  }

  // Cambios de este aparato → pendientes de mandar.
  Store.onChange(function (part, key, val) {
    if (applying || !on()) return;
    var c = canon(key);
    if (!c) return;
    var d = dirty(), at = part === 'pos' && val && val.t ? val.t : Date.now();
    d[part][c.ck] = entryOf(part, c, val, at);
    Store.set('sync.dirty', d);
    // Posiciones: se mandan juntas cada poco; favoritos: enseguida.
    schedule(part === 'fav' ? 2000 : 30000);
  });

  /** La primera vez, lo que ya había en este aparato se sube (sin pisar lo que ya haya en la cuenta). */
  function seed() {
    if (Store.get('sync.seeded', false)) return;
    var d = dirty(), favs = Store.get('favs', {}), pos = Store.get('pos', {});
    Object.keys(favs).forEach(function (k) { var c = canon(k); if (c && !d.fav[c.ck]) d.fav[c.ck] = entryOf('fav', c, favs[k], 1); });
    Object.keys(pos).forEach(function (k) { var c = canon(k); if (c && !d.pos[c.ck]) d.pos[c.ck] = entryOf('pos', c, pos[k], pos[k].t || 1); });
    Store.set('sync.dirty', d);
    Store.set('sync.seeded', true);
  }

  /** Cambios de otros aparatos → aquí (sin volver a mandarlos). */
  function apply(ch) {
    var d = dirty(), n = 0;
    applying = true;
    try {
      ['fav', 'pos'].forEach(function (part) {
        Object.keys((ch && ch[part]) || {}).forEach(function (ck) {
          var e = ch[part][ck], x = e.x || {};
          if (d[part][ck] && d[part][ck].at >= e.at) return;       // aquí hay algo más nuevo sin mandar
          var l = local(ck, x.lst);
          if (!l) return;
          n++;
          if (e.del) {
            // Borrado: en todas las listas (por si el otro aparato no dijo de cuál era).
            var raw = ck.slice(ck.indexOf(':') + 1);
            Api.sourceList().forEach(function (src) {
              if (src.kind !== 'xtream' || (x.lst && src.lid !== x.lst)) return;
              var k = l.type + ':' + (src.key ? src.key + '~' + raw : raw);
              if (part === 'fav') Store.putFav(k, null); else Store.putPos(k, null);
            });
            return;
          }
          var item = e.del ? null : { type: e.t || l.type, id: l.id, name: e.n || '', icon: e.i || '', src: l.src.key };
          if (item && x.ext) item.ext = x.ext;
          if (item && l.type === 'episode') { item.image = e.i || ''; if (x.se) item.season = x.se; if (x.ep) item.num = x.ep; }
          if (part === 'fav') Store.putFav(l.key, item);
          else Store.putPos(l.key, item ? { ms: e.ms || 0, dur: e.dur || 0, t: e.at, item: item } : null);
        });
      });
    } finally { applying = false; }
    return n;
  }

  function schedule(ms) {
    if (!on()) return;
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }

  function run() {
    clearTimeout(timer);
    if (!on() || busy) return;
    seed();
    var a = Store.account(), sent = dirty();
    busy = true;
    Ixtv.post({ action: 'sync', token: a.token, profile: profile(), changes: sent, since: Store.get('sync.since', 0) }).then(function (r) {
      busy = false;
      // Fuera de pendientes lo mandado (si no ha vuelto a cambiar mientras tanto).
      var d = dirty();
      ['fav', 'pos'].forEach(function (part) {
        Object.keys(sent[part]).forEach(function (k) { if (d[part][k] && d[part][k].at === sent[part][k].at) delete d[part][k]; });
      });
      Store.set('sync.dirty', d);
      apply(r.changes);
      if (r.now) Store.set('sync.since', r.now);
      // Renombrado o avatar cambiado desde otro aparato.
      if ((r.profile && r.profile !== profile()) || (r.avatar || null) !== Store.get('sync.avatar', null)) {
        if (r.profile) Store.set('sync.profile', r.profile);
        Store.set('sync.avatar', r.avatar || null);
        changed();
      }
      schedule(5 * 60000);                       // y otra vez dentro de 5 minutos
    }, function (e) {
      busy = false;
      if (e && e.status === 409 && /perfiles/.test(e.message || '')) { Store.set('sync.profile', null); return; }
      // Le han puesto PIN al perfil desde otro aparato: se vuelve a preguntar qué perfil usar.
      if (e && e.code === 'pin_required') { Store.set('sync.profile', null); Store.set('sync.asked', false); return; }
      schedule(2 * 60000);                       // sin conexión: se reintenta
    });
  }

  // ---- perfiles

  var PRESETS = ['Principal', 'Familia', 'Niños', 'Invitados', 'Perfil 2', 'Perfil 3'];

  /**
   * Perfiles que ya tiene la cuenta y cuántos aparatos usa:
   * { list: [{ name, locked }], max, devices, maxDevices }.
   */
  function profiles() {
    var a = account();
    var none = { list: [], max: 3, devices: null, maxDevices: null };
    if (!a) return Promise.resolve(none);
    return Ixtv.post({ action: 'sync_profiles', token: a.token }).then(function (r) {
      return {
        list: (r.profiles || []).map(function (p) { return { name: p.name, locked: !!p.locked, avatar: p.avatar || null }; }),
        max: r.max || 3, devices: typeof r.devices === 'number' ? r.devices : null, maxDevices: r.max_devices || null,
      };
    }, function () { return none; });
  }

  /** Avisa a la interfaz (botón de perfil de arriba) de que cambió el perfil de este aparato. */
  function changed() {
    if (typeof window === 'undefined' || !window.dispatchEvent) return;
    var ev;
    try { ev = new CustomEvent('ixtv-profile'); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('ixtv-profile', false, false); }
    window.dispatchEvent(ev);
  }

  /** Círculo con el avatar del perfil de este aparato (para la barra de arriba). */
  function avatarHtml() {
    var p = profile();
    function svg(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>'; }
    if (!p) return '<span class="pav none">' + svg(p === '' ? ICONS.off : ICONS.user) + '</span>';
    var lk = look(p, Store.get('sync.avatar', null));
    return '<span class="pav" style="background:linear-gradient(140deg,' + lk.c[0] + ',' + lk.c[1] + ')">' +
      (lk.icon ? svg(ICONS[lk.icon]) : '<b>' + String(lk.initial).replace(/[<>&"]/g, '') + '</b>') + '</span>';
  }

  /** «2 de 3 aparatos» (o '' si no se sabe). */
  function devicesText(used, max) {
    if (typeof used !== 'number' || !max) return '';
    return used + ' de ' + max + ' aparato' + (max === 1 ? '' : 's');
  }

  /**
   * Entra en un perfil con PIN (lo pide en pantalla). ok() si el PIN es correcto; con un PIN
   * incorrecto se vuelve a pedir, y al cancelar se vuelve a la pantalla de perfiles (back()).
   */
  function unlock(name, ok, back, wrong) {
    var a = account();
    if (!a || !UI.pin) return;
    UI.pin('PIN de «' + name + '»', wrong ? 'PIN incorrecto. Inténtalo otra vez.' : 'Este perfil está protegido. Escribe su PIN de 4 números.', function (pin) {
      Ixtv.post({ action: 'sync_unlock', token: a.token, profile: name, pin: pin }).then(ok, function (e) {
        if (e && e.code === 'wrong_pin') { unlock(name, ok, back, true); return; }
        UI.toast((e && e.message) || 'No se pudo comprobar el PIN');
        if (back) back();
      });
    }, back);
  }

  /** Cambia el nombre y el avatar del perfil de este aparato (los demás aparatos se enteran solos). */
  function editCurrent(avatar, done) {
    var a = account(), name = profile();
    if (!a || !name || !UI.profileEdit) return;
    UI.profileEdit({
      name: name, avatar: avatar, icons: ICONS,
      avatars: AVATAR_KEYS.map(function (k) { return { key: k, look: look(name, k) }; }),
      look: look,
      onSave: function (newName, newAvatar) {
        newName = String(newName || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (!newName) { UI.toast('Escribe un nombre para el perfil'); return; }
        Ixtv.post({ action: 'sync_edit_profile', token: a.token, profile: name, name: newName, avatar: newAvatar }).then(function (r) {
          Store.set('sync.profile', r.profile || newName);
          Store.set('sync.avatar', r.avatar || null);
          changed();
          UI.toast('Perfil guardado');
          if (done) done();
        }, function (e) { UI.toast((e && e.message) || 'No se pudo guardar el perfil'); });
      },
      onCancel: done,
    });
  }

  /** Pone, cambia o quita el PIN del perfil de este aparato. */
  function lockCurrent(locked, done) {
    var a = account(), name = profile();
    if (!a || !name || !UI.pin) return;
    function send(oldPin, pin) {
      Ixtv.post({ action: 'sync_set_pin', token: a.token, profile: name, pin: pin, old_pin: oldPin }).then(function () {
        UI.toast(pin ? 'Perfil «' + name + '» protegido con PIN' : 'PIN quitado de «' + name + '»');
        if (done) done();
      }, function (e) { UI.toast((e && e.message) || 'No se pudo guardar el PIN'); });
    }
    function ask(oldPin) {
      UI.pin('Nuevo PIN para «' + name + '»', 'Lo pedirán los otros aparatos para entrar en este perfil.', function (p1) {
        UI.pin('Repite el PIN', '', function (p2) {
          if (p1 !== p2) { UI.toast('Los PIN no coinciden'); return; }
          send(oldPin, p1);
        });
      });
    }
    if (locked) {
      UI.choose('PIN de «' + name + '»', [
        { label: 'Cambiar el PIN', action: function () { UI.pin('PIN actual', '', function (old) { ask(old); }); } },
        { label: 'Quitar el PIN', action: function () { UI.pin('PIN actual', 'Para quitar la protección.', function (old) { send(old, null); }); } },
      ]);
    } else ask(null);
  }

  /**
   * Cambia el perfil de este aparato ('' = no sincronizar). Al pasar de un perfil a otro, lo de
   * la cuenta que había aquí se quita (era del otro perfil) y se trae lo del nuevo; la primera vez
   * que se elige uno, lo que ya había en el aparato se sube.
   */
  function setProfile(name) {
    var before = profile();
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (before === name) return;
    if (before) {
      ['favs', 'pos'].forEach(function (k) {
        var all = Store.get(k, {});
        Object.keys(all).forEach(function (key) { if (canon(key)) delete all[key]; });
        Store.set(k, all);
      });
      Store.set('sync.seeded', true);            // lo que queda aquí no era de ningún perfil
    }
    Store.set('sync.profile', name);
    Store.set('sync.avatar', null);
    Store.set('sync.since', 0);
    Store.set('sync.dirty', EMPTY());
    if (name) schedule(300);
    changed();
  }

  /** Color e icono de cada perfil (iguales en todas las apps). */
  var LOOKS = {
    principal: { icon: 'user', c: ['#0188AB', '#3FC6E6'] },
    familia: { icon: 'family', c: ['#7B5CFA', '#C08BFF'] },
    'niños': { icon: 'kid', c: ['#F59E0B', '#FFD166'] },
    invitados: { icon: 'guest', c: ['#12A594', '#5EE6C4'] },
  };
  /** Avatares que se pueden elegir al editar un perfil (los mismos en todas las apps). */
  var AVATARS = {
    user: { icon: 'user', c: ['#0188AB', '#3FC6E6'] },
    family: { icon: 'family', c: ['#7B5CFA', '#C08BFF'] },
    kid: { icon: 'kid', c: ['#F59E0B', '#FFD166'] },
    guest: { icon: 'guest', c: ['#12A594', '#5EE6C4'] },
    star: { icon: 'star', c: ['#E5484D', '#FF8A8E'] },
    heart: { icon: 'heart', c: ['#D6409F', '#FF8FD0'] },
    game: { icon: 'game', c: ['#16A34A', '#7BE495'] },
    music: { icon: 'music', c: ['#EA580C', '#FDBA74'] },
  };
  var AVATAR_KEYS = ['user', 'family', 'kid', 'guest', 'star', 'heart', 'game', 'music'];
  var PALETTE = [['#E5484D', '#FF8A8E'], ['#D6409F', '#FF8FD0'], ['#2563EB', '#7FB2FF'], ['#16A34A', '#7BE495'], ['#EA580C', '#FDBA74'],
    ['#0891B2', '#67E8F9'], ['#9333EA', '#D8B4FE'], ['#CA8A04', '#FDE047'], ['#DB2777', '#F9A8D4'], ['#0D9488', '#5EEAD4']];
  function look(name, avatar) {
    if (avatar && AVATARS[avatar]) return { icon: AVATARS[avatar].icon, c: AVATARS[avatar].c, initial: '' };
    var k = String(name || '').toLowerCase();
    if (LOOKS[k]) return { icon: LOOKS[k].icon, c: LOOKS[k].c, initial: '' };
    var hsh = 2166136261;
    for (var i = 0; i < k.length; i++) { hsh ^= k.charCodeAt(i); hsh = Math.imul ? Math.imul(hsh, 16777619) >>> 0 : (hsh * 16777619) % 4294967296; }
    return { icon: '', c: PALETTE[hsh % PALETTE.length], initial: String(name || '?').trim().charAt(0).toUpperCase() };
  }
  /** Trazos SVG (24×24) de los iconos de perfil. */
  var ICONS = {
    user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM3.5 21c.9-4.2 4.3-6.5 8.5-6.5s7.6 2.3 8.5 6.5',
    family: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 12a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6zM1.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6M14 15.2c.9-.5 1.9-.8 3-.8 2.6 0 4.7 1.6 5.3 4.6',
    kid: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9 11.5h.01M15 11.5h.01M8.8 15c1.8 1.6 4.6 1.6 6.4 0M12 5c0-1.5 1-2.5 2.5-2.5',
    guest: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
    plus: 'M12 5v14M5 12h14',
    off: 'M3 3l18 18M17.5 17.5H7a5 5 0 0 1-1.2-9.9M9.6 5.4A6.5 6.5 0 0 1 18.4 10 4 4 0 0 1 21 15.6',
    cloud: 'M7 18h10.5a4 4 0 0 0 .9-7.9A6.5 6.5 0 0 0 6 9.2 4.5 4.5 0 0 0 7 18z',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z',
    heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
    game: 'M7 8h10a4 4 0 0 1 4 4v1.5a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.3A3 3 0 0 1 3 13.5V12a4 4 0 0 1 4-4zM7.5 11v3M6 12.5h3M15.5 12h.01M17.5 13.5h.01',
    music: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
    devices: 'M3 5h13v9H3zM7 18h5M9.5 14v4M18 9h3v10h-3z',
  };

  /**
   * Ventana para elegir perfil (la primera vez y desde Ajustes). [done] al terminar.
   * Con UI.profiles (tele, web, iPhone) se ve como una pantalla de perfiles con avatares; si no,
   * una lista sencilla.
   */
  function choose(first, done) {
    if (!account() || !window.UI) { if (done) done(); return; }
    profiles().then(function (info) {
      var cur = profile(), items = [], seen = {};
      var have = info.list.map(function (p) { return p.name; });
      var haveKeys = have.map(function (n) { return n.toLowerCase(); });
      var locked = {}, avatars = {};
      info.list.forEach(function (p) { if (p.locked) locked[p.name.toLowerCase()] = true; if (p.avatar) avatars[p.name.toLowerCase()] = p.avatar; });
      if (cur && avatars[cur.toLowerCase()] !== (Store.get('sync.avatar', null) || undefined)) { Store.set('sync.avatar', avatars[cur.toLowerCase()] || null); changed(); }
      // El perfil de este aparato siempre sale (aunque aún no haya llegado a la cuenta).
      if (cur && haveKeys.indexOf(cur.toLowerCase()) < 0) { have = [cur].concat(have); haveKeys.unshift(cur.toLowerCase()); }
      have.concat(PRESETS).forEach(function (n) {
        var k = n.toLowerCase();
        if (seen[k]) return; seen[k] = true;
        items.push({ name: n, existing: haveKeys.indexOf(k) >= 0, current: !!cur && cur.toLowerCase() === k, locked: !!locked[k], look: look(n, avatars[k]) });
      });
      // Como mucho tantos perfiles como aparatos permite la suscripción.
      var room = Math.max(0, info.max - have.length);
      items = items.slice(0, have.length + Math.min(room, 3));
      var curLocked = !!cur && !!locked[cur.toLowerCase()];
      function pick(n) {
        var it = null;
        items.forEach(function (x) { if (x.name === n) it = x; });
        function go() { setProfile(n); UI.toast('Este aparato usa el perfil «' + n + '»'); if (done) done(); }
        if (it && it.locked && !it.current) unlock(n, go, function () { choose(first, done); }); else go();
      }
      function off() { setProfile(''); if (!first) UI.toast('Este aparato ya no se sincroniza'); if (done) done(); }
      if (UI.profiles) {
        UI.profiles({
          first: first, current: cur, items: items, icons: ICONS, look: look,
          canCreate: have.length < info.max, onPick: pick, onOff: off,
          devices: devicesText(info.devices, info.maxDevices),
          lock: cur ? { locked: curLocked, name: cur, action: function () { lockCurrent(curLocked, function () { choose(false, done); }); } } : null,
          edit: cur ? function () { editCurrent(avatars[cur.toLowerCase()] || null, function () { choose(false, done); }); } : null,
        });
        return;
      }
      var opts = items.map(function (it) {
        return { label: (it.current ? '✓ ' : '') + (it.locked ? '🔒 ' : '') + it.name + (it.existing ? '' : ' (nuevo)'), action: function () { pick(it.name); } };
      });
      opts.push({ label: (cur === '' ? '✓ ' : '') + 'No, solo en este aparato', action: off });
      UI.choose(first ? '¿Compartir con tus otros aparatos?' : 'Sincronizar entre aparatos', opts,
        'Tus favoritos y «Continuar viendo» se comparten con los aparatos que elijan el mismo perfil.\n' +
        'Si compartes la cuenta con tu familia, que cada uno use su perfil. Se puede cambiar en Ajustes.');
    });
  }

  /** Al entrar con la cuenta: si este aparato aún no ha elegido, se le pregunta (una vez). */
  function askIfNeeded() {
    if (!account() || profile() !== null || Store.get('sync.asked', false)) return;
    Store.set('sync.asked', true);
    setTimeout(function () {
      if (window.Playback && Playback.active && Playback.active()) { Store.set('sync.asked', false); return; }
      if (window.UI && UI.modalOpen && UI.modalOpen()) { Store.set('sync.asked', false); return; }
      choose(true);
    }, 2500);
  }

  // Al volver a la app (otra pestaña, la tele sale de reposo…) se recoge lo de los demás aparatos.
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function () { if (!document.hidden) schedule(1500); });

  return { now: function () { askIfNeeded(); schedule(300); changed(); }, run: run, apply: apply, canon: canon, local: local,
    profile: profile, setProfile: setProfile, profiles: profiles, choose: choose, look: look, icons: ICONS, devicesText: devicesText, avatarHtml: avatarHtml };
})();
