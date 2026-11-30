/*
 * Ratón y teclado del PC (solo en el navegador; en la tele no hace nada).
 *
 *   Clic                  = OK sobre lo que hay debajo (pestañas, carteles, botones, ajustes…)
 *   Botón derecho         = mantener OK (favoritos, otras versiones del canal)
 *   Rueda                 = desplazar la página, las filas (con Mayús o el trackpad) y los canales de la guía
 *   Botón "‹" de arriba   = Atrás (también Esc o Retroceso)
 *   Reproductor: mover el ratón enseña los controles, clic = pausa (en directo, enseña/oculta),
 *   doble clic o F = pantalla completa, clic en la barra = saltar a ese punto, rueda en directo = canal.
 */
var Mouse = (function () {
  'use strict';
  var on = false, idleTimer = null, lastMove = 0, lastX = -1, lastY = -1, wheelAt = 0;
  var activeAtClick = false;

  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }
  function scale() { var r = document.getElementById('root'); return (r && r.getBoundingClientRect().width / 1920) || 1; }
  function focusable(el) {
    var f = closest(el, '.focusable');
    return f && !f.classList.contains('disabled') ? f : null;
  }

  function fullscreen() {
    var d = document, e = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else (e.requestFullscreen || e.webkitRequestFullscreen).call(e);
    } catch (err) { /* el navegador no lo permite */ }
  }

  /** Lo mismo que pulsar OK sobre [el]. */
  function activate(el, e) {
    if (el._onPointer) { el._onPointer(e, 'click'); return; }
    if (el.tagName === 'INPUT') { Nav.focus(el); el.focus(); return; }
    if (el.id === 'osd-bar') { var r = el.getBoundingClientRect(); Playback.seekAt((e.clientX - r.left) / r.width); return; }
    // Las pestañas se abren solas al recibir el foco: con el clic basta su acción.
    if (!el.hasAttribute('data-tab')) Nav.focus(el);
    if (el._action) el._action();
  }

  function onClick(e) {
    if (e.button !== 0) return;
    var t = e.target;
    activeAtClick = Playback.active();
    if (closest(t, '#pc-back')) { App.back(); return; }
    if (closest(t, '#pc-full')) { fullscreen(); return; }
    var modal = UI.modalOpen();
    // Clic fuera de un diálogo = cerrarlo.
    if (modal && !closest(t, '#modal .box')) { UI.closeModal(); return; }
    var el = focusable(t);
    if (Playback.active() && !modal) {
      if (el && (closest(el, '#player-ui') || closest(el, '#channel-panel'))) { activate(el, e); Playback.poke(); return; }
      Playback.pointerClick();
      return;
    }
    if (el) activate(el, e);
  }

  function onDblClick(e) {
    if (Playback.active() && activeAtClick && !UI.modalOpen() && !focusable(e.target)) fullscreen();
  }

  function onContext(e) {
    var el = focusable(e.target);
    if (!el || Playback.active()) return;
    if (el._onPointer) { e.preventDefault(); el._onPointer(e, 'context'); return; }
    if (el._long) { e.preventDefault(); Nav.focus(el); el._long(); }
  }

  function onWheel(e) {
    var t = e.target, dy = e.deltaY, dx = e.deltaX;
    if (e.deltaMode === 1) { dy *= 40; dx *= 40; }       // Firefox: líneas
    var steps = function (fn) {                           // canales de uno en uno
      var now = Date.now();
      if (now - wheelAt < 90 || Math.abs(dy) < 4) return;
      wheelAt = now; fn(dy > 0 ? 1 : -1);
    };
    if (Playback.active() && !UI.modalOpen()) {
      e.preventDefault();
      if (closest(t, '#channel-panel')) { var cp = document.getElementById('cp-list'); cp.scrollTop += dy / scale(); return; }
      steps(function (d) { Playback.wheel(d); });
      return;
    }
    var grid = closest(t, '.g-grid');
    if (grid && grid._onPointer) { e.preventDefault(); steps(function () { grid._onPointer(e, 'wheel'); }); return; }
    var row = closest(t, '.hscroll');
    if (row && (e.shiftKey || Math.abs(dx) > Math.abs(dy))) {
      e.preventDefault();
      row.scrollLeft += (Math.abs(dx) > Math.abs(dy) ? dx : dy) / scale();
      if (UI.loadImages) UI.loadImages(row);
      return;
    }
    var page = closest(t, '.vscroll') || closest(t, '#modal');
    if (page) {
      e.preventDefault();
      page.scrollTop += dy / scale();
      if (page._onscroll) page._onscroll();
      if (UI.loadImages) UI.loadImages(page);
    }
  }

  function onMove(e) {
    if (Math.abs(e.clientX - lastX) < 3 && Math.abs(e.clientY - lastY) < 3) return;
    lastX = e.clientX; lastY = e.clientY;
    var b = document.body;
    b.classList.add('mouse');
    b.classList.remove('cursor-idle');
    clearTimeout(idleTimer);
    if (Playback.active()) {
      var now = Date.now();
      if (now - lastMove > 250) { lastMove = now; Playback.pointerMove(); }
      // Viendo algo, el puntero se esconde a los 3 s sin moverlo.
      idleTimer = setTimeout(function () { if (Playback.active()) b.classList.add('cursor-idle'); }, 3000);
    }
  }

  function onKey(e) {
    var typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (!typing && e.keyCode === 70 && !e.ctrlKey && !e.metaKey) fullscreen(); // F
  }

  /** Botones que solo existen en el PC: Atrás y pantalla completa (en la barra de arriba). */
  function addButtons() {
    var bar = document.getElementById('topbar');
    if (!bar || document.getElementById('pc-back')) return;
    var back = UI.h('<div id="pc-back" title="Atrás (Esc)"><svg viewBox="0 0 24 24"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg></div>');
    bar.insertBefore(back, bar.firstChild);
    var tools = bar.querySelector('.tools');
    if (tools) tools.appendChild(UI.h('<div class="icon-btn" id="pc-full" title="Pantalla completa (F)"><svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg></div>'));
  }

  function init() {
    if (on || !Platform.isBrowser) return;
    on = true;
    addButtons();
    document.addEventListener('click', onClick);
    document.addEventListener('dblclick', onDblClick);
    document.addEventListener('contextmenu', onContext);
    document.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('mousemove', onMove);
    document.addEventListener('keydown', onKey);
  }

  return { init: init, fullscreen: fullscreen };
})();
