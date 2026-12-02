/*
 * Avisos de actualización en Samsung / LG (ver loader.js).
 * - Al abrir una versión nueva por primera vez: "IxTV se ha actualizado".
 * - Con la app abierta, cada 6 h y al volver a ella: si hay otra versión publicada, ventana
 *   "Actualización disponible" con Reiniciar ahora / Más tarde (nunca en mitad de un vídeo).
 */
var Updates = (function () {
  'use strict';
  var EVERY = 6 * 3600000;
  var lastCheck = 0, pending = null, postponed = false;

  function info() { return window.IxBuild || { build: 0 }; }

  function start() {
    var b = info();
    var last = Store.get('lastBuild', 0);
    if (b.build && last && b.build > last) {
      UI.toast('IxTV se ha actualizado' + (b.version ? ' a la versión ' + b.version : '') + (b.notes ? ': ' + b.notes : ''), 6000);
    }
    if (b.build) Store.set('lastBuild', b.build);
    if (!b.base) return; // pruebas en el Mac: sin avisos (la versión web publicada sí los tiene)
    setInterval(check, 30 * 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    document.addEventListener('webkitvisibilitychange', function () { if (!document.webkitHidden) check(); });
  }

  function check(force) {
    var b = info();
    if (!b.base) return;
    if (pending) { prompt(); return; }
    if (!force && Date.now() - lastCheck < EVERY) return;
    lastCheck = Date.now();
    var xhr = new XMLHttpRequest();
    xhr.open('GET', b.base + 'version.json?t=' + Date.now(), true);
    xhr.timeout = 8000;
    xhr.onload = function () {
      var v = null;
      try { v = JSON.parse(xhr.responseText); } catch (e) { return; }
      if (xhr.status === 200 && v && Number(v.build) > b.build) { pending = v; prompt(); }
    };
    xhr.send();
  }

  function prompt() {
    if (!pending || postponed) return;
    // No se interrumpe un vídeo ni otro diálogo: se vuelve a intentar al rato.
    if ((window.Playback && Playback.active()) || UI.modalOpen()) { setTimeout(prompt, 60000); return; }
    UI.choose('Actualización disponible' + (pending.version ? ' · versión ' + pending.version : ''), [
      { label: 'Reiniciar ahora', action: function () { location.reload(); } },
      { label: 'Más tarde', action: function () { postponed = true; } }
    ], pending.notes || 'La app se reinicia en unos segundos con las novedades.');
  }

  return { start: start, check: check };
})();
