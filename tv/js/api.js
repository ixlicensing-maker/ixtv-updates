/*
 * Cliente Xtream Codes (mismas llamadas que la app de Android: player_api.php).
 * Todo se pide por categoría y bajo demanda, para no llenar la poca memoria de las teles.
 */
var Api = (function () {
  'use strict';
  var acc = null;          // { server, user, pass }
  var cache = {};          // url → datos (las listas grandes se guardan aquí mientras la app está abierta)
  var cacheOrder = [];
  var CACHE_MAX = 60;

  function setAccount(a) { acc = a; cache = {}; cacheOrder = []; }
  function account() { return acc; }

  // Versión web publicada (https): el navegador bloquea todo lo que vaya por http://.
  var pageHttps = location.protocol === 'https:';

  /** "servidor.com:8080" → "http://servidor.com:8080" (sin barra final ni player_api.php). */
  function normalizeServer(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = (pageHttps ? 'https://' : 'http://') + s;
    s = s.replace(/\/(player_api\.php|get\.php|panel_api\.php).*$/i, '');
    return s.replace(/\/+$/, '');
  }

  function enc(v) { return encodeURIComponent(v); }

  function apiUrl(action, params) {
    var u = acc.server + '/player_api.php?username=' + enc(acc.user) + '&password=' + enc(acc.pass);
    if (action) u += '&action=' + action;
    if (params) Object.keys(params).forEach(function (k) { u += '&' + k + '=' + enc(params[k]); });
    return u;
  }

  function getJSON(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.timeout = timeoutMs || 45000;
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { reject(new Error('El servidor respondió ' + xhr.status)); return; }
        var text = xhr.responseText || '';
        if (/Acceso Denegado/i.test(text)) { reject(new Error('Tu operador está bloqueando este servidor. Prueba con otra conexión o una VPN.')); return; }
        try { resolve(text ? JSON.parse(text) : null); } catch (e) { reject(new Error('Respuesta no válida del servidor')); }
      };
      xhr.onerror = function () { reject(new Error('No se pudo conectar con el servidor')); };
      xhr.ontimeout = function () { reject(new Error('El servidor tarda demasiado en responder')); };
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

  function clearCache() { cache = {}; cacheOrder = []; }

  // ---------------------------------------------------------------- cuenta

  /** Comprueba usuario y contraseña. Devuelve user_info (caducidad, conexiones…). */
  function login(server, user, pass) {
    var a = { server: normalizeServer(server), user: String(user || '').trim(), pass: String(pass || '').trim() };
    if (!a.server || !a.user || !a.pass) return Promise.reject(new Error('Rellena servidor, usuario y contraseña'));
    // En la web, un servidor http:// se prueba primero con https:// (mismo puerto y, si no, el normal).
    if (pageHttps && /^http:\/\//i.test(a.server)) {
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

  function categories(kind) { // kind: live | vod | series
    return cached(apiUrl('get_' + kind + '_categories')).then(function (list) {
      return arr(list).map(function (c) { return { id: String(c.category_id), name: c.category_name || '' }; });
    });
  }

  function liveStreams(catId) {
    return cached(apiUrl('get_live_streams', catId ? { category_id: catId } : null), 90000).then(function (list) {
      return arr(list).filter(function (s) { return !/^\s*#{2,}/.test(s.name || ''); }).map(function (s) {
        return { type: 'live', id: s.stream_id, name: s.name || '', icon: s.stream_icon || '', epg: s.epg_channel_id || '',
          cat: String(s.category_id || ''), num: s.num, archive: Number(s.tv_archive) === 1 };
      });
    });
  }

  function vodStreams(catId) {
    return cached(apiUrl('get_vod_streams', catId ? { category_id: catId } : null), 90000).then(function (list) {
      return arr(list).map(function (s) {
        return { type: 'movie', id: s.stream_id, name: s.name || '', icon: s.stream_icon || '', rating: Number(s.rating) || 0,
          ext: s.container_extension || 'mp4', cat: String(s.category_id || ''), added: Number(s.added) || 0,
          tmdb: Number(s.tmdb || s.tmdb_id) || 0 };
      });
    });
  }

  function seriesList(catId) {
    return cached(apiUrl('get_series', catId ? { category_id: catId } : null), 90000).then(function (list) {
      return arr(list).map(function (s) {
        return { type: 'series', id: s.series_id, name: s.name || '', icon: s.cover || '', rating: Number(s.rating) || 0,
          plot: s.plot || '', genre: s.genre || '', year: s.releaseDate || s.release_date || '',
          backdrop: firstOf(s.backdrop_path), cat: String(s.category_id || ''), tmdb: Number(s.tmdb || s.tmdb_id) || 0 };
      });
    });
  }

  function firstOf(x) { return Array.isArray(x) ? (x[0] || '') : (x || ''); }

  function vodInfo(id) {
    return cached(apiUrl('get_vod_info', { vod_id: id }), 30000).then(function (d) {
      var i = (d && d.info) || {};
      return { plot: i.plot || i.description || '', genre: i.genre || '', year: i.releasedate || i.release_date || '',
        rating: Number(i.rating) || 0, duration: i.duration || '', backdrop: firstOf(i.backdrop_path),
        cover: i.movie_image || i.cover_big || '', director: i.director || '', cast: i.cast || i.actors || '',
        audioCodec: (i.audio && i.audio.codec_name) || '', tmdb: Number(i.tmdb_id || i.tmdb) || 0 };
    });
  }

  function seriesInfo(id) {
    return cached(apiUrl('get_series_info', { series_id: id }), 45000).then(function (d) {
      d = d || {};
      var eps = d.episodes || {}, seasons = Object.keys(eps).sort(function (a, b) { return Number(a) - Number(b); });
      var info = d.info || {};
      return {
        plot: info.plot || '', genre: info.genre || '', year: info.releaseDate || info.release_date || '', rating: Number(info.rating) || 0,
        tmdb: Number(info.tmdb || info.tmdb_id) || 0,
        backdrop: firstOf(info.backdrop_path), cover: info.cover || '',
        seasons: seasons.map(function (n) {
          return { num: n, episodes: arr(eps[n]).map(function (e) {
            var ei = e.info || {};
            return { type: 'episode', id: e.id, name: e.title || ('Episodio ' + e.episode_num), num: Number(e.episode_num) || 0,
              season: Number(n), ext: e.container_extension || 'mp4', plot: ei.plot || '', image: ei.movie_image || '',
              durationSecs: Number(ei.duration_secs) || 0, audioCodec: (ei.audio && ei.audio.codec_name) || '' };
          }) };
        })
      };
    });
  }

  /** Programa actual y siguiente de un canal (los títulos vienen en base64). */
  function shortEpg(streamId) {
    return getJSON(apiUrl('get_short_epg', { stream_id: streamId, limit: 2 }), 15000).then(function (d) {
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
    return getJSON(apiUrl('get_simple_data_table', { stream_id: streamId }), 15000).then(function (d) {
      var list = parse(d);
      if (list.length) return list;
      return getJSON(apiUrl('get_short_epg', { stream_id: streamId, limit: 20 }), 15000).then(parse);
    }).catch(function () { return []; });
  }

  function b64(s) {
    if (!s) return '';
    try { return decodeURIComponent(escape(atob(s))); } catch (e) { return String(s); }
  }

  // ---------------------------------------------------------------- direcciones de vídeo

  function streamUrl(item, hls) {
    var base = acc.server, u = enc(acc.user), p = enc(acc.pass);
    if (item.type === 'live') return base + '/live/' + u + '/' + p + '/' + item.id + (hls ? '.m3u8' : '.ts');
    if (item.type === 'movie') return base + '/movie/' + u + '/' + p + '/' + item.id + '.' + (item.ext || 'mp4');
    return base + '/series/' + u + '/' + p + '/' + item.id + '.' + (item.ext || 'mp4');
  }

  return {
    setAccount: setAccount, account: account, normalizeServer: normalizeServer, login: login, clearCache: clearCache,
    categories: categories, liveStreams: liveStreams, vodStreams: vodStreams, seriesList: seriesList,
    vodInfo: vodInfo, seriesInfo: seriesInfo, shortEpg: shortEpg, epg: epg, streamUrl: streamUrl
  };
})();
