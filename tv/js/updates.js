/*
 * Avisos de actualización en Samsung / LG (ver loader.js).
 * - Al abrir una versión nueva por primera vez: "IxTV se ha actualizado".
 * - Con la app abierta, cada 6 h y al volver a ella: si hay otra versión publicada, ventana
 *   "Actualización disponible" con Reiniciar ahora / Más tarde (nunca en mitad de un vídeo).
 */
var Updates = (function () {
  'use strict';
  // Las teles Samsung casi nunca cierran la app (se queda en segundo plano días): se mira cada
  // 30 minutos y al volver a ella, no cada 6 horas.
  var EVERY = 30 * 60000;
  var lastCheck = 0, pending = null, postponedUntil = 0;

  function info() { return window.IxBuild || { build: 0 }; }

  function start() {
    var b = info();
    var last = Store.get('lastBuild', 0);
    if (b.build && last && b.build > last) {
      UI.toast('IxTV se ha actualizado' + (b.version ? ' a la versión ' + b.version : '') + (b.notes ? ': ' + b.notes : ''), 6000);
    }
    if (b.build) Store.set('lastBuild', b.build);
    // Por qué no se cargó la versión de internet la última vez (lo ve el administrador en "Errores de las apps").
    try {
      var n = JSON.parse(localStorage.getItem('ixtv.loaderNote') || 'null');
      if (n && n.r && window.Report && Date.now() - n.t < 86400000) Report.add('js', 'Actualización: ' + n.r, null, { screen: 'arranque' });
      localStorage.removeItem('ixtv.loaderNote');
    } catch (e) { /* nada */ }
    if (!b.base) return; // pruebas en el Mac: sin avisos (la versión web publicada sí los tiene)
    setInterval(check, 30 * 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    document.addEventListener('webkitvisibilitychange', function () { if (!document.webkitHidden) check(); });
  }

  /**
   * manual = botón "Buscar actualizaciones" de Ajustes: siempre pregunta y dice el resultado
   * (aunque el cliente hubiera pulsado "Más tarde").
   */
  function check(force, manual) {
    var b = info();
    if (!b.base) { if (manual) UI.toast('Esta versión no se actualiza sola'); return; }
    if (manual) postponedUntil = 0;
    if (pending) { prompt(); return; }
    if (!force && Date.now() - lastCheck < EVERY) return;
    lastCheck = Date.now();
    var xhr = new XMLHttpRequest();
    xhr.open('GET', b.base + 'version.json?t=' + Date.now(), true);
    xhr.timeout = 8000;
    xhr.onload = function () {
      var v = null;
      try { v = JSON.parse(xhr.responseText); } catch (e) { if (manual) UI.toast('No se pudo comprobar. Inténtalo en un rato.'); return; }
      if (xhr.status === 200 && v && Number(v.build) > b.build) { pending = v; prompt(); }
      else if (manual) UI.toast(xhr.status === 200 ? 'Ya tienes la última versión (' + b.build + ')' : 'No se pudo comprobar. Inténtalo en un rato.', 4000);
    };
    if (manual) {
      xhr.onerror = xhr.ontimeout = function () { UI.toast('Sin conexión con el servidor de actualizaciones. Revisa internet.', 4000); };
      UI.toast('Buscando actualizaciones…', 2000);
    }
    xhr.send();
  }

  var forcing = false;
  function prompt() {
    if (!pending) return;
    if (pending.mandatory) { forced(); return; }
    if (Date.now() < postponedUntil) return;
    // No se interrumpe un vídeo ni otro diálogo: se vuelve a intentar al rato.
    if ((window.Playback && Playback.active()) || UI.modalOpen()) { setTimeout(prompt, 60000); return; }
    UI.choose('Actualización disponible' + (pending.version ? ' · versión ' + pending.version : ''), [
      { label: 'Reiniciar ahora', action: function () { location.reload(); } },
      { label: 'Más tarde', action: function () { postponedUntil = Date.now() + 3 * 3600000; setTimeout(prompt, 3 * 3600000 + 1000); } }
    ], pending.notes || 'La app se reinicia en unos segundos con las novedades.');
  }

  /**
   * Actualización obligatoria (publicar_tv.sh --obligatoria): se reinicia sola en 15 segundos, sin
   * "Más tarde". Si el cliente está viendo algo, espera a que salga del vídeo.
   */
  function forced() {
    if (forcing) return;
    if (window.Playback && Playback.active()) { setTimeout(prompt, 30000); return; }
    forcing = true;
    if (UI.modalOpen() && UI.closeModal) UI.closeModal();
    UI.choose('Actualización importante' + (pending.version ? ' · versión ' + pending.version : ''), [
      { label: 'Reiniciar ahora', action: function () { location.reload(); } }
    ], (pending.notes ? pending.notes + '. ' : '') + 'IxTV se reiniciará sola en 15 segundos.');
    setTimeout(function () { location.reload(); }, 15000);
  }

  return { start: start, check: check, build: function () { return info().build || 0; } };
})();
