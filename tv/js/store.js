/* Datos guardados en la tele (localStorage): cuenta, favoritos, vistos y posiciones. */
var Store = (function () {
  'use strict';
  var P = 'ixtv.';

  function get(key, def) {
    try { var v = localStorage.getItem(P + key); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
  }
  function set(key, value) {
    try { localStorage.setItem(P + key, JSON.stringify(value)); } catch (e) { /* lleno: se ignora */ }
  }
  function remove(key) { try { localStorage.removeItem(P + key); } catch (e) { /* nada */ } }

  // ---- cuenta
  function account() { return get('account', null); }
  function setAccount(a) { set('account', a); }
  function logout() { remove('account'); remove('parentalPin'); } // el PIN olvidado se quita cerrando sesión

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
    return !!all[k];
  }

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
    if (dur > 0 && ms > dur * 0.95) delete all[key]; // terminada
    else if (ms > 30000) all[key] = { ms: ms, dur: dur, t: Date.now(), item: item };
    var keys = Object.keys(all);
    if (keys.length > 300) {
      keys.sort(function (a, b) { return all[a].t - all[b].t; });
      keys.slice(0, keys.length - 300).forEach(function (k) { delete all[k]; });
    }
    set('pos', all);
  }
  function continueWatching(type) {
    var all = get('pos', {});
    return Object.keys(all).map(function (k) { return all[k]; })
      .filter(function (p) { return p.item && p.item.type === type; })
      .sort(function (a, b) { return b.t - a.t; }).slice(0, 20);
  }
  function removePosition(key) { var all = get('pos', {}); delete all[key]; set('pos', all); }

  return {
    get: get, set: set, account: account, setAccount: setAccount, logout: logout,
    favorites: favorites, isFav: isFav, toggleFav: toggleFav, recent: recent, addRecent: addRecent,
    position: position, progress: progress, savePosition: savePosition, continueWatching: continueWatching,
    removePosition: removePosition
  };
})();
