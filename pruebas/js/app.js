/* Arranque, pestañas, historial de pantallas (Atrás) y teclas del mando. */
var App = (function () {
  'use strict';
  var stack = [];          // [{ name, params, focusKey }]
  var screenEl, topbar;
  var enterDown = 0, longFired = false;
  var warmTimer = null, lateToast = false;

  // Al bajar por la pantalla, el fondo del destacado se va apagando (a ~600 px queda casi oculto).
  (function () {
    var scr = document.getElementById('screen'), bd = document.getElementById('backdrop'), appEl = document.getElementById('app'), raf = 0;
    if (!scr || !bd) return;
    scr.addEventListener('scroll', function () {
      if (raf) return;
      raf = (window.requestAnimationFrame || setTimeout)(function () {
        raf = 0;
        var dim = appEl.classList.contains('focus-mode') ? 0.9 : Math.max(0.18, 1 - scr.scrollTop / 650);
        bd.style.setProperty('--bd-dim', dim.toFixed(2));
        appEl.classList.toggle('scrolled', scr.scrollTop > 30);
      });
    });
  })();

  // Una lista lenta ha terminado de llegar después de pintar la pantalla.
  Api.onLate = function () {
    if (Playback.active() || UI.modalOpen() || !stack.length) return;
    var cur = Nav.current();
    if (stack.length === 1 && (!cur || topbar.contains(cur))) { refresh(); return; }
    if (!lateToast) { lateToast = true; UI.toast('Ha llegado más contenido. Vuelve a abrir la pestaña para verlo.', 5000); }
  };

  var TABS = { home: 'home', live: 'live', guide: 'guide', movies: 'vod', series: 'vod', search: 'search', settings: 'settings' };

  function init() {
    Platform.init();
    Player.init();
    if (window.Mouse) Mouse.init();
    screenEl = document.getElementById('screen');
    topbar = document.getElementById('topbar');
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
    profileButton();
    topClock();
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (el) {
      UI.act(el, function () { tab(el.getAttribute('data-tab')); });
      // Al pasar por una pestaña con el mando se abre directamente (como en la app de Android TV).
      el.addEventListener('navfocus', function () {
        var t = el.getAttribute('data-tab');
        if ((t === 'home' || t === 'live' || t === 'guide' || t === 'movies' || t === 'series') && currentTab() !== t) tab(t, true);
      });
    });
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);

    var acc = Store.account();
    if (acc) { Api.setAccount(acc); home(); if (acc.ixtv) Ixtv.check(); } else loginScreen();
  }

  /** En un navegador (para probar en el Mac) se escala el lienzo de 1920×1080 a la ventana.
   *  En el iPad (html.touch, ver loader.js) el lienzo se alarga hasta la forma de la pantalla, para
   *  que la app la ocupe entera sin bandas negras ni partes cortadas. */
  var tallStyle = null;
  /**
   * Botón con el avatar del perfil de sincronización en la barra de arriba (solo con cuenta IxTV):
   * enseña qué perfil usa este aparato y, al pulsarlo, deja cambiarlo.
   */
  /** Reloj fijo en la barra superior (todas las secciones): hora grande y día debajo. */
  function topClock() {
    var tools = topbar && topbar.querySelector('.tools');
    if (!tools) return;
    var DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    var el = UI.h('<div class="tb-clock"><b></b><span></span></div>');
    topbar.insertBefore(el, tools);
    var t = el.querySelector('b'), d = el.querySelector('span');
    function draw() {
      var now = new Date();
      t.textContent = Titles.hhmm(now.getTime());
      d.textContent = DAYS[now.getDay()] + ', ' + now.getDate() + ' ' + MONTHS[now.getMonth()];
    }
    draw();
    // Se ajusta al cambio de minuto y luego cada minuto.
    setTimeout(function () { draw(); setInterval(draw, 60000); }, 60000 - Date.now() % 60000 + 200);
  }

  function profileButton() {
    var tools = topbar && topbar.querySelector('.tools');
    if (!tools || !window.Sync || !Sync.avatarHtml) return;
    var btn = UI.h('<div class="icon-btn prof-btn focusable" id="tb-profile" title="Perfil de este aparato"></div>');
    tools.insertBefore(btn, tools.firstChild);
    function draw() {
      var acc = Store.account();
      btn.classList.toggle('hidden', !(acc && acc.ixtv));
      var p = Sync.profile();
      btn.innerHTML = Sync.avatarHtml();
      btn.title = p ? 'Perfil: ' + p : p === '' ? 'Sin sincronizar' : 'Elegir perfil';
    }
    UI.act(btn, function () { Sync.choose(false); });
    window.addEventListener('ixtv-profile', draw);
    draw();
    btn._redraw = draw;
  }

  function fit() {
    if (!Platform.isBrowser) return;
    var de = document.documentElement, touch = / touch/.test(de.className), vv = window.visualViewport;
    // En el iPad se mide lo que de verdad se ve (innerWidth crece con el lienzo).
    var W = touch ? de.clientWidth : window.innerWidth, H = touch ? de.clientHeight : window.innerHeight;
    if (touch && vv && vv.scale <= 1.01) { W = Math.min(W, Math.round(vv.width)) || W; H = Math.min(H, Math.round(vv.height)) || H; }
    var CH = 1080;
    if (touch && W > 0 && H > 0) CH = Math.max(1080, Math.min(2800, Math.round(1920 * H / W)));
    if (CH !== (window.ixtvH || 1080)) setCanvasHeight(CH);
    var s = Math.min(W / 1920, H / CH);
    var root = document.getElementById('root');
    // Centrado, con bandas negras si la ventana no tiene la forma del lienzo.
    var x = Math.round((W - 1920 * s) / 2), y = Math.round((H - CH * s) / 2);
    root.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
  }
  /** Alto del lienzo (1080 en la tele y el Mac; más en el iPad). */
  function setCanvasHeight(h) {
    window.ixtvH = h;
    if (!tallStyle) { tallStyle = document.createElement('style'); document.head.appendChild(tallStyle); }
    tallStyle.textContent = h === 1080 ? '' :
      // #video/#av no: su tamaño lo pone el reproductor (pantalla completa o la vista previa de la guía);
      // forzarlo aquí estiraba la vista previa y quedaba escondida (en negro) en el iPad.
      '#root,#app,#backdrop,#osd,#modal,.login2,.login,#screen.full{height:' + h + 'px!important}' +
      '#screen{height:' + (h - 120) + 'px}' +
      // Subtítulos dentro de la imagen (el vídeo 16:9 queda centrado, con franjas arriba y abajo).
      '#subs{bottom:' + (Math.round((h - 1080) / 2) + 90) + 'px}';
    if (window.Player && Player.refit) Player.refit();
  }

  function currentTab() { var top = stack[0]; return top ? top.tab : null; }

  function loginScreen(msg) {
    stack = [];
    topbar.classList.add('hidden-bar');
    screenEl.classList.add('full');
    render({ name: 'login', params: { msg: msg || '' } });
  }

  function home() {
    topbar.classList.remove('hidden-bar');
    screenEl.classList.remove('full');
    tab(window.Screens && Screens.home ? 'home' : 'live');
    // Catálogo completo por detrás (y renovar lo guardado si es viejo).
    clearTimeout(warmTimer);
    warmTimer = setTimeout(Api.warm, 3000);
  }

  /** Cambia de pestaña (vacía el historial). Con [keepFocus], el foco se queda en la barra. */
  function tab(t, keepFocus) {
    var name = TABS[t];
    // TV = guía en rejilla; la pantalla de tarjetas queda como opción en Ajustes ("Vista de TV").
    if (t === 'live' && Store.get('tvView', 'guide') !== 'cards') name = 'guide';
    var entry = { name: name, params: { kind: t === 'series' ? 'series' : 'movies' }, tab: t };
    stack = [entry];
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (el) {
      el.classList.toggle('active', el.getAttribute('data-tab') === t);
    });
    var tabEl = document.querySelector('[data-tab="' + t + '"]');
    if (keepFocus) { render(entry, Nav.current()); return; }
    var target = render(entry, null, null, true);
    Nav.focus(target || tabEl);
  }

  function go(name, params) {
    var cur = Nav.current();
    if (stack.length) stack[stack.length - 1].focusKey = cur && cur.getAttribute('data-key');
    var entry = { name: name, params: params || {}, tab: currentTab() };
    stack.push(entry);
    render(entry);
  }

  function back() {
    if (UI.modalOpen()) { UI.closeModal(); return; }
    if (stack.length > 1) {
      stack.pop();
      var prev = stack[stack.length - 1];
      render(prev, null, prev.focusKey);
      return;
    }
    // En una pestaña: primero subir a la barra; desde la barra, salir.
    var cur = Nav.current();
    if (cur && !topbar.contains(cur) && stack.length) { Nav.focus(document.querySelector('[data-tab="' + currentTab() + '"]')); screenEl.scrollTop = 0; return; }
    if (Platform.isBrowser) return; // en el PC no se "sale": se cierra la pestaña
    UI.choose('¿Salir de IxTV Player?', [{ label: 'Salir', action: Platform.exit }]);
  }

  function refresh() { var e = stack[stack.length - 1]; if (e) render(e, Nav.current(), null); }

  /** Pinta la pantalla. Con [noFocus] solo devuelve el elemento que debería recibir el foco. */
  function render(entry, keepFocusEl, focusKey, noFocus) {
    // La pantalla anterior puede tener algo que parar (la vista previa de la guía).
    if (screenEl._cleanup) { try { screenEl._cleanup(); } catch (e) { /* nada */ } screenEl._cleanup = null; }
    screenEl.innerHTML = '';
    document.getElementById('backdrop').style.setProperty('--bd-dim', '1');
    document.getElementById('app').classList.remove('scrolled');
    screenEl.scrollTop = 0;
    document.body.classList.toggle('can-back', stack.length > 1); // botón "‹" del PC
    screenEl._onscroll = null;
    screenEl._focusTop = 0;
    document.getElementById('app').classList.remove('focus-mode');
    var fn = Screens[entry.name];
    var target = null;
    try { target = fn ? fn(screenEl, entry.params) : null; } catch (e) {
      // Un fallo en una pantalla se enseña en vez de dejarla en blanco.
      screenEl.innerHTML = '<div class="empty"><h2>Algo ha fallado en esta pantalla</h2><p>' + Titles.esc(String(e && e.message || e)) + '</p></div>';
    }
    if (noFocus) return target;
    if (keepFocusEl) { Nav.focus(keepFocusEl); return; }
    if (focusKey) {
      // Volver: el foco al mismo elemento (si la fila ya está cargada) o al principio.
      var tries = 0;
      var find = function () {
        var el = screenEl.querySelector('[data-key="' + focusKey + '"]');
        if (el) { Nav.focus(el); return; }
        if (++tries < 15) setTimeout(find, 200);
      };
      Nav.focus(target || Nav.first(screenEl) || document.querySelector('[data-tab="' + currentTab() + '"]'));
      find();
      return;
    }
    Nav.focus(target || Nav.first(screenEl) || document.querySelector('[data-tab="' + currentTab() + '"]'));
  }

  /** Al cerrar el reproductor: el foco vuelve a donde estaba. */
  function afterPlayback(el) {
    var cur = el && document.body.contains(el) ? el : null;
    if (cur) Nav.focus(cur); else render(stack[stack.length - 1] || { name: 'live', params: {} });
  }

  // ---------------------------------------------------------------- teclas

  function onKeyDown(e) {
    var k = e.keyCode, P = Platform;
    if (window.Mouse && Mouse.swallowOk(e)) { e.preventDefault(); return; }   // lo hace el clic del puntero
    if (Playback.active() && !UI.modalOpen()) { if (Playback.key(e)) e.preventDefault(); return; }

    var cur = Nav.current();
    var typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    // Teclado de la tele: "Hecho" (65376) o "Cancelar" (65385).
    if (typing && (k === 65376 || k === 65385)) {
      var inp = document.activeElement;
      inp.blur();
      if (k === 65376 && inp._submit) inp._submit();
      e.preventDefault();
      return;
    }
    if (typing && (P.is(k, 'LEFT') || P.is(k, 'RIGHT') || k === 8)) return; // mover el cursor / borrar
    if (typing && P.is(k, 'ENTER')) {
      var input = document.activeElement;
      input.blur();
      if (input._submit) input._submit();
      e.preventDefault();
      return;
    }

    // Un elemento puede manejar sus propias teclas (la rejilla de la guía).
    if (!typing && cur && cur._onKey && !UI.modalOpen() && cur._onKey(e)) { e.preventDefault(); return; }
    if (P.is(k, 'BACK')) { e.preventDefault(); if (typing) { document.activeElement.blur(); return; } back(); return; }
    if (P.is(k, 'LEFT')) { e.preventDefault(); Nav.move('left'); return; }
    if (P.is(k, 'RIGHT')) { e.preventDefault(); Nav.move('right'); return; }
    if (P.is(k, 'UP')) { e.preventDefault(); if (typing) document.activeElement.blur(); Nav.move('up'); return; }
    if (P.is(k, 'DOWN')) { e.preventDefault(); if (typing) document.activeElement.blur(); Nav.move('down'); return; }
    if (P.is(k, 'ENTER')) {
      e.preventDefault();
      if (!enterDown) { enterDown = Date.now(); longFired = false; return; }
      // Mantener OK pulsado = opciones (favoritos…).
      if (!longFired && Date.now() - enterDown > 700 && cur && cur._long) { longFired = true; cur._long(); }
    }
  }

  function onKeyUp(e) {
    if (!Platform.is(e.keyCode, 'ENTER')) return;
    if (window.Mouse && Mouse.swallowOk(e)) { enterDown = 0; return; }
    if (Playback.active() && !UI.modalOpen()) { enterDown = 0; Playback.keyUp(e); return; }
    var wasLong = longFired, wasDown = enterDown;
    enterDown = 0; longFired = false;
    // Sin keydown previo (p. ej. el OK que abrió este diálogo desde el reproductor) no se hace nada.
    if (wasLong || !wasDown) return;
    var cur = Nav.current();
    if (!cur) return;
    if (cur.tagName === 'INPUT') { cur.focus(); return; } // abre el teclado de la tele
    if (cur._action) cur._action();
  }

  return { init: init, go: go, back: back, tab: tab, home: home, loginScreen: loginScreen, refresh: refresh, afterPlayback: afterPlayback };
})();

// Los scripts los carga loader.js: puede que la página ya haya terminado de cargar.
(function boot() {
  function go() { App.init(); if (window.Updates) Updates.start(); }
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();
