/* Datos guardados en la tele (localStorage): cuenta, favoritos, vistos y posiciones. */
var Store = (function () {
  'use strict';
  var P = 'ixtv.';

  // Copia en memoria: leer de localStorage y descifrarlo en cada consulta era lo que más tardaba
  // (se consulta por cada título al filtrar listas). Los objetos se devuelven siempre nuevos.
  var mem = Object.create(null);
  function get(key, def) {
    var c = mem[key];
    if (c === undefined) {
      var raw = null;
      try { raw = localStorage.getItem(P + key); } catch (e) { return def; }
      c = mem[key] = { raw: raw, val: undefined, prim: false };
      if (raw != null) { try { var v = JSON.parse(raw); c.prim = v === null || typeof v !== 'object'; if (c.prim) c.val = v; } catch (e) { c.raw = null; } }
    }
    if (c.raw == null) return def;
    if (c.prim) return c.val;
    try { return JSON.parse(c.raw); } catch (e) { return def; }
  }
  function set(key, value) {
    var raw = JSON.stringify(value);
    delete mem[key];
    try { localStorage.setItem(P + key, raw); } catch (e) { /* lleno: se ignora */ }
  }
  function remove(key) { delete mem[key]; try { localStorage.removeItem(P + key); } catch (e) { /* nada */ } }
  // Cambios desde otra pestaña: se olvida la copia.
  try { window.addEventListener('storage', function (e) { if (!e.key) mem = Object.create(null); else if (e.key.indexOf(P) === 0) delete mem[e.key.slice(P.length)]; }); } catch (e) { /* nada */ }

  // ---- cuenta
  function account() { return get('account', null); }
  function setAccount(a) { set('account', a); }
  function logout() { ['account', 'parentalPin', 'sync.dirty', 'sync.since', 'sync.seeded', 'sync.profile', 'sync.asked', 'sync.avatar'].forEach(remove); } // PIN y sincronización van con la cuenta

  // ---- avisos de cambios (los usa la sincronización entre aparatos, Sync en api.js)
  var listeners = [];
  function onChange(fn) { listeners.push(fn); }
  function emit(part, key, val) { listeners.forEach(function (fn) { try { fn(part, key, val); } catch (e) { /* nada */ } }); }

  // ---- favoritos: { "live:123": {id, name, icon, type}, ... }
  function favKey(type, id) { return type + ':' + id; }
  function favorites(type) {
    var all = get('favs', {}), out = [];
    Object.keys(all).forEach(function (k) { if (k.indexOf(type + ':') === 0) out.push(all[k]); });
    return out;
  }
  function isFav(type, id) { return !!get('favs', {})[favKey(type, id)]; }
  function toggleFav(type, item) {
    var all = get('favs', {}), k = favKey(type, item.id);
    if (all[k]) delete all[k]; else all[k] = item;
    set('favs', all);
    emit('fav', k, all[k] || null);
    return !!all[k];
  }
  /** Para la sincronización: pone o quita un favorito sin avisar (viene de otro aparato). */
  function putFav(k, item) { var all = get('favs', {}); if (item) all[k] = item; else delete all[k]; set('favs', all); }

  // ---- canales vistos hace poco (máx. 20)
  function recent() { return get('recent', []); }
  function addRecent(item) {
    var list = recent().filter(function (c) { return c.id !== item.id; });
    list.unshift(item);
    set('recent', list.slice(0, 20));
  }

  // ---- posición de películas y episodios (máx. 300)
  function position(key) { var p = get('pos', {})[key]; return p ? p.ms : 0; }
  function progress(key) { var p = get('pos', {})[key]; return p && p.dur ? Math.min(1, p.ms / p.dur) : 0; }
  function savePosition(key, ms, dur, item) {
    var all = get('pos', {});
    var had = !!all[key];
    if (dur > 0 && ms > dur * 0.95) delete all[key]; // terminada
    else if (ms > 30000) all[key] = { ms: ms, dur: dur, t: Date.now(), item: item };
    var keys = Object.keys(all);
    if (keys.length > 300) {
      keys.sort(function (a, b) { return all[a].t - all[b].t; });
      keys.slice(0, keys.length - 300).forEach(function (k) { delete all[k]; });
    }
    set('pos', all);
    if (all[key] || had) emit('pos', key, all[key] || null);
  }
  /** Para la sincronización: posición que viene de otro aparato (sin avisar). */
  function putPos(key, p) {
    var all = get('pos', {});
    if (p) all[key] = p; else delete all[key];
    set('pos', all);
  }
  /**
   * Misma película o episodio aunque venga de otra lista o en otro idioma («ES - Dune (2024)»,
   * «Dune [LAT]»…): nombre limpio, sin año ni signos.
   */
  function sameTitleKey(it) {
    function n(x) {
      var t = window.Titles ? Titles.clean(x || '') : String(x || '');
      try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* tele antigua */ }
      return t.toLowerCase().replace(/\(?\b(19|20)\d{2}\b\)?/g, '').replace(/[^a-z0-9]/g, '');
    }
    if (it.type === 'episode') {
      var se = it.season != null ? it.season : '', ep = it.episode != null ? it.episode : (it.num != null ? it.num : '');
      return 'e:' + n(it.seriesName) + ':' + (se !== '' || ep !== '' ? se + 'x' + ep : n(it.name));
    }
    return it.type + ':' + n(it.name);
  }
  function continueWatching(type) {
    var all = get('pos', {}), seen = {};
    return Object.keys(all).map(function (k) { return all[k]; })
      .filter(function (p) { return p.item && p.item.type === type; })
      .sort(function (a, b) { return b.t - a.t; })
      // Una sola vez cada título: la que se vio por última vez.
      .filter(function (p) { var k = sameTitleKey(p.item); if (seen[k]) return false; seen[k] = 1; return true; })
      .slice(0, 20);
  }
  function removePosition(key) { var all = get('pos', {}); delete all[key]; set('pos', all); emit('pos', key, null); }

  return {
    get: get, set: set, account: account, setAccount: setAccount, logout: logout,
    favorites: favorites, isFav: isFav, toggleFav: toggleFav, recent: recent, addRecent: addRecent,
    position: position, progress: progress, savePosition: savePosition, continueWatching: continueWatching,
    removePosition: removePosition, onChange: onChange, putFav: putFav, putPos: putPos
  };
})();
