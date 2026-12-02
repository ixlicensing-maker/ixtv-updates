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
  var FILES = ['platform', 'store', 'titles', 'api', 'nav', 'skip', 'player', 'ui', 'screens', 'guide', 'playback', 'updates', 'mouse', 'app'];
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

  var noRemote = false;
  try { noRemote = sessionStorage.getItem('ixtv.local') === '1'; } catch (e) { /* nada */ }
  if (browser) {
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

  var done = false;
  function useLocal() { if (done) return; done = true; load('', ''); }
  var xhr = new XMLHttpRequest();
  xhr.open('GET', remote + 'version.json?t=' + Date.now(), true);
  xhr.timeout = 4000;
  xhr.onload = function () {
    if (done) return;
    var info = null;
    try { info = JSON.parse(xhr.responseText); } catch (e) { /* nada */ }
    if (xhr.status !== 200 || !info || !(Number(info.build) > localBuild)) { useLocal(); return; }
    done = true;
    window.IxBuild = { build: Number(info.build), version: info.version, notes: info.notes, remote: true, base: remote };
    // Si algo no carga desde internet, se vuelve a abrir con la copia instalada.
    // La lista de archivos viene de version.json: así una versión nueva puede añadir archivos.
    var files = Array.isArray(info.files) && info.files.length ? info.files : null;
    load(remote, '?v=' + info.build, function () {
      try { sessionStorage.setItem('ixtv.local', '1'); } catch (e) { /* nada */ }
      location.reload();
    }, files);
  };
  xhr.onerror = useLocal;
  xhr.ontimeout = useLocal;
  xhr.send();
  setTimeout(useLocal, 4500);
})();
