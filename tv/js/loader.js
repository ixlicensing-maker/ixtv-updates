/*
 * Arranque de IxTV Player en Samsung / LG con actualizaciones automáticas.
 *
 * La app instalada en la tele lleva su propia copia del código (carpeta app/). Al abrirse pregunta
 * en internet qué versión está publicada (Config.remote + "version.json", en GitHub Pages):
 *   - si la publicada es más nueva que la instalada, carga el código desde allí (sin reinstalar);
 *   - si no hay conexión, tarda más de 4 s o falla algo, usa la copia instalada.
 * config.js (con la clave de TMDB) y este archivo son siempre los de la tele: no se publican.
 *
 * En un navegador se usa siempre el código de la propia página:
 *   - pruebas en el Mac (build 0): sin caché;
 *   - versión web publicada (publicar_web.sh): con el número de version.json, para que al
 *     publicar una versión nueva el navegador no se quede con la anterior.
 */
(function () {
  'use strict';
  var FILES = ['platform', 'store', 'titles', 'api', 'nav', 'skip', 'player', 'ui', 'screens', 'downloads', 'sports', 'extras', 'home', 'match', 'guide', 'playback', 'updates', 'mouse', 'app'];
  var cfg = window.Config || {};
  var localBuild = Number(cfg.build) || 0;
  var remote = cfg.remote || '';
  var browser = /^https?:$/.test(location.protocol);

  window.IxBuild = { build: localBuild, remote: false, base: remote };

  function load(base, v, onFail, files) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = base + 'css/app.css' + v;
    document.head.appendChild(css);
    var failed = false;
    (files || FILES).forEach(function (f) {
      var s = document.createElement('script');
      s.src = base + 'js/' + f + '.js' + v;
      s.async = false; // en orden
      if (onFail) s.onerror = function () { if (!failed) { failed = true; onFail(); } };
      document.body.appendChild(s);
    });
  }

  // Tras un fallo cargando la versión de internet se usa la instalada, pero solo 15 minutos: las teles
  // Samsung no cierran la app de verdad y la marca se quedaba para siempre (sin actualizarse nunca).
  var noRemote = false;
  try {
    var lf = Number(localStorage.getItem('ixtv.localUntil')) || 0;
    noRemote = lf > Date.now();
    sessionStorage.removeItem('ixtv.local');
  } catch (e) { /* nada */ }
  function note(reason) { try { localStorage.setItem('ixtv.loaderNote', JSON.stringify({ t: Date.now(), r: reason })); } catch (e) { /* nada */ } }
  if (browser) {
    // iPad y otras pantallas táctiles: el «width=1920» de la tele hacía que Safari mostrara solo un
    // trozo ampliado; con el ancho real de la pantalla, la app escala el lienzo como en el Mac.
    try {
      var vp = document.querySelector('meta[name=viewport]');
      if (vp && navigator.maxTouchPoints > 0) { vp.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'); document.documentElement.className += ' touch'; }
    } catch (e) { /* nada */ }
    // Móviles (pantalla pequeña y táctil): a la versión hecha para el dedo, salvo si se pidió la de tele.
    try {
      if (/[?&]tv=1/.test(location.search)) sessionStorage.setItem('ixtv.tv', '1');
      var small = Math.min(screen.width, screen.height) < 600 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      if (small && sessionStorage.getItem('ixtv.tv') !== '1' && !/[?&]tv=1/.test(location.search)) { location.replace('movil/'); return; }
    } catch (e) { /* nada */ }
    if (!remote || !localBuild) { load('', '?v=' + Date.now()); return; }
    var bx = new XMLHttpRequest(), started = false;
    var go = function (v) { if (started) return; started = true; load('', '?v=' + v); };
    bx.open('GET', remote + 'version.json?t=' + Date.now(), true);
    bx.timeout = 4000;
    bx.onload = function () {
      var b = 0; try { b = Number(JSON.parse(bx.responseText).build) || 0; } catch (e) { /* nada */ }
      if (b) window.IxBuild = { build: b, remote: false, base: remote };
      go(b || localBuild);
    };
    bx.onerror = bx.ontimeout = function () { go(localBuild); };
    bx.send();
    return;
  }
  if (!remote || noRemote) { load('', ''); return; }

  // Última versión publicada que se vio (por si hoy internet tarda en responder).
  var known = null;
  try { known = JSON.parse(localStorage.getItem('ixtv.remoteInfo') || 'null'); } catch (e) { /* nada */ }

  var done = false;
  function useRemote(info) {
    done = true;
    window.IxBuild = { build: Number(info.build), version: info.version, notes: info.notes, remote: true, base: remote };
    // Si algo no carga desde internet, se vuelve a abrir con la copia instalada (15 minutos).
    // La lista de archivos viene de version.json: así una versión nueva puede añadir archivos.
    var files = Array.isArray(info.files) && info.files.length ? info.files : null;
    load(remote, '?v=' + info.build, function () {
      try { localStorage.setItem('ixtv.localUntil', String(Date.now() + 15 * 60000)); } catch (e) { /* nada */ }
      note('no se pudo cargar la versión ' + info.build + ' desde internet');
      location.reload();
    }, files);
  }
  // Sin respuesta a tiempo: la última versión publicada que se conoce, o la instalada.
  function fallback(reason) {
    if (done) return;
    if (known && Number(known.build) > localBuild) { note(reason + ': se usa la versión ' + known.build + ' ya conocida'); useRemote(known); return; }
    note(reason + ': se usa la versión instalada ' + localBuild);
    done = true; load('', '');
  }
  var xhr = new XMLHttpRequest();
  xhr.open('GET', remote + 'version.json?t=' + Date.now(), true);
  xhr.timeout = 7000;
  xhr.onload = function () {
    var info = null;
    try { info = JSON.parse(xhr.responseText); } catch (e) { /* nada */ }
    if (xhr.status === 200 && info && Number(info.build)) {
      try { localStorage.setItem('ixtv.remoteInfo', JSON.stringify(info)); } catch (e) { /* nada */ }
    }
    if (done) return;
    if (xhr.status !== 200 || !info) { fallback('version.json respondió ' + xhr.status); return; }
    if (!(Number(info.build) > localBuild)) { done = true; load('', ''); return; }
    useRemote(info);
  };
  xhr.onerror = function () { fallback('sin conexión con GitHub'); };
  xhr.ontimeout = function () { fallback('GitHub tardó más de 7 s'); };
  xhr.send();
  setTimeout(function () { fallback('GitHub tardó más de 7,5 s'); }, 7500);
})();
