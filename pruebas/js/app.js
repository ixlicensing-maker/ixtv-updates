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
    homeTab();
    downloadsTool();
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
  /**
   * Pestaña «Inicio»: las teles y el ordenador que se actualizan solos no reciben un index.html nuevo
   * (solo los js/css), así que si no está en la barra se añade aquí, la primera.
   */
  function homeTab() {
    if (!window.Screens || !Screens.home || !topbar || topbar.querySelector('[data-tab="home"]')) return;
    var tabs = topbar.querySelector('.tabs');
    if (!tabs) return;
    var t = UI.h('<div class="tab focusable" data-tab="home">Inicio</div>');
    tabs.insertBefore(t, tabs.firstChild);
  }

  /** Ordenador: botón de Descargas arriba (con cuántas se están bajando). */
  function downloadsTool() {
    if (!window.Downloads || !Downloads.managed() || !topbar || topbar.querySelector('#tb-downloads')) return;
    var tools = topbar.querySelector('.tools');
    if (!tools) return;
    var b = UI.h('<div class="icon-btn focusable" id="tb-downloads" title="Descargas"><svg viewBox="0 0 24 24"><path d="M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z"/></svg><i class="tb-badge hidden"></i></div>');
    UI.act(b, function () { go('downloads'); });
    var search = tools.querySelector('[data-tab="search"]');
    tools.insertBefore(b, search || tools.firstChild);
    var badge = b.querySelector('.tb-badge');
    // Mientras baja algo: el porcentaje encima del icono (y la flecha se mueve).
    function draw() { var t = Downloads.badgeText(); badge.textContent = t; badge.classList.toggle('hidden', !t); b.classList.toggle('busy', !!t); }
    Downloads.all().then(draw);
    Downloads.onChange(draw);
  }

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
    dropAll();
    topbar.classList.add('hidden-bar');
    screenEl.classList.add('full');
    render({ name: 'login', params: { msg: msg || '' } });
  }

  function home() {
    dropAll();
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

  /** Cambia la pantalla de arriba por otra (sin dejar la anterior en el historial). */
  function replace(name, params) {
    if (stack.length < 2) { go(name, params); return; }
    var entry = { name: name, params: params || {}, tab: currentTab() };
    stack[stack.length - 1] = entry;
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

  function refresh() {
    var e = stack[stack.length - 1];
    if (!e) return;
    // Se rehace de verdad: la pestaña visible no se aparta.
    if (shownKey) { if (screenEl._cleanup) { try { screenEl._cleanup(); } catch (x) { /* nada */ } } screenEl._cleanup = null; shownKey = null; }
    render(e, Nav.current(), null, false, true);
  }

  // ---------------------------------------------------------------- pestañas guardadas
  // Inicio, TV, Películas y Series no se rehacen al cambiar de sección: la pantalla se aparta
  // (oculta, con su scroll, foco y fondo) y vuelve tal cual. Se rehacen si cambia lo del cliente
  // (Continuar viendo, favoritos, perfil), al pasar 30 min, con «refresh» o al abrir Ajustes.
  var KEEP = { home: 1, guide: 1, vod: 1 };
  var kept = {};            // tab → { holder, props, at, sig }
  var shownKey = null;      // pestaña guardable que está ahora en pantalla
  var parking = null, shownSig = '';

  function keepKey(entry) { return entry && KEEP[entry.name] && stack.length && stack[0] === entry ? entry.tab : null; }

  /** Lo del cliente que cambia lo que enseñan las pestañas. */
  function contentSig() {
    try {
      var c = Store.continueWatching('movie').concat(Store.continueWatching('episode'));
      var f = ['live', 'movie', 'series'].map(function (k) { return Store.favorites(k).length; }).join(',');
      return [c.length, c.length ? c[0].item.id + ':' + (c[0].t || 0) : '', f, window.Sync && Sync.profile ? Sync.profile() : '',
        Parental.unlocked() ? 1 : 0, window.Downloads ? Downloads.count() : 0].join('|');
    } catch (e) { return ''; }
  }

  function parkCurrent() {
    if (!shownKey) return false;
    if (!parking) { parking = document.createElement('div'); parking.id = 'parked'; parking.style.display = 'none'; document.body.appendChild(parking); }
    var appEl = document.getElementById('app'), bd = document.getElementById('backdrop'), img = bd.querySelector('.bdimg');
    var cur = Nav.current();
    var rec = {
      holder: document.createElement('div'), at: Date.now(), sig: shownSig,
      props: { _cleanup: screenEl._cleanup, _onscroll: screenEl._onscroll, _focusTop: screenEl._focusTop, _pause: screenEl._pause, _resume: screenEl._resume },
      scroll: screenEl.scrollTop, focus: cur && screenEl.contains(cur) ? cur : null,
      appClass: ['home-mode', 'guide-mode', 'focus-mode', 'scrolled'].filter(function (c) { return appEl.classList.contains(c); }),
      bdImg: img ? img.style.backgroundImage : '', bdOp: img ? img.style.opacity : '0', bdDim: bd.style.getPropertyValue('--bd-dim')
    };
    if (rec.props._pause) { try { rec.props._pause(); } catch (e) { /* nada */ } }
    while (screenEl.firstChild) rec.holder.appendChild(screenEl.firstChild);
    parking.appendChild(rec.holder);
    kept[shownKey] = rec;
    ['home-mode', 'guide-mode', 'focus-mode', 'scrolled'].forEach(function (c) { appEl.classList.remove(c); });
    screenEl._cleanup = null;
    shownKey = null;
    return true;
  }

  function drop(key) {
    var rec = kept[key];
    if (!rec) return;
    delete kept[key];
    if (rec.props._cleanup) { try { rec.props._cleanup(); } catch (e) { /* nada */ } }
    if (rec.holder.parentNode) rec.holder.parentNode.removeChild(rec.holder);
  }
  function dropAll() { Object.keys(kept).forEach(drop); }

  /** Vuelve a poner una pestaña guardada. Devuelve el elemento que tenía el foco (o null). */
  function unpark(key) {
    var rec = kept[key];
    delete kept[key];
    var appEl = document.getElementById('app'), bd = document.getElementById('backdrop');
    while (rec.holder.firstChild) screenEl.appendChild(rec.holder.firstChild);
    if (rec.holder.parentNode) rec.holder.parentNode.removeChild(rec.holder);
    Object.keys(rec.props).forEach(function (k) { screenEl[k] = rec.props[k]; });
    rec.appClass.forEach(function (c) { appEl.classList.add(c); });
    var img = bd.querySelector('.bdimg');
    if (rec.bdImg) {
      if (!img) { img = UI.h('<div class="bdimg"></div>'); bd.appendChild(img); }
      img.style.backgroundImage = rec.bdImg; img.style.opacity = rec.bdOp;
    } else if (img) img.style.opacity = 0;
    bd.style.setProperty('--bd-dim', rec.bdDim || '1');
    screenEl.scrollTop = rec.scroll;
    shownKey = key; shownSig = rec.sig;
    if (screenEl._resume) { try { screenEl._resume(); } catch (e) { /* nada */ } }
    return rec.focus && screenEl.contains(rec.focus) ? rec.focus : null;
  }

  /** ¿[el] está en la pantalla visible (no en una pestaña apartada)? */
  function shown(el) { return !!(el && screenEl && screenEl.contains(el)); }


  /** Pinta la pantalla. Con [noFocus] solo devuelve el elemento que debería recibir el foco. */
  function render(entry, keepFocusEl, focusKey, noFocus, rebuild) {
    // La pantalla anterior se aparta si es una pestaña guardable; si no, se para (vista previa…).
    if (!parkCurrent() && screenEl._cleanup) { try { screenEl._cleanup(); } catch (e) { /* nada */ } }
    screenEl._cleanup = null; screenEl._pause = null; screenEl._resume = null;
    screenEl.innerHTML = '';
    if (entry.name === 'settings' || entry.name === 'login') dropAll();
    var key = keepKey(entry);
    if (key && kept[key] && (rebuild || Date.now() - kept[key].at > 30 * 60000 || kept[key].sig !== contentSig())) drop(key);
    if (key && kept[key]) {
      document.body.classList.toggle('can-back', stack.length > 1);
      var back = unpark(key), el = null;
      if (focusKey) el = screenEl.querySelector('[data-key="' + focusKey + '"]');
      var want = el || back || Nav.first(screenEl);
      if (noFocus) return want;
      if (keepFocusEl) { Nav.focus(keepFocusEl); return; }
      Nav.focus(want || document.querySelector('[data-tab="' + currentTab() + '"]'));
      return;
    }
    shownKey = key; shownSig = key ? contentSig() : '';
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
    var cur = shown(el) ? el : null;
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

  return { init: init, go: go, replace: replace, back: back, tab: tab, home: home, loginScreen: loginScreen, refresh: refresh, afterPlayback: afterPlayback, shown: shown };
})();

// Los scripts los carga loader.js: puede que la página ya haya terminado de cargar.
(function boot() {
  function go() { App.init(); if (window.Updates) Updates.start(); }
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();
