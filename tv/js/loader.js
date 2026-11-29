/*
 * Arranque de IxTV Player en Samsung / LG con actualizaciones automáticas.
 *
 * La app instalada en la tele lleva su propia copia del código (carpeta app/). Al abrirse pregunta
 * en internet qué versión está publicada (Config.remote + "version.json", en GitHub Pages):
 *   - si la publicada es más nueva que la instalada, carga el código desde allí (sin reinstalar);
 *   - si no hay conexión, tarda más de 4 s o falla algo, usa la copia instalada.
 * config.js (con la clave de TMDB) y este archivo son siempre los de la tele: no se publican.
 *
 * En un navegador (pruebas en el Mac) se usa siempre la copia local, sin caché.
 */
(function () {
  'use strict';
  var FILES = ['platform', 'store', 'titles', 'api', 'nav', 'skip', 'player', 'ui', 'screens', 'guide', 'playback', 'updates', 'app'];
  var cfg = window.Config || {};
  var localBuild = Number(cfg.build) || 0;
  var remote = cfg.remote || '';
  var browser = /^https?:$/.test(location.protocol);

  window.IxBuild = { build: localBuild, remote: false, base: remote };

  function load(base, v, onFail) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = base + 'css/app.css' + v;
    document.head.appendChild(css);
    var failed = false;
    FILES.forEach(function (f) {
      var s = document.createElement('script');
      s.src = base + 'js/' + f + '.js' + v;
      s.async = false; // en orden
      if (onFail) s.onerror = function () { if (!failed) { failed = true; onFail(); } };
      document.body.appendChild(s);
    });
  }

  var noRemote = false;
  try { noRemote = sessionStorage.getItem('ixtv.local') === '1'; } catch (e) { /* nada */ }
  if (browser || !remote || noRemote) { load('', browser ? '?v=' + Date.now() : ''); return; }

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
    load(remote, '?v=' + info.build, function () {
      try { sessionStorage.setItem('ixtv.local', '1'); } catch (e) { /* nada */ }
      location.reload();
    });
  };
  xhr.onerror = useLocal;
  xhr.ontimeout = useLocal;
  xhr.send();
  setTimeout(useLocal, 4500);
})();
