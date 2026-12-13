/*
 * IxTV Player para iPhone y móviles (web instalable en la pantalla de inicio).
 * Usa el mismo código de listas y cuenta IxTV que la app de las teles (api.js, store.js…);
 * aquí solo va la interfaz táctil y el reproductor del propio iPhone (vídeo de Safari).
 */
(function () {
  'use strict';
  // iPhone con muesca o isla: en Safari (fuera de la pantalla de inicio) las ventanas que tapan toda
  // la pantalla quedan por debajo de la hora y la batería y el sistema no siempre da el margen
  // (safe-area-inset-top = 0). Entonces se reserva el hueco a mano para que «Atrás» se pueda pulsar.
  (function () {
    try {
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden';
      document.documentElement.appendChild(probe);
      var inset = probe.getBoundingClientRect().height;
      probe.parentNode.removeChild(probe);
      var ios = /iPhone|iPod/.test(navigator.userAgent);
      if (ios && inset < 20 && Math.max(screen.width, screen.height) >= 812) document.documentElement.style.setProperty('--top-fixed', '54px');
    } catch (e) { /* nada */ }
  })();
  var M = document.getElementById('m');
  var esc = Titles.esc, clean = Titles.clean;
  var IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var PAGE = 60;

  // ---------------------------------------------------------------- piezas que espera api.js (Ixtv.check)
  // Ventana de opciones (desde abajo, como las del iPhone).
  function choose(title, opts, msg) {
    var old = document.querySelector('.chooser');
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'chooser';
    el.innerHTML = '<div class="ch-card"><b class="ch-t"></b><p class="ch-m"></p><div class="ch-opts"></div><button class="ch-x">Cancelar</button></div>';
    el.querySelector('.ch-t').textContent = title || '';
    var m = el.querySelector('.ch-m');
    if (msg) m.textContent = msg; else m.parentNode.removeChild(m);
    var close = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    (opts || []).forEach(function (o) {
      var b = document.createElement('button');
      b.textContent = o.label;
      b.addEventListener('click', function () { close(); if (o.action) o.action(); });
      el.querySelector('.ch-opts').appendChild(b);
    });
    el.querySelector('.ch-x').addEventListener('click', close);
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    document.body.appendChild(el);
  }
  // Perfiles de sincronización (Sync.choose): avatares, «Otro nombre» y «No sincronizar este aparato».
  function profilesSheet(m0) {
    var old = document.querySelector('.chooser');
    if (old) old.parentNode.removeChild(old);
    function svg(path) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
    }
    var off = m0.current === '';
    var el = document.createElement('div');
    el.className = 'chooser pfm-wrap';
    el.innerHTML = '<div class="pfm"><i class="pfm-grab"></i>' +
      '<div class="pfm-chip">' + svg(m0.icons.cloud) + 'Sincronizar' + (m0.devices ? '<span>' + svg(m0.icons.devices) + esc(m0.devices) + '</span>' : ' entre aparatos') + '</div>' +
      '<h2>' + (m0.first ? '¿Quién usa este aparato?' : 'Perfil de este aparato') + '</h2>' +
      '<p class="pfm-sub">Tus favoritos y «Continuar viendo» te siguen en todos los aparatos con tu mismo perfil.</p>' +
      '<div class="pfm-grid"></div>' +
      '<form class="pfm-new hidden"><input class="field" maxlength="24" placeholder="Nombre (por ejemplo, Ana)" autocomplete="off"><button class="btn">Crear</button></form>' +
      (m0.edit || m0.lock ? '<div class="pfm-two">' +
        (m0.edit ? '<button class="pfm-off pfm-editbtn">' + svg(m0.icons.edit) + '<span>Editar perfil</span></button>' : '') +
        (m0.lock ? '<button class="pfm-off pfm-lockbtn">' + svg(m0.icons.lock) + '<span>' + (m0.lock.locked ? 'Cambiar PIN' : 'Poner PIN') + '</span></button>' : '') +
        '</div>' : '') +
      '<button class="pfm-off' + (off ? ' on' : '') + '">' + svg(m0.icons.off) + '<span>' + (off ? 'No se sincroniza (actual)' : 'No sincronizar este aparato') + '</span></button>' +
      '<p class="pfm-hint">¿Compartís la cuenta en familia? Que cada persona elija su perfil. Se puede cambiar en Ajustes.</p>' +
      '<button class="pfm-x">' + (m0.first ? 'Decidir más tarde' : 'Cancelar') + '</button></div>';
    var close = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    var grid = el.querySelector('.pfm-grid');
    m0.items.forEach(function (it) {
      var lk = it.look;
      var b = document.createElement('button');
      b.className = 'pfm-card' + (it.current ? ' current' : '');
      b.innerHTML = '<div class="pfm-av" style="background:linear-gradient(140deg,' + lk.c[0] + ',' + lk.c[1] + ')">' +
        (lk.icon ? svg(m0.icons[lk.icon]) : '<span>' + esc(lk.initial) + '</span>') +
        (it.current ? '<i class="pfm-check">' + svg('M5 12.5l4.5 4.5L19 7.5') + '</i>' : '') +
        (it.locked ? '<i class="pfm-lock">' + svg(m0.icons.lock) + '</i>' : '') + '</div>' +
        '<b>' + esc(it.name) + '</b><small>' + (it.current ? 'Este aparato' : it.existing ? 'En tu cuenta' : 'Nuevo') + '</small>';
      b.addEventListener('click', function () { close(); m0.onPick(it.name); });
      grid.appendChild(b);
    });
    var form = el.querySelector('.pfm-new'), input = form.querySelector('input');
    if (m0.canCreate) {
      var add = document.createElement('button');
      add.className = 'pfm-card add';
      add.innerHTML = '<div class="pfm-av">' + svg(m0.icons.plus) + '</div><b>Otro nombre</b><small>Crear perfil</small>';
      add.addEventListener('click', function () { form.classList.remove('hidden'); input.focus(); });
      grid.appendChild(add);
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var n = String(input.value || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (!n) { toast('Escribe un nombre para el perfil'); return; }
      close(); m0.onPick(n);
    });
    el.querySelector('.pfm-off:not(.pfm-lockbtn):not(.pfm-editbtn)').addEventListener('click', function () { close(); m0.onOff(); });
    if (m0.edit) el.querySelector('.pfm-editbtn').addEventListener('click', function () { close(); m0.edit(); });
    if (m0.lock) el.querySelector('.pfm-lockbtn').addEventListener('click', function () { close(); m0.lock.action(); });
    el.querySelector('.pfm-x').addEventListener('click', close);
    el.addEventListener('click', function (e) { if (e.target === el) close(); });
    document.body.appendChild(el);
  }
  // Editar el perfil de este aparato: nombre y avatar.
  function profileEditSheet(m0) {
    var old = document.querySelector('.chooser');
    if (old) old.parentNode.removeChild(old);
    function svg(path) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
    }
    function avatar(lk) {
      return '<div class="pfm-av" style="background:linear-gradient(140deg,' + lk.c[0] + ',' + lk.c[1] + ')">' +
        (lk.icon ? svg(m0.icons[lk.icon]) : '<span>' + esc(lk.initial) + '</span>') + '</div>';
    }
    var chosen = m0.avatar;
    var el = document.createElement('div');
    el.className = 'chooser pfm-wrap';
    el.innerHTML = '<div class="pfm pfme"><i class="pfm-grab"></i><h2>Editar perfil</h2><div class="pfme-prev"></div>' +
      '<input class="field" maxlength="24" placeholder="Nombre del perfil" autocomplete="off"><p class="pfm-sub">Elige un avatar</p>' +
      '<div class="pfme-grid"></div><p class="pfm-sub pfm-kids hidden">Perfil infantil: solo categorías para niños, sin deportes ni eventos.</p><button class="btn pfme-save">Guardar</button><button class="pfm-x">Cancelar</button></div>';
    var input = el.querySelector('input'), prev = el.querySelector('.pfme-prev'), grid = el.querySelector('.pfme-grid');
    input.value = m0.name || '';
    function draw() {
      prev.innerHTML = avatar(m0.look(input.value || m0.name, chosen));
      el.querySelector('.pfm-kids').classList.toggle('hidden', !Api.isKidsProfile(input.value || m0.name, chosen));
    }
    [{ key: null }].concat(m0.avatars).forEach(function (o) {
      var b = document.createElement('button');
      b.className = 'pfme-opt' + (o.key === chosen ? ' on' : '');
      b.innerHTML = avatar(o.key ? o.look : m0.look(m0.name, null));
      b.addEventListener('click', function () {
        chosen = o.key;
        Array.prototype.forEach.call(grid.children, function (x) { x.classList.remove('on'); });
        b.classList.add('on'); draw();
      });
      grid.appendChild(b);
    });
    input.addEventListener('input', draw);
    var close = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    var cancel = function () { close(); if (m0.onCancel) m0.onCancel(); };
    el.querySelector('.pfme-save').addEventListener('click', function () { var n = input.value; close(); m0.onSave(n, chosen); });
    el.querySelector('.pfm-x').addEventListener('click', cancel);
    el.addEventListener('click', function (e) { if (e.target === el) cancel(); });
    document.body.appendChild(el);
    draw();
  }

  // PIN de 4 números: puntos y teclado propio (como el del iPhone). done(pin) al escribir el cuarto.
  function pinSheet(title, note, done, onCancel) {
    var old = document.querySelector('.chooser');
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.className = 'chooser pfm-wrap';
    el.innerHTML = '<div class="pfm pinm"><i class="pfm-grab"></i><h2></h2><p class="pfm-sub"></p>' +
      '<div class="pinm-dots"><i></i><i></i><i></i><i></i></div><div class="pinm-pad"></div><button class="pfm-x">Cancelar</button></div>';
    el.querySelector('h2').textContent = title || '';
    var sub = el.querySelector('.pfm-sub');
    if (note) sub.textContent = note; else sub.parentNode.removeChild(sub);
    var val = '', dots = el.querySelectorAll('.pinm-dots i');
    var close = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    function draw() { for (var i = 0; i < 4; i++) dots[i].className = i < val.length ? 'on' : ''; }
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].forEach(function (k) {
      var b = document.createElement('button');
      b.textContent = k === 'del' ? '⌫' : k;
      if (!k) b.style.visibility = 'hidden';
      b.addEventListener('click', function () {
        if (k === 'del') { val = val.slice(0, -1); draw(); return; }
        if (!k || val.length >= 4) return;
        val += k; draw();
        if (val.length === 4) { var v = val; setTimeout(function () { close(); done(v); }, 120); }
      });
      el.querySelector('.pinm-pad').appendChild(b);
    });
    var cancel = function () { close(); if (onCancel) onCancel(); };
    el.querySelector('.pfm-x').addEventListener('click', cancel);
    el.addEventListener('click', function (e) { if (e.target === el) cancel(); });
    document.body.appendChild(el);
  }
  window.UI = { toast: toast, choose: choose, profiles: profilesSheet, profileEdit: profileEditSheet, pin: pinSheet, modalOpen: function () { return !!document.querySelector('.chooser'); } };
  window.App = { home: function () { shell(); }, loginScreen: function (msg) { login(msg); } };
  window.Playback = { active: function () { return !!player; } };

  function h(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  function q(el, s) { return el.querySelector(s); }
  function tap(el, fn) { el.addEventListener('click', function (e) { e.preventDefault(); fn(e); }); return el; }
  var ICON = {
    tv: 'M3 7h18v12H3zM8 3l4 4 4-4', film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
    series: 'M3 6h18v12H3zM7 22h10M12 18v4', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6', back: 'M15 5l-7 7 7 7',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', share: 'M12 3v12M7 8l5-5 5 5M5 13v8h14v-8',
    home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', lang: 'M4 6h10M9 4v2M6 6c1 4 4 7 7 8M12 6c-1 4-4 7-7 8M14 20l4-9 4 9M15.5 17h5'
  };
  function svg(name) { return '<svg viewBox="0 0 24 24"><path d="' + ICON[name] + '"/></svg>'; }

  var toastTimer = null;
  function toast(text, ms) {
    var t = document.querySelector('.toast');
    if (!t) { t = h('<div class="toast"></div>'); document.body.appendChild(t); }
    t.textContent = text; t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 3000);
  }

  // ---------------------------------------------------------------- entrar

  var ICON_KEY = '<svg viewBox="0 0 24 24"><path d="M12.65 10A6 6 0 1 0 12.65 14H17v4h4v-4h2v-4H12.65zM7 14a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/></svg>';
  var ICON_ALERT = '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>';
  // Mismo diseño que la app de las teles: cristal, pestañas «Código / Mi lista» y código IX-XXXX-XXXX.
  function login(msg) {
    closePlayer(); closeSheet(); closePage();
    M.innerHTML = '';
    var el = h('<div class="login"><div class="lg-aura a1"></div><div class="lg-aura a2"></div>' +
      '<div class="lg-in"><img class="lg-logo" src="img/logo.png" alt="IxTV Player">' +
      '<h1 class="lg-title">Toda tu tele,<br><span>en un solo lugar.</span></h1>' +
      '<p class="lg-sub">Canales en directo, películas y series de todas tus listas, juntas y ordenadas.</p>' +
      '<div class="lg-card"><div class="lg-tabs"><button class="lg-tab on" data-m="code">' + ICON_KEY + 'Código</button>' +
      '<button class="lg-tab" data-m="own"><svg viewBox="0 0 24 24"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h12v2H3z"/></svg>Mi lista</button></div>' +
      '<div class="lg-body"></div></div>' +
      '<div class="lg-foot">IxTV Player · ixlicensing.tech</div></div></div>');
    M.appendChild(el);
    var body = q(el, '.lg-body'), busy = false;
    function errBox(m) { return '<div class="lg-error' + (m ? '' : ' hidden') + '">' + ICON_ALERT + '<span>' + esc(m || '') + '</span></div>'; }
    function showErr(m) { var e = q(body, '.lg-error'); q(e, 'span').textContent = m || ''; e.classList.toggle('hidden', !m); }
    function run(btn, p, label) {
      if (busy) return; busy = true; showErr(''); btn.textContent = 'Entrando…';
      p.then(function () { busy = false; shell(); }, function (e) { busy = false; btn.textContent = label; showErr(e.message || 'No se pudo entrar'); });
    }
    function mode(m) {
      Array.prototype.forEach.call(el.querySelectorAll('.lg-tab'), function (t) { t.classList.toggle('on', t.getAttribute('data-m') === m); });
      if (m === 'code') {
        body.innerHTML = '<h2>Entra con tu código</h2><p class="lg-lead">Lo encuentras en tu cuenta de ixlicensing.tech o en el correo de tu compra.</p>' +
          '<div class="lg-input">' + ICON_KEY + '<input id="code" placeholder="IX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="12"></div>' +
          errBox(msg) + '<button class="btn full" id="go">Entrar</button>';
        var input = q(body, '#code'), go = q(body, '#go');
        input.addEventListener('input', function () {
          var raw = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^IX/, '').slice(0, 8);
          var f = raw.length ? 'IX-' + raw.slice(0, 4) + (raw.length > 4 ? '-' + raw.slice(4) : '') : '';
          if (f !== input.value) input.value = f;
        });
        input.addEventListener('keydown', function (e) { if (e.keyCode === 13) go.click(); });
        tap(go, function () { run(go, Ixtv.loginCode(input.value), 'Entrar'); });
      } else {
        body.innerHTML = '<h2>Tu propia lista</h2><p class="lg-lead">Los datos Xtream que te dio tu proveedor.</p>' +
          '<input class="field" id="srv" placeholder="Servidor (http://…)" autocapitalize="none" autocorrect="off" inputmode="url">' +
          '<input class="field" id="usr" placeholder="Usuario" autocapitalize="none" autocorrect="off"><input class="field" id="pwd" type="password" placeholder="Contraseña">' +
          errBox('') + '<button class="btn full" id="go2">Entrar</button>';
        var go2 = q(body, '#go2');
        tap(go2, function () {
          run(go2, Api.login(q(body, '#srv').value, q(body, '#usr').value, q(body, '#pwd').value).then(function (r) {
            Store.setAccount(r.account); Store.set('userInfo', r.info.user_info || {});
          }), 'Entrar');
        });
      }
      msg = '';
    }
    Array.prototype.forEach.call(el.querySelectorAll('.lg-tab'), function (t) { tap(t, function () { mode(t.getAttribute('data-m')); }); });
    mode('code');
  }

  // ---------------------------------------------------------------- estructura con pestañas

  var view = null, scroller = null, current = '';
  var TABS = [['home', 'Inicio', 'home'], ['live', 'TV', 'tv'], ['movies', 'Películas', 'film'], ['series', 'Series', 'series'], ['search', 'Buscar', 'search'], ['me', 'Cuenta', 'user']];
  function shell() {
    M.innerHTML = '';
    panes = {};
    var el = h('<div class="shell"><div class="head"><img src="img/logo.png" alt="IxTV Player"><span class="head-r"><button class="dl-btn hidden" aria-label="Descargas">' +
      '<svg viewBox="0 0 24 24"><path d="M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z"/></svg><i class="hidden"></i></button><button class="prof-btn hidden" aria-label="Perfil"></button></span></div><div class="view"></div><nav class="tabs"></nav></div>');
    // Descargas: icono con el porcentaje mientras baja algo; abre la lista con las barras de progreso.
    (function () {
      var b = q(el, '.dl-btn'), badge = q(b, 'i');
      if (!window.Downloads || !Downloads.managed()) return;
      function draw() {
        var t = Downloads.badgeText();
        b.classList.toggle('hidden', !t && !Downloads.count());
        b.classList.toggle('busy', !!t);
        badge.textContent = t; badge.classList.toggle('hidden', !t);
      }
      tap(b, downloadsPage);
      Downloads.all().then(draw);
      Downloads.onChange(draw);
    })();
    // Avatar del perfil de sincronización: enseña cuál usa este aparato y deja cambiarlo.
    (function () {
      var pb = q(el, '.prof-btn');
      if (!window.Sync || !Sync.avatarHtml) return;
      function draw() { var acc = Store.account(); pb.classList.toggle('hidden', !(acc && acc.ixtv)); pb.innerHTML = Sync.avatarHtml(); }
      tap(pb, function () { Sync.choose(false); });
      window.addEventListener('ixtv-profile', draw);
      draw();
    })();
    M.appendChild(el);
    scroller = view = q(el, '.view');
    var nav = q(el, '.tabs');
    TABS.forEach(function (t) {
      var b = h('<button data-t="' + t[0] + '">' + svg(t[2]) + t[1] + '</button>');
      tap(b, function () { if (current === t[0]) { scroller.scrollTop = 0; return; } show(t[0]); });
      nav.appendChild(b);
    });
    show(Store.get('m.tab', 'home'));
    installHint();
  }

  // Las pestañas no se rehacen al cambiar: cada una queda en su hoja (con su scroll). Se rehacen si
  // cambia lo del cliente (Continuar viendo, favoritos, perfil), a los 30 min o al pasar por Cuenta.
  var panes = {};
  function contentSig() {
    try {
      var c = Store.continueWatching('movie').concat(Store.continueWatching('episode'));
      return [c.length, c.length ? c[0].item.id + ':' + (c[0].t || 0) : '', ['live', 'movie', 'series'].map(function (k) { return Store.favorites(k).length; }).join(','),
        window.Sync && Sync.profile ? Sync.profile() : '', Parental.unlocked() ? 1 : 0].join('|');
    } catch (e) { return ''; }
  }
  function dropPanes() { Object.keys(panes).forEach(function (k) { var p = panes[k]; if (p.el.parentNode) p.el.parentNode.removeChild(p.el); if (p.el._cleanup) p.el._cleanup(); }); panes = {}; }
  function show(tab) {
    closePage();
    var prev = panes[current];
    if (prev) prev.scroll = scroller.scrollTop;
    current = tab;
    Store.set('m.tab', tab);
    Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === tab); });
    if (tab === 'me') dropPanes();
    var sig = contentSig(), p = panes[tab];
    if (p && (tab === 'me' || p.sig !== sig || Date.now() - p.at > 30 * 60000)) {
      if (p.el.parentNode) p.el.parentNode.removeChild(p.el);
      if (p.el._cleanup) p.el._cleanup();
      delete panes[tab]; p = null;
    }
    Object.keys(panes).forEach(function (k) { panes[k].el.classList.toggle('hidden', k !== tab); });
    if (p) { view = p.el; scroller.scrollTop = p.scroll || 0; return; }
    var el = h('<div class="pane"></div>');
    scroller.appendChild(el);
    panes[tab] = { el: el, at: Date.now(), sig: sig, scroll: 0 };
    view = el;
    scroller.scrollTop = 0;
    ({ home: homeTab, live: liveTab, movies: function () { vodTab('movie'); }, series: function () { vodTab('series'); }, search: searchTab, me: meTab })[tab]();
  }
  /** ¿[el] está en la pestaña que se ve? */
  function shown(el) { return !!(el && el.isConnected && view && view.contains(el) && !view.classList.contains('hidden')); }
  function spinner(el) { el.innerHTML = '<div class="spin"></div>'; }

  /** Chips de categorías (con "Favoritos" si hay) y lo elegido recordado. */
  function chips(kind, extra, onPick) {
    var bar = h('<div class="chips"></div>');
    view.appendChild(bar);
    var key = 'm.cat.' + kind;
    Api.categories(kind === 'movie' ? 'vod' : kind).then(function (cats) {
      var list = extra.concat(cats.map(function (c) { return { id: c.id, name: c.name }; }));
      var sel = Store.get(key, null);
      if (!list.some(function (c) { return c.id === sel; })) sel = list.length ? list[0].id : null;
      list.forEach(function (c) {
        var b = h('<button class="chip">' + esc(c.name) + '</button>');
        if (c.id === sel) b.classList.add('on');
        tap(b, function () {
          Array.prototype.forEach.call(bar.children, function (x) { x.classList.toggle('on', x === b); });
          Store.set(key, c.id);
          onPick(c);
        });
        bar.appendChild(b);
        if (c.id === sel) setTimeout(function () { b.scrollIntoView({ inline: 'center', block: 'nearest' }); onPick(c); }, 0);
      });
      if (!list.length) onPick(null);
    }, function (e) { bar.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  // ---------------------------------------------------------------- TV (directos)

  function liveTab() {
    var box = h('<div></div>');
    var favs = Api.safeList(Store.favorites('live'));
    chips('live', favs.length ? [{ id: '__fav', name: '★ Favoritos' }] : [], function (c) {
      spinner(box);
      var p = !c ? Promise.resolve([]) : c.id === '__fav' ? Promise.resolve(favs) : Api.liveStreams(c.id);
      p.then(function (list) { channelList(box, list); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
    });
    view.appendChild(box);
  }

  function setLogo(el, ch) {
    el.textContent = clean(ch.name).replace(/[^A-Za-z0-9ÁÉÍÓÚÑ]/g, '').substring(0, 3).toUpperCase();
    if (!ch.icon) return;
    var img = new Image();
    img.onload = function () { el.textContent = ''; el.style.backgroundImage = 'url("' + Api.webUrl(ch.icon) + '")'; };
    img.src = Api.webUrl(ch.icon);
  }

  // Programa en emisión de las filas que se ven (pocas peticiones a la vez).
  var epgQueue = [], epgBusy = 0, EPG = {};
  function epgFor(row) {
    var ch = row._ch, c = EPG[ch.id];
    if (c && Date.now() - c.at < 10 * 60000) { fillNow(row, c.list); return; }
    epgQueue.push(row); pump();
  }
  function pump() {
    while (epgBusy < 4 && epgQueue.length) {
      var row = epgQueue.shift();
      if (!row.isConnected) continue;
      epgBusy++;
      (function (row) {
        Api.shortEpg(row._ch.id).then(function (list) {
          EPG[row._ch.id] = { list: list, at: Date.now() };
          fillNow(row, list);
        }).then(done, done);
        function done() { epgBusy--; pump(); }
      })(row);
    }
  }
  function nowOf(list) { var t = Date.now(); for (var i = 0; i < (list || []).length; i++) if (list[i].start <= t && t < list[i].stop) return list[i]; return null; }
  function fillNow(row, list) {
    var p = nowOf(list);
    q(row, '.now').textContent = p ? p.title : '';
    var bar = q(row, '.bar');
    bar.classList.toggle('hidden', !p);
    if (p) q(bar, 'i').style.width = Math.min(100, (Date.now() - p.start) / (p.stop - p.start) * 100) + '%';
  }
  var seen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); epgFor(e.target); } });
  }, { rootMargin: '200px' }) : null;

  function channelList(box, list) {
    box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<div class="empty">No hay canales en esta categoría.</div>'; return; }
    var shown = 0;
    function more() {
      list.slice(shown, shown + PAGE).forEach(function (ch, k) {
        var i = shown + k;
        var row = h('<div class="ch"><span class="num">' + (Number(ch.num) || i + 1) + '</span><span class="logo"></span>' +
          '<div class="info"><div class="name">' + esc(clean(ch.name)) + (Store.isFav('live', ch.id) ? ' <span class="fav">★</span>' : '') + '</div>' +
          '<div class="now"></div><div class="bar hidden"><i></i></div></div></div>');
        row._ch = ch;
        setLogo(q(row, '.logo'), ch);
        tap(row, function () { play(list, i); });
        longPress(row, function () {
          var on = Store.toggleFav('live', { type: 'live', id: ch.id, name: ch.name, icon: ch.icon, cat: ch.cat, num: ch.num, url: ch.url });
          q(row, '.name').innerHTML = esc(clean(ch.name)) + (on ? ' <span class="fav">★</span>' : '');
          toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
        });
        box.insertBefore(row, btn);
        if (seen) seen.observe(row); else epgFor(row);
      });
      shown += PAGE;
      btn.classList.toggle('hidden', shown >= list.length);
    }
    var btn = h('<div class="more"><button class="btn soft">Ver más canales</button></div>');
    box.appendChild(btn);
    tap(q(btn, 'button'), more);
    more();
  }

  function longPress(el, fn) {
    var t = null, fired = false;
    el.addEventListener('touchstart', function () { fired = false; t = setTimeout(function () { fired = true; if (navigator.vibrate) navigator.vibrate(20); fn(); }, 600); }, { passive: true });
    ['touchend', 'touchmove', 'touchcancel'].forEach(function (ev) { el.addEventListener(ev, function () { clearTimeout(t); }, { passive: true }); });
    el.addEventListener('click', function (e) { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; } }, true);
    el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  // ---------------------------------------------------------------- Inicio

  var SPORT_SVG = {
    soccer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.4 2.5-1.3 4h-4.2l-1.3-4zM12 3v4.5M15.4 10L20 8.5M14.1 14l2.7 3.8M9.9 14l-2.7 3.8M8.6 10L4 8.5"/></svg>',
    nba: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/></svg>',
    nfl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 20C4 11 11 4 20 4c0 9-7 16-16 16z"/><path d="M8.5 15.5l7-7M10 11l3 3M12 9l3 3"/></svg>'
  };
  function two(n) { return n < 10 ? '0' + n : String(n); }
  function timeOf(ms) {
    var d = new Date(ms), now = new Date(), t = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return { day: 'Hoy', time: t };
    if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return { day: 'Mañana', time: t };
    return { day: d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }), time: t };
  }
  function teamLogo(t, cls) {
    return t.logo ? '<img class="' + cls + '" src="' + esc(t.logo) + '" alt="" onerror="this.style.visibility=\'hidden\'">' : '<span class="' + cls + ' nb">' + esc((t.abbr || t.name).substring(0, 3)) + '</span>';
  }

  /** Tarjeta de partido (en vivo o próximo). */
  function matchCard(m) {
    var el = h('<button class="mmt"></button>');
    el._draw = function (x) {
      var live = x.state === 'in', tm = timeOf(x.date), hs = Number(x.home.score) || 0, as = Number(x.away.score) || 0;
      el.classList.toggle('live', live);
      var row = function (t, sc, lead) { return '<div class="mt-r' + (lead ? ' lead' : '') + '">' + teamLogo(t, 'lg') + '<b>' + esc(t.name) + '</b>' + (live ? '<em>' + esc(sc) + '</em>' : '') + '</div>'; };
      el.innerHTML = '<div class="mt-h"><span>' + SPORT_SVG[x.league.sport] + esc(x.league.name) + '</span>' +
        (live ? '<span class="lv"><i></i>' + esc(x.clock) + '</span>' : '<span class="wh">' + esc(tm.day) + ' · ' + esc(tm.time) + '</span>') + '</div>' +
        row(x.home, x.home.score, live && hs > as) + row(x.away, x.away.score, live && as > hs);
      el._m = x;
    };
    el._draw(m);
    tap(el, function () { matchSheet(el._m); });
    return el;
  }

  function sportsBlock() {
    var sec = h('<section class="msports"><div class="sp-h"><b>Deportes</b><span class="sp-n"></span></div><div class="chips sp-c"></div><div class="row sp-r"><div class="mmt ph"></div><div class="mmt ph"></div></div></section>');
    var chipsEl = q(sec, '.sp-c'), row = q(sec, '.sp-r'), filter = 'all', list = [], els = {};
    Sports.filters.forEach(function (f) {
      var c = h('<button class="chip">' + esc(f.label) + '<i></i></button>');
      tap(c, function () { filter = f.id; draw(); });
      els[f.id] = c; chipsEl.appendChild(c);
    });
    function draw() {
      Sports.filters.forEach(function (f) {
        var n = Sports.pick(list, f.id).length;
        els[f.id].classList.toggle('on', f.id === filter);
        els[f.id].classList.toggle('none', !n && f.id !== 'all');
        q(els[f.id], 'i').textContent = n ? ' ' + n : '';
      });
      var live = Sports.pick(list, 'live').length;
      q(sec, '.sp-n').innerHTML = live ? '<i></i>' + live + ' en vivo' : '';
      var l = Sports.pick(list, filter);
      row.innerHTML = '';
      if (!l.length) { row.innerHTML = '<div class="empty sm">' + (filter === 'live' ? 'Ahora no hay partidos en vivo.' : 'No hay partidos en las próximas horas.') + '</div>'; return; }
      l.slice(0, 30).forEach(function (m) { row.appendChild(matchCard(m)); });
    }
    sec._set = function (fresh) {
      list = fresh || [];
      if (!Sports.pick(list, 'all').length) { sec.classList.add('hidden'); return; }
      sec.classList.remove('hidden');
      var cards = row.querySelectorAll('.mmt:not(.ph)'), byId = {};
      list.forEach(function (m) { byId[m.id] = m; });
      if (cards.length && Array.prototype.every.call(cards, function (c) { return byId[c._m.id] && byId[c._m.id].state !== 'post'; })) {
        Array.prototype.forEach.call(cards, function (c) { c._draw(byId[c._m.id]); });
        var live = Sports.pick(list, 'live').length;
        q(sec, '.sp-n').innerHTML = live ? '<i></i>' + live + ' en vivo' : '';
      } else draw();
    };
    return sec;
  }

  // ---------------------------------------------------------------- extras (Porque viste, sagas, próximamente…)

  function matchReminder(m) {
    var on = Extras.toggleReminder({ id: 'match:' + m.id, kind: 'match', title: m.home.name + ' – ' + m.away.name, at: new Date(m.date).getTime(), data: m });
    toast(on ? 'Te avisaremos 5 minutos antes' : 'Aviso quitado');
    return on;
  }
  var remindersOn = false;
  function startReminders() {
    if (remindersOn || !window.Extras) return;
    remindersOn = true;
    Extras.watchReminders(function (r) {
      choose('Está a punto de empezar', [{ label: r.kind === 'match' ? 'Ver el partido' : 'Ver el canal', action: function () {
        if (r.kind === 'match') matchSheet(r.data); else if (r.data) play([r.data], 0);
      } }], r.title);
    });
  }
  function announceArrivals() {
    if (!window.Extras || !window.Popular) return;
    Extras.arrived().then(function (r) {
      if (!r.length) return;
      var x = r[0];
      choose('¡Ya disponible!', [{ label: 'Ver «' + clean(x.item.name) + '»', action: function () { detail(x.item); } }],
        '«' + x.title + '» ya está en tu lista' + (r.length > 1 ? ' (y ' + (r.length - 1) + ' más que pediste)' : '') + '.');
    });
  }
  function becauseRows(kind, max) {
    var holder = h('<div></div>');
    view.appendChild(holder);
    if (window.Extras && window.Popular) Extras.because(kind, max).then(function (rows) {
      rows.forEach(function (r) { addRow(r.title, 0, Promise.resolve(r.items), poster, false, null, holder); });
    });
  }
  function newEpisodesRow() {
    addRow('Nuevos episodios', 0, null, function (it) {
      var w = wide(it, it._newEps ? (it._newEps > 1 ? '+' + it._newEps + ' EPISODIOS' : 'NUEVO EPISODIO') : 'EN EMISIÓN');
      tap(w, function () { detail(it); }); return w;
    }, true, function () { return Extras.newEpisodes(); });
  }
  function upcomingTile(u) {
    var w = wide({ name: u.title, image: u.backdrop || u.poster }, esc(Extras.dateText(u.date)));
    var tag = function () { var l = q(w, '.lang') || w.insertBefore(h('<span class="lang"></span>'), q(w, '.t')); l.textContent = Extras.watching(u) ? '🔔 Te avisamos' : (u.tv ? 'Serie' : 'Cine'); };
    tag();
    tap(w, function () {
      var on = Extras.watching(u);
      choose(u.title, [{ label: on ? 'Quitar el aviso' : 'Avísame cuando esté en la lista', action: function () {
        var now = Extras.toggleWatch(u);
        toast(now ? 'Te avisaremos cuando esté disponible' : 'Aviso quitado');
        tag();
      } }], (u.tv ? 'Serie · ' : 'Estreno · ') + Extras.dateText(u.date) + (u.plot ? '\n\n' + u.plot : ''));
    });
    return w;
  }
  function upcomingRow(kind) {
    addRow('Próximamente', 0, null, upcomingTile, true, function () {
      if (kind) return Extras.upcoming(kind === 'series');
      return Promise.all([Extras.upcoming(false), Extras.upcoming(true)]).then(function (r) {
        var out = [];
        for (var i = 0; out.length < 30 && (i < r[0].length || i < r[1].length); i++) { if (r[0][i]) out.push(r[0][i]); if (r[1][i]) out.push(r[1][i]); }
        return out.sort(function (a, b) { return a.date.localeCompare(b.date); });
      });
    });
  }
  function sagasRow() {
    addRow('Sagas', 0, null, function (sg) {
      var w = wide({ name: sg.name, image: sg.backdrop || sg.poster }, sg.items.length + ' PELÍCULAS');
      tap(w, function () { openPage(sg.name, sg.items); });
      return w;
    }, true, function () { return Extras.sagas(); });
  }
  function hasTmdb() { return !!(window.Extras && window.Popular && Popular.hasKey()); }

  function homeTab() {
    var pane = view;
    var kids = Api.kidsMode && Api.kidsMode();
    // Destacado: tendencias de hoy (películas y series alternadas).
    var hero = h('<div class="mhero home loading"><div class="bg"></div><div class="info"><div class="kicker"></div><h2></h2>' +
      '<div class="meta"></div><div class="acts"><button class="btn sm" id="hp">▶ Ver</button>' +
      '<button class="btn soft sm" id="hd">Detalles</button></div><div class="dots"></div></div></div>');
    view.appendChild(hero);
    var slides = [], slide = 0, heroTimer = null;
    function setHero(it) {
      hero.classList.remove('loading');
      var series = it.type === 'series';
      q(hero, '.kicker').innerHTML = (it._rank ? '<b>N.º ' + it._rank + '</b> en tendencias · ' : '') + (series ? 'Serie' : 'Película');
      q(hero, 'h2').textContent = clean(it.name);
      var y = (/((?:19|20)\d{2})\s*\)?\s*$/.exec(it.name || '') || [])[1] || '';
      q(hero, '.meta').innerHTML = [it.rating ? '<b>★ ' + Number(it.rating).toFixed(1) + '</b>' : '', y, Titles.language(it.name) || ''].filter(Boolean).join('<span>·</span>');
      q(hero, '#hp').textContent = series ? '▶ Ver episodios' : '▶ Ver';
      var bg = q(hero, '.bg'), src = it.tmdbBackdrop || it.backdrop || it.icon;
      bg.style.backgroundImage = src ? 'url("' + Api.webUrl(src) + '")' : '';
      bg.classList.toggle('poster-bg', !(it.tmdbBackdrop || it.backdrop));
      Array.prototype.forEach.call(q(hero, '.dots').children, function (d, i) { d.classList.toggle('on', i === slide); });
    }
    function setSlides(list) {
      var seenK = {};
      slides = list.filter(function (it) { var k = it.type + clean(it.name).toLowerCase(); if (!it.icon || seenK[k]) return false; seenK[k] = 1; return true; }).slice(0, 8);
      if (!slides.length) return;
      slide = 0;
      q(hero, '.dots').innerHTML = slides.length > 1 ? slides.map(function () { return '<span></span>'; }).join('') : '';
      setHero(slides[0]);
      clearInterval(heroTimer);
      if (slides.length > 1) heroTimer = setInterval(function () {
        if (!hero.isConnected) { clearInterval(heroTimer); return; }
        if (player || sheet || page || !shown(hero)) return;
        slide = (slide + 1) % slides.length; setHero(slides[slide]);
      }, 8000);
    }
    tap(q(hero, '#hp'), function () { var it = slides[slide]; if (!it) return; if (it.type === 'series') detail(it); else play([it], 0); });
    tap(q(hero, '#hd'), function () { var it = slides[slide]; if (it) detail(it); });
    tap(q(hero, '.bg'), function () { var it = slides[slide]; if (it) detail(it); });
    var topM = window.Popular ? Popular.row(false).then(null, function () { return []; }) : Promise.resolve([]);
    var topS = window.Popular ? Popular.row(true).then(null, function () { return []; }) : Promise.resolve([]);
    Promise.all([topM, topS]).then(function (r) {
      var mix = [];
      for (var i = 0; i < 5; i++) {
        if (r[0][i]) { r[0][i]._rank = i + 1; mix.push(r[0][i]); }
        if (r[1][i]) { r[1][i]._rank = i + 1; mix.push(r[1][i]); }
      }
      if (mix.length) setSlides(mix);
      else Api.recentlyAdded('vod').then(function (l) { setSlides(l.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); })); }, function () { hero.classList.add('hidden'); });
    });

    // Deportes: un solo bloque con filtros.
    var sports = sportsBlock();
    if (!kids) {
      view.appendChild(sports);
      Sports.all().then(function (l) { sports._set(l); });
    }

    // Continuar viendo (películas y episodios).
    var cont = Store.continueWatching('movie').concat(Store.continueWatching('episode'))
      .filter(function (c) { return !Api.hiddenItem(c.item); }).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    if (cont.length) {
      addRow('Continuar viendo', cont.length, Promise.resolve(cont), function (p) {
        var it = p.item, w = wide(it, null, Math.round(p.ms / p.dur * 100));
        var mins = Math.round(Math.max(0, p.dur - p.ms) / 60000);
        var name = it.seriesName ? clean(it.seriesName) + ' · ' + clean(it.name) : clean(it.name);
        q(w, '.t').innerHTML = esc(name) + (mins ? '<small>Quedan ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') + '</small>' : '');
        tap(w, function () { if (it.type === 'episode' && it._list) play(it._list, it._i); else play([it], 0); });
        return w;
      }, true);
    }
    if (window.Extras) newEpisodesRow();
    // Mis canales y Mi lista.
    var favCh = Api.safeList(Store.favorites('live'));
    if (favCh.length) addRow('Mis canales', favCh.length, Promise.resolve(favCh), function (ch, i) { return chTile(ch, function () { play(favCh, i); }); });
    var favV = Api.safeList(Store.favorites('movie').concat(Store.favorites('series')));
    if (favV.length) addRow('Mi lista', favV.length, Promise.resolve(favV), poster);
    becauseRows(null, 2);
    // Top 10 de hoy.
    var ranked = function (it, i) { var w = h('<div class="ranked"><span class="rank">' + (i + 1) + '</span></div>'), p = poster(it); w.appendChild(p); w._load = p._load; return w; };
    if (window.Popular) {
      addRow('Top 10 películas hoy', 0, topM.then(function (l) { return l.slice(0, 10); }), ranked);
      addRow('Top 10 series hoy', 0, topS.then(function (l) { return l.slice(0, 10); }), ranked);
    }
    // Novedades.
    var wNew = function (badge) { return function (it) { var w = wide(it, badge); tap(w, function () { detail(it); }); return w; }; };
    addRow('Recién llegadas: películas', 0, null, wNew('NUEVO'), true, function () { return Api.recentlyAdded('vod'); });
    addRow('Recién llegadas: series', 0, null, wNew('NUEVO'), true, function () { return Api.recentlyAdded('series'); });
    addRow('Estrenos de cine', 0, null, wNew('ESTRENO'), true, function () { return Api.newReleases('vod'); });
    if (hasTmdb()) { if (!kids) upcomingRow(null); sagasRow(); }
    // Eventos especiales y PPV.
    var evList = [];
    if (!kids) addRow('Eventos especiales y PPV', 0, null, function (ch, i) { return chTile(ch, function () { play(evList, i); }); }, true, function () {
      return Api.categories('live').then(function (cats) {
        var ids = cats.filter(function (c) { return /\b(ppv|eventos?|events?|especiales?|ufc|boxeo|box|wwe)\b/i.test(c.name); }).slice(0, 4);
        return Promise.all(ids.map(function (c) { return Api.liveStreams(c.id).then(null, function () { return []; }); }))
          .then(function (ls) { evList = [].concat.apply([], ls).slice(0, 60); return evList; });
      });
    });
    // Marcadores al día mientras se ve Inicio.
    var tick = setInterval(function () {
      if (!pane.isConnected) { clearInterval(tick); return; }
      if (player || document.hidden || !shown(sports)) return;
      Sports.all(true).then(function (l) { sports._set(l); });
    }, 60000);
    pane._cleanup = function () { clearInterval(tick); clearInterval(heroTimer); };
    if (window.Preload) Preload.soon(4000);
    setTimeout(announceArrivals, 6000);
    startReminders();
  }

  /** Canal como tarjeta pequeña (logo y nombre) para las filas de Inicio. */
  function chTile(ch, onTap) {
    var w = h('<div class="chtile"><span class="logo"></span><b>' + esc(clean(ch.name)) + '</b></div>');
    setLogo(q(w, '.logo'), ch);
    tap(w, onTap);
    return w;
  }

  // ---------------------------------------------------------------- centro del partido

  var MATCH_TABS = { soccer: [['events', 'Minuto a minuto'], ['stats', 'Estadísticas'], ['lineups', 'Alineaciones'], ['table', 'Tabla'], ['form', 'Forma']],
    other: [['events', 'Jugadas'], ['stats', 'Estadísticas'], ['leaders', 'Líderes'], ['table', 'Tabla'], ['form', 'Forma']] };
  function matchSheet(m) {
    closeSheet();
    var soccer = m.league.sport === 'soccer';
    sheet = h('<div class="sheet msheet"><button class="close" aria-label="Cerrar">' + svg('back') + '</button>' +
      '<div class="mc-crumb">Deportes · <b>' + esc(m.league.name) + '</b></div><div class="mc-sc"></div>' +
      '<div class="mc-live"><div class="mc-lh"><b>Ver en vivo</b><span></span></div><div class="chips mc-f"></div><div class="mc-chs"><div class="spin"></div></div></div>' +
      '<div class="chips mc-t"></div><div class="mc-b"></div></div>');
    document.body.appendChild(sheet);
    var self = sheet, S = { data: null, tab: 'events', filter: /^es/i.test(navigator.language || 'es') ? 'es' : 'all', ranked: [], all: [] };
    tap(q(sheet, '.close'), function () { clearInterval(tick); closeSheet(); });
    var sc = q(sheet, '.mc-sc'), tabs = q(sheet, '.mc-t'), body = q(sheet, '.mc-b'), chs = q(sheet, '.mc-chs');

    function drawScore() {
      var d = S.data || {}, st = d.state || m.state;
      var hs = d.homeScore != null ? d.homeScore : m.home.score, as = d.awayScore != null ? d.awayScore : m.away.score;
      var t = timeOf(m.date);
      sc.innerHTML = '<div class="tm">' + teamLogo(m.home, 'lg') + '<b>' + esc(m.home.name) + '</b></div>' +
        '<div class="md">' + (st === 'pre' ? '<div class="vs">VS</div>' : '<div class="res">' + esc(hs || '0') + '<em>–</em>' + esc(as || '0') + '</div>') +
        (st === 'in' ? '<div class="stt live"><i></i>EN VIVO · ' + esc(d.clock || m.clock) + '</div>' : st === 'post' ? '<div class="stt">Final</div>' : '<div class="stt">' + esc(t.day + ' ' + t.time) + '</div>') + '</div>' +
        '<div class="tm">' + teamLogo(m.away, 'lg') + '<b>' + esc(m.away.name) + '</b></div>' +
        (m.venue ? '<div class="vn">' + esc(m.venue) + '</div>' : '') +
        ((d.scorers || []).length ? '<div class="gs">' + d.scorers.map(function (g) { return '⚽ ' + esc(g.name) + ' ' + esc(g.min); }).join('  ·  ') + '</div>' : '') +
        (st === 'pre' && window.Extras ? '<div class="vn"><button class="chip mc-rem' + (Extras.hasReminder('match:' + m.id) ? ' on' : '') + '">' +
          (Extras.hasReminder('match:' + m.id) ? '🔔 Te avisaremos' : '🔔 Avísame 5 min antes') + '</button></div>' : '');
      var rem = q(sc, '.mc-rem');
      if (rem) tap(rem, function () { matchReminder(m); drawScore(); });
    }
    function has(t) {
      var d = S.data;
      if (!d) return t === 'events';
      return t === 'events' || t === 'stats' && d.stats.length || t === 'lineups' && d.lineups.length || t === 'table' && d.table && d.table.rows.length ||
        t === 'form' && d.form.length || t === 'leaders' && d.leaders.length;
    }
    function drawTabs() {
      var defs = (soccer ? MATCH_TABS.soccer : MATCH_TABS.other).filter(function (t) { return has(t[0]); });
      if (!defs.some(function (t) { return t[0] === S.tab; })) S.tab = defs[0][0];
      tabs.innerHTML = '';
      defs.forEach(function (t) {
        var b = h('<button class="chip' + (t[0] === S.tab ? ' on' : '') + '">' + esc(t[1]) + '</button>');
        tap(b, function () { S.tab = t[0]; drawTabs(); drawBody(); });
        tabs.appendChild(b);
      });
    }
    function drawBody() {
      var d = S.data;
      if (!d) { body.innerHTML = S.failed ? '<div class="empty">No se pudieron cargar los datos del partido.</div>' : '<div class="spin"></div>'; return; }
      var html = '';
      if (S.tab === 'events') {
        html = d.events.length ? d.events.map(function (e) {
          return '<div class="ev k-' + e.k + '"><span class="mn">' + esc(e.min) + '</span><span class="tx"><b>' + esc(e.title) + '</b>' + (e.sub ? '<small>' + esc(e.sub) + '</small>' : '') + '</span></div>';
        }).join('') : '<div class="empty">' + (m.state === 'pre' ? 'El partido aún no ha empezado.' : 'Todavía no hay jugadas destacadas.') + '</div>';
      } else if (S.tab === 'stats') {
        html = '<div class="st hd"><span>' + esc(m.home.name) + '</span><span></span><span>' + esc(m.away.name) + '</span></div>' + d.stats.map(function (x) {
          var a = parseFloat(x.home) || 0, b = parseFloat(x.away) || 0, tot = a + b || 1;
          return '<div class="st"><span class="v">' + esc(x.home) + '</span><span class="l">' + esc(x.label) + '<i class="bar"><i class="h' + (a > b ? ' w' : '') + '" style="width:' + Math.round(a / tot * 100) + '%"></i><i class="a' + (b > a ? ' w' : '') + '" style="width:' + Math.round(b / tot * 100) + '%"></i></i></span><span class="v r">' + esc(x.away) + '</span></div>';
        }).join('');
      } else if (S.tab === 'lineups') {
        html = d.lineups.map(function (l) {
          var pl = function (p) { return '<div class="pl"><span>' + esc(p.num) + '</span><b>' + esc(p.name) + '</b>' + (p.off ? '<i class="o">⇄</i>' : p.on ? '<i class="n">⇄</i>' : '') + '<small>' + esc(p.pos) + '</small></div>'; };
          return '<div class="lu"><div class="luh">' + esc(l.team) + (l.formation ? ' <small>' + esc(l.formation) + '</small>' : '') + '</div>' + l.starters.map(pl).join('') +
            (l.subs.length ? '<div class="lus">Suplentes</div>' + l.subs.map(pl).join('') : '') + '</div>';
        }).join('');
      } else if (S.tab === 'table') {
        var t = d.table;
        html = '<div class="tb hd"><span>#</span><span>' + esc(t.title) + '</span>' + t.cols.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div>' +
          t.rows.map(function (r) { return '<div class="tb' + (r.hl ? ' hl' : '') + '"><span>' + esc(r.rank) + '</span><span>' + esc(r.team) + '</span>' + r.vals.map(function (v) { return '<span>' + esc(v) + '</span>'; }).join('') + '</div>'; }).join('');
      } else if (S.tab === 'form') {
        html = d.form.map(function (f) { return '<div class="fm"><b>' + esc(f.team) + '</b><span>' + f.results.map(function (r) { return '<i class="r-' + esc(r.r) + '">' + esc(r.r) + '</i>'; }).join('') + '</span></div>'; }).join('');
      } else if (S.tab === 'leaders') {
        html = d.leaders.map(function (l) { return '<div class="ev"><span class="mn">' + esc(l.cat) + '</span><span class="tx"><b>' + esc(l.name) + ' · ' + esc(l.val) + '</b><small>' + esc(l.team) + '</small></span></div>'; }).join('');
      }
      body.innerHTML = html;
    }
    function load() {
      return Sports.summary(m).then(function (d) {
        if (sheet !== self) return;
        if (!d) { S.failed = true; drawBody(); return; }
        S.data = d; S.failed = false; drawScore(); drawTabs(); drawBody();
      }, function () { if (sheet === self) { S.failed = true; drawBody(); } });
    }
    function drawFilters() {
      var f = q(sheet, '.mc-f');
      f.innerHTML = '';
      [['es', 'Español'], ['all', 'Cualquier país'], ['search', 'Buscar canales']].forEach(function (x) {
        var b = h('<button class="chip' + (S.filter === x[0] ? ' on' : '') + '">' + esc(x[1]) + '</button>');
        tap(b, function () {
          if (x[0] === 'search') { closeSheet(); show('search'); var i = document.querySelector('.search input'); if (i) { i.value = m.home.name; i.dispatchEvent(new Event('input')); } return; }
          S.filter = x[0]; drawFilters(); drawChannels();
        });
        f.appendChild(b);
      });
    }
    function drawChannels() {
      var list = S.filter === 'es' ? S.ranked.filter(function (r) { return r.es; }) : S.ranked;
      if (S.filter === 'es' && !list.length) list = S.ranked;
      list = list.slice(0, 30);
      var only = list.map(function (r) { return r.c; });
      q(sheet, '.mc-lh span').textContent = list.length ? '· ' + list.length + (list.length === 1 ? ' canal' : ' canales') : '';
      chs.innerHTML = '';
      if (!list.length) { chs.innerHTML = '<div class="empty">No encontramos un canal de ' + esc(m.league.name) + ' en tu lista. Prueba «Buscar canales».</div>'; return; }
      list.forEach(function (r, i) {
        var row = h('<div class="ch mch"><span class="logo"></span><div class="info"><div class="name">' + esc(clean(r.c.name)) + '</div><div class="now">' + esc(r.why) + '</div></div>' +
          (r.ppv ? '<span class="tag">EVENTO</span>' : '') + '<span class="pl">▶</span></div>');
        setLogo(q(row, '.logo'), r.c);
        tap(row, function () { play(only, i); });
        longPress(row, function () {
          Sports.favChannel(m.league, clean(r.c.name));
          toast('Usaremos siempre este canal para ' + m.league.name);
          S.ranked = Sports.rank(m, S.all); drawChannels();
        });
        chs.appendChild(row);
      });
      chs.appendChild(h('<p class="note">Toca para verlo · mantén pulsado para usarlo siempre en ' + esc(m.league.name) + '.</p>'));
    }
    Api.liveStreams(null).then(function (all) {
      if (sheet !== self) return;
      S.all = all || []; S.ranked = Sports.rank(m, S.all); drawFilters(); drawChannels();
    }, function () { chs.innerHTML = '<div class="empty">No se pudieron cargar los canales.</div>'; });
    drawScore(); drawTabs(); drawBody(); load();
    var tick = setInterval(function () {
      if (sheet !== self) { clearInterval(tick); return; }
      if (player || document.hidden) return;
      var st = (S.data && S.data.state) || m.state;
      if (st === 'in' || st === 'pre' && m.date - Date.now() < 20 * 60000) load();
    }, 30000);
  }

  // ---------------------------------------------------------------- Películas y Series

  // Películas y Series como en las teles: destacado arriba y filas que se deslizan con el dedo.
  function vodTab(kind) {
    var ak = kind === 'movie' ? 'vod' : 'series', series = kind !== 'movie';
    var hero = h('<div class="mhero"><div class="bg"></div><div class="info"><div class="kicker">DESTACADO</div><h2>Cargando…</h2>' +
      '<div class="meta"></div><div class="acts"><button class="btn sm" id="hp">' + (series ? '▶ Ver episodios' : '▶ Ver') + '</button>' +
      '<button class="btn soft sm" id="hd">Detalles</button></div><div class="dots"></div></div></div>');
    view.appendChild(hero);
    var slides = [], slide = 0, heroTimer = null, fromTop = false, firstList = true;
    function setHero(it) {
      q(hero, 'h2').textContent = clean(it.name);
      var y = (/((?:19|20)\d{2})\s*\)?\s*$/.exec(it.name || '') || [])[1] || '';
      q(hero, '.meta').innerHTML = [it.rating ? '<b>★ ' + Number(it.rating).toFixed(1) + '</b>' : '', y, Titles.language(it.name) || ''].filter(Boolean).join('<span>·</span>');
      var bg = q(hero, '.bg'), src = it.tmdbBackdrop || it.backdrop || it.icon;
      bg.style.backgroundImage = src ? 'url("' + Api.webUrl(src) + '")' : '';
      bg.classList.toggle('poster-bg', !(it.tmdbBackdrop || it.backdrop));
      Array.prototype.forEach.call(q(hero, '.dots').children, function (d, i) { d.classList.toggle('on', i === slide); });
    }
    function setSlides(list) {
      var seenK = {};
      slides = list.filter(function (it) { var k = clean(it.name).toLowerCase(); if (!it.icon || seenK[k]) return false; seenK[k] = 1; return true; }).slice(0, 6);
      if (!slides.length) slides = list.slice(0, 1);
      if (!slides.length) return;
      slide = 0;
      q(hero, '.dots').innerHTML = slides.length > 1 ? slides.map(function () { return '<span></span>'; }).join('') : '';
      setHero(slides[0]);
      clearInterval(heroTimer);
      if (slides.length > 1) heroTimer = setInterval(function () {
        if (!hero.isConnected) { clearInterval(heroTimer); return; }
        if (player || sheet || page) return;
        slide = (slide + 1) % slides.length; setHero(slides[slide]);
      }, 8000);
    }
    tap(q(hero, '#hp'), function () { var it = slides[slide]; if (!it) return; if (series) detail(it); else play([it], 0); });
    tap(q(hero, '#hd'), function () { var it = slides[slide]; if (it) detail(it); });
    tap(q(hero, '.bg'), function () { var it = slides[slide]; if (it) detail(it); });
    // Si no hay «Top 10» (sin TMDB), el destacado sale de lo mejor valorado de lo recién añadido.
    function heroFallback(list) {
      if (firstList && !fromTop && list.length) {
        firstList = false;
        setSlides(list.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }));
      }
      return list;
    }

    // Continuar viendo
    var cont = Store.continueWatching(series ? 'episode' : 'movie').filter(function (c) { return !Api.hiddenItem(c.item); });
    if (cont.length) {
      addRow('Continuar viendo', cont.length, Promise.resolve(cont), function (p) {
        var it = p.item, w = wide(it, null, Math.round(p.ms / p.dur * 100));
        var mins = Math.round(Math.max(0, p.dur - p.ms) / 60000);
        if (mins) q(w, '.t').innerHTML = esc(clean(it.name)) + '<small>Quedan ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') + '</small>';
        tap(w, function () { if (it.type === 'episode' && it._list) play(it._list, it._i); else play([it], 0); });
        return w;
      }, true);
    }
    var favs = Api.safeList(Store.favorites(kind));
    if (favs.length) addRow('Mi lista', favs.length, Promise.resolve(favs), poster);
    becauseRows(kind, 2);
    if (series && window.Extras) newEpisodesRow();
    if (hasTmdb()) { if (!series) sagasRow(); if (!Api.kidsMode()) upcomingRow(kind); }
    // Top 10 de hoy (TMDB): alimenta también el destacado.
    if (window.Popular) {
      addRow('Top 10 de hoy', 0, Popular.row(series).then(function (l) {
        if (l.length) { fromTop = true; setSlides(l); }
        return l.slice(0, 10);
      }), function (it, i) {
        var w = h('<div class="ranked"><span class="rank">' + (i + 1) + '</span></div>'), p = poster(it);
        w.appendChild(p); w._load = p._load; return w;
      });
    }
    addRow('Añadidos recientemente', 0, Api.recentlyAdded(ak).then(heroFallback), function (it) {
      var w = wide(it, 'NUEVO'); tap(w, function () { detail(it); }); return w;
    }, true);
    // «Estrenos» propio solo si el proveedor no tiene ya una categoría de estrenos (como en las teles).
    var estrenos = addRow('Estrenos', 0, null, function (it) { var w = wide(it, 'ESTRENO'); tap(w, function () { detail(it); }); return w; }, true, function () {
      return Api.categories(ak).then(function (cats) {
        return cats.some(function (c) { return /^estrenos\b/i.test(c.name); }) ? [] : Api.newReleases(ak);
      });
    });
    if (window.Popular) Api.smartRows(ak).forEach(function (d) { addRow(d.title, 0, null, poster, false, function () { return Popular.discover(d); }); });
    // Categorías del proveedor: cada una es una fila (se carga al acercarse).
    var catBox = h('<div><div class="spin"></div></div>');
    view.appendChild(catBox);
    Api.categories(ak).then(function (cats) {
      catBox.innerHTML = '';
      if (!cats.length) { catBox.innerHTML = '<div class="empty">' + (series ? 'No hay series.' : 'No hay películas.') + '</div>'; return; }
      cats.forEach(function (c) {
        addRow(c.name, 0, null, poster, false, function () { return (series ? Api.seriesList(c.id) : Api.vodStreams(c.id)).then(heroFallback); }, catBox);
      });
    }, function (e) { catBox.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  /** Fila con título, número y «Ver todo». [lazy]: función que carga la lista al acercarse. */
  function addRow(title, count, promise, make, isWide, lazy, parent) {
    var sec = h('<div class="mrow"><div class="sec"><span class="tt">' + esc(title) + '</span><small></small><button class="all hidden">Ver todo</button></div>' +
      '<div class="row' + (isWide ? ' wide-row' : '') + '"><div class="ph"></div><div class="ph"></div><div class="ph"></div></div></div>');
    (parent || view).appendChild(sec);
    var row = q(sec, '.row'), started = false;
    function go() {
      if (started) return; started = true;
      (promise || lazy()).then(function (list) {
        list = list || [];
        if (!list.length) { sec.parentNode && sec.parentNode.removeChild(sec); return; }
        q(sec, 'small').textContent = (count || list.length) + (list.length === 1 ? ' título' : ' títulos');
        row.innerHTML = '';
        list.slice(0, 20).forEach(function (it, i) { var el = make(it, i); row.appendChild(el); watch(el); });
        if (list.length > 6 && !isWide || list.length > 20) {
          var all = q(sec, '.all'); all.classList.remove('hidden');
          tap(all, function () { openPage(title, list); });
        }
      }, function () { sec.parentNode && sec.parentNode.removeChild(sec); });
    }
    if (promise || !lazy || !rowSeen) go();
    else { sec._go = go; rowSeen.observe(sec); }
    return sec;
  }
  var rowSeen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { rowSeen.unobserve(e.target); if (e.target._go) e.target._go(); } });
  }, { rootMargin: '600px' }) : null;

  /** Tarjeta horizontal (Continuar, Añadidos, Estrenos). */
  function wide(it, badge, progress) {
    var img = it.tmdbBackdrop || it.backdrop || it.image || it.icon;
    var w = h('<div class="wide">' + (badge ? '<span class="badge">' + badge + '</span>' : '') +
      (it._langs && it._versions && it._versions.length > 1 ? '<span class="lang">' + esc(it._langs.join(' · ')) + '</span>' : Titles.language(it.name) ? '<span class="lang">' + esc(Titles.language(it.name)) + '</span>' : '') +
      '<span class="t">' + esc(clean(it.name)) + '</span>' + (progress ? '<span class="p" style="width:' + progress + '%"></span>' : '') + '</div>');
    if (img) { var im = new Image(); im.onload = function () { w.style.backgroundImage = 'url("' + Api.webUrl(img) + '")'; }; w._load = function () { im.src = Api.webUrl(img); }; }
    return w;
  }

  /** Descargas: lo bajado (se ve sin internet) y lo que se está bajando, con su barra. */
  function downloadsPage() {
    closePage();
    page = h('<div class="page"><div class="phead"><button class="pback" aria-label="Atrás">' + svg('back') + '</button><b>Descargas</b></div>' +
      '<div class="pbody"><p class="dl-note">Se guardan en este navegador y se ven sin internet. «Guardar en el equipo» las copia a Archivos.</p><div class="dl-list"></div></div></div>');
    document.body.appendChild(page);
    var me = page, box = q(page, '.dl-list'), rows = {};
    var off = Downloads.onChange(function (d, list) { if (!me.isConnected) { off(); return; } draw(list); });
    tap(q(page, '.pback'), function () { off(); closePage(); });
    function title(d) { var m = d.meta || {}; return m.type === 'episode' ? (m.seriesName || '') + (m.season ? ' · T' + m.season + ' E' + m.num : '') : (m.title || d.name); }
    function act(d) {
      var opts = [];
      if (d.state === 'completed') opts.push({ label: 'Ver', action: function () { play([Downloads.playable(d)], 0); } });
      if (d.state === 'progressing' || d.state === 'queued') opts.push({ label: 'Pausar', action: function () { Downloads.pause(d); } });
      if (d.state === 'paused' || d.state === 'interrupted') opts.push({ label: 'Continuar la descarga', action: function () { Downloads.resume(d); } });
      if (d.state === 'completed') opts.push({ label: 'Guardar en el equipo', action: function () { Downloads.showFile(d); } });
      opts.push({ label: d.state === 'completed' ? 'Borrar de este aparato' : 'Cancelar la descarga', action: function () { Downloads.remove(d); } });
      choose(title(d), opts, Downloads.stateText(d));
    }
    function draw(list) {
      var seen = {};
      list.forEach(function (d) {
        seen[d.id] = 1;
        var r = rows[d.id];
        if (!r) {
          var m = d.meta || {};
          r = rows[d.id] = h('<div class="dl-row"><div class="th"></div><div class="tx"><b></b><span class="st"></span><div class="bar"><i></i></div></div></div>');
          if (m.backdrop || m.icon) q(r, '.th').style.backgroundImage = 'url("' + Api.webUrl(m.backdrop || m.icon) + '")';
          tap(r, function () {
            var x = r._d;
            if (x.state === 'completed') play([Downloads.playable(x)], 0);
            else if (x.state === 'paused' || x.state === 'interrupted') Downloads.resume(x);
            else act(x);
          });
          longPress(r, function () { act(r._d); });
          box.appendChild(r);
        }
        r._d = d;
        q(r, 'b').textContent = title(d) + (d.meta && d.meta.type === 'episode' && d.meta.title ? ' · ' + d.meta.title : '');
        q(r, '.st').textContent = Downloads.stateText(d);
        q(r, '.bar i').style.width = (d.state === 'completed' ? 100 : d.total ? Math.floor(d.received / d.total * 100) : 0) + '%';
        r.classList.toggle('done', d.state === 'completed');
      });
      Object.keys(rows).forEach(function (id) { if (!seen[id]) { var r = rows[id]; delete rows[id]; if (r.parentNode) r.parentNode.removeChild(r); } });
      var empty = q(box, '.empty');
      if (!list.length && !empty) box.appendChild(h('<div class="empty">Todavía no has descargado nada. En la ficha de una película o de un episodio pulsa ⬇.</div>'));
      if (list.length && empty) empty.parentNode.removeChild(empty);
    }
    Downloads.all().then(draw);
  }

  /** «Ver todo»: la lista completa en una página encima (con su botón Atrás). */
  var page = null;
  function closePage() { if (page && page.parentNode) page.parentNode.removeChild(page); page = null; }
  function openPage(title, list) {
    closePage();
    page = h('<div class="page"><div class="phead"><button class="pback" aria-label="Atrás">' + svg('back') + '</button><b>' + esc(title) + '</b></div><div class="pbody"></div></div>');
    document.body.appendChild(page);
    tap(q(page, '.pback'), closePage);
    posterGrid(q(page, '.pbody'), list.map(function (x) { return x.item || x; }));
  }

  function poster(it) {
    var langs = it._langs && it._versions && it._versions.length > 1 && it._langs.length ? it._langs : null;
    var el = h('<div class="poster"><span class="t">' + esc(clean(it.name)) + '</span>' + (it.rating ? '<span class="r">★ ' + Number(it.rating).toFixed(1) + '</span>' : '') +
      (Store.isFav(it.type, it.id) ? '<span class="fv">★</span>' : '') +
      (langs ? '<span class="lgs">' + langs.map(function (l) { return '<i>' + esc(l) + '</i>'; }).join('') + '</span>' : '') + '</div>');
    if (it.icon) {
      var img = new Image();
      img.onload = function () { el.style.backgroundImage = 'url("' + Api.webUrl(it.icon) + '")'; el.classList.add('has-img'); };
      el._load = function () { img.src = Api.webUrl(it.icon); };
    }
    tap(el, function () { detail(it); });
    return el;
  }
  var lazy = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { lazy.unobserve(e.target); if (e.target._load) e.target._load(); } });
  }, { rootMargin: '400px' }) : null;
  function watch(el) { if (lazy) lazy.observe(el); else if (el._load) el._load(); }

  function posterGrid(box, list) {
    box.innerHTML = '';
    if (!list.length) { box.innerHTML = '<div class="empty">No hay nada en esta categoría.</div>'; return; }
    var grid = h('<div class="grid"></div>'), btn = h('<div class="more"><button class="btn soft">Ver más</button></div>'), shown = 0;
    box.appendChild(grid); box.appendChild(btn);
    function more() {
      list.slice(shown, shown + PAGE).forEach(function (it) { var p = poster(it); grid.appendChild(p); watch(p); });
      shown += PAGE;
      btn.classList.toggle('hidden', shown >= list.length);
    }
    tap(q(btn, 'button'), more);
    more();
  }

  // ---------------------------------------------------------------- ficha

  var sheet = null;
  function closeSheet() { if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet); sheet = null; }
  function detail(it) {
    closeSheet();
    var series = it.type === 'series';
    sheet = h('<div class="sheet"><button class="close" aria-label="Cerrar">' + svg('back') + '</button><div class="hero"></div><div class="body">' +
      '<div class="kicker">' + (series ? 'SERIE' : 'PELÍCULA') + '</div><h3>' + esc(clean(it.name)) + '</h3><div class="meta"></div><div class="acts" style="display:flex;gap:10px"></div><div class="plot"></div><div class="extra"></div></div></div>');
    document.body.appendChild(sheet);
    var self = sheet;
    tap(q(sheet, '.close'), closeSheet);
    if (it.backdrop || it.icon) q(sheet, '.hero').style.backgroundImage = 'url("' + Api.webUrl(it.backdrop || it.icon) + '")';
    var acts = q(sheet, '.acts'), extra = q(sheet, '.extra');
    var favBtn = h('<button class="btn soft"></button>');
    function favText() { favBtn.textContent = Store.isFav(it.type, it.id) ? '✓ En mi lista' : '+ Mi lista'; }
    favText();
    tap(favBtn, function () { Store.toggleFav(it.type, { type: it.type, id: it.id, name: it.name, icon: it.icon, rating: it.rating, ext: it.ext }); favText(); });
    extra.innerHTML = '<div class="spin"></div>';
    // Otras versiones del mismo título (idioma, calidad, otra lista).
    function versionsBtn() {
      Api.versionsOf(it).then(function (vs) {
        if (sheet !== self || !vs || vs.length < 2) return;
        var many = {}; vs.forEach(function (v) { many[v.src || ''] = 1; }); many = Object.keys(many).length > 1;
        var cur = Titles.language(it.name);
        var b = h('<button class="btn soft vbtn">' + svg('lang') + (cur ? Api.langShort(cur) : 'Versión') + ' · ' + vs.length + '</button>');
        tap(b, function () {
          choose('Elige la versión', vs.map(function (v) {
            var l = Titles.language(v.name) || 'Idioma sin indicar';
            var qy = /(^|[^a-z0-9])(4k|uhd|2160p?)([^a-z0-9]|$)/i.test(v.name || '') ? '4K' : /(^|[^a-z0-9])(fhd|1080p?)([^a-z0-9]|$)/i.test(v.name || '') ? 'Full HD' : '';
            var src = many ? (Api.sources().filter(function (x) { return x.key === (v.src || ''); })[0] || {}).name : '';
            return { label: (v.id === it.id ? '✓ ' : '') + [l, qy, src].filter(Boolean).join(' · '), action: function () { if (v.id !== it.id) detail(v); } };
          }), 'Mismo título en otros idiomas, calidades o listas.');
        });
        acts.appendChild(b);
      });
    }
    (series ? Api.seriesInfo(it.id) : Api.vodInfo(it.id)).then(function (info) {
      if (sheet !== self) return;
      if (info.backdrop) q(sheet, '.hero').style.backgroundImage = 'url("' + Api.webUrl(info.backdrop) + '")';
      var meta = [];
      if (info.year) meta.push(String(info.year).substring(0, 4));
      if (info.rating || it.rating) meta.push('<b>★ ' + Number(info.rating || it.rating).toFixed(1) + '</b>');
      if (info.duration) meta.push(esc(info.duration));
      if (info.genre) meta.push(esc(info.genre));
      q(sheet, '.meta').innerHTML = meta.join('<span>·</span>');
      q(sheet, '.plot').textContent = info.plot || it.plot || '';
      extra.innerHTML = info.cast ? '<div class="meta">Reparto: ' + esc(String(info.cast).split(',').slice(0, 6).join(', ')) + '</div>' : '';
      versionsBtn();
      if (!series) {
        var key = 'movie:' + it.id, pos = Store.position(key);
        var playBtn = h('<button class="btn">' + (pos > 60000 ? 'Continuar · ' + Math.round(pos / 60000) + ' min' : '▶ Ver') + '</button>');
        tap(playBtn, function () { play([it], 0); });
        acts.appendChild(playBtn); acts.appendChild(favBtn);
        if (window.Downloads && Downloads.available()) {
          var dlBtn = h('<button class="btn soft">⬇ Descargar</button>');
          tap(dlBtn, function () { Downloads.start(it).then(function (t) { toast(t); }, function (e) { toast('No se pudo descargar: ' + e.message); }); });
          acts.appendChild(dlBtn);
        }
        return;
      }
      acts.appendChild(favBtn);
      var seasons = info.seasons || [];
      if (window.Extras) Extras.seenSeries(it.id, info);
      if (!seasons.length) { extra.innerHTML += '<div class="empty">Esta serie no tiene episodios.</div>'; return; }
      var bar = h('<div class="seasons"></div>'), list = h('<div></div>');
      extra.appendChild(bar); extra.appendChild(list);
      seasons.forEach(function (s, k) {
        var b = h('<button class="chip">Temporada ' + esc(s.num) + '</button>');
        tap(b, function () { pick(k); });
        bar.appendChild(b);
      });
      function pick(k) {
        Array.prototype.forEach.call(bar.children, function (x, j) { x.classList.toggle('on', j === k); });
        list.innerHTML = '';
        var eps = seasons[k].episodes.map(function (e) { e.seriesName = it.name; e.icon = e.image || it.icon; return e; });
        eps.forEach(function (e, i) {
          var pr = Store.progress('episode:' + e.id);
          var row = h('<div class="ep"><div class="th"><i style="width:' + Math.round(pr * 100) + '%"></i></div><div><b>' + e.num + '. ' + esc(clean(e.name)) + '</b><span>' + esc(e.plot || '') + '</span></div></div>');
          if (e.image || it.backdrop || it.icon) q(row, '.th').style.backgroundImage = 'url("' + Api.webUrl(e.image || it.backdrop || it.icon) + '")';
          tap(row, function () { play(eps, i); });
          // Descargar el episodio (el navegador lo guarda; en iPhone, en la app Archivos).
          if (window.Downloads && Downloads.available()) {
            var dl = h('<button class="epdl" aria-label="Descargar episodio">⬇</button>');
            dl.addEventListener('click', function (ev) { ev.stopPropagation(); Downloads.start(e).then(function (t) { toast(t); }, function (x) { toast('No se pudo descargar: ' + x.message); }); });
            row.appendChild(dl);
          }
          list.appendChild(row);
        });
      }
      pick(0);
    }, function (e) { if (sheet === self) extra.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }

  // ---------------------------------------------------------------- buscar

  var index = null;
  function searchTab() {
    var top = h('<div class="search"><input type="search" placeholder="Canales, películas o series" autocomplete="off" autocorrect="off"></div>');
    var res = h('<div><div class="empty">Escribe al menos 2 letras.</div></div>');
    view.appendChild(top); view.appendChild(res);
    var input = q(top, 'input'), timer = null;
    if (!index) index = Promise.all([Api.liveStreams(null), Api.vodStreams(null), Api.seriesList(null)].map(function (p) { return p.catch(function () { return []; }); }));
    function norm(s) { return clean(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var t = norm(input.value.trim());
        if (t.length < 2) { res.innerHTML = '<div class="empty">Escribe al menos 2 letras.</div>'; return; }
        spinner(res);
        index.then(function (all) {
          if (norm(input.value.trim()) !== t) return;
          var f = function (l) { return l.filter(function (x) { return norm(x.name).indexOf(t) >= 0; }); };
          var live = f(all[0]).slice(0, 30), vod = Api.collapse(f(all[1]).slice(0, 300)).slice(0, 30), ser = Api.collapse(f(all[2]).slice(0, 300)).slice(0, 30);
          res.innerHTML = '';
          if (!live.length && !vod.length && !ser.length) { res.innerHTML = '<div class="empty">Nada encontrado.</div>'; return; }
          if (live.length) { res.appendChild(h('<div class="sec">Canales</div>')); var b = h('<div></div>'); res.appendChild(b); channelList(b, live); }
          [[vod, 'Películas'], [ser, 'Series']].forEach(function (g) {
            if (!g[0].length) return;
            res.appendChild(h('<div class="sec">' + g[1] + '</div>'));
            var row = h('<div class="row"></div>');
            g[0].forEach(function (it) { var p = poster(it); row.appendChild(p); watch(p); });
            res.appendChild(row);
          });
        });
      }, 250);
    });
    if (window.Extras && Extras.voiceAvailable()) {
      var mic = h('<button class="mic" aria-label="Buscar por voz"><svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5.3-3a5.3 5.3 0 0 1-10.6 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-1.7z"/></svg></button>');
      top.appendChild(mic);
      tap(mic, function () {
        var on = Extras.listen(function (t) {
          input.value = t;
          input.dispatchEvent(new Event('input'));
        }, function (err) { mic.classList.remove('on'); if (err && err !== 'aborted') toast(Extras.voiceError(err)); });
        mic.classList.toggle('on', on);
      });
    }
    setTimeout(function () { input.focus(); }, 50);
  }

  // ---------------------------------------------------------------- cuenta

  // Cuenta: los mismos apartados que los Ajustes de las teles (título + explicación).
  function meTab() {
    var acc = Store.account() || {};
    var box = h('<div class="settings"><h2 class="ptitle">Ajustes</h2></div>');
    function item(title, sub, fn, cls) {
      var r = h('<button class="srow' + (cls ? ' ' + cls : '') + '"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></button>');
      if (fn) tap(r, fn); else r.disabled = true;
      box.appendChild(r);
      return r;
    }
    item(acc.ixtv ? (acc.name || 'Cuenta IxTV') : 'Lista propia',
      acc.ixtv ? (acc.expires ? 'Caduca el ' + Ixtv.expiryText(acc) : 'Cuenta IxTV') +
        (acc.maxDevices && window.Sync ? ' · ' + Sync.devicesText(acc.devices, acc.maxDevices) : '') : String(acc.server || '').replace(/^https?:\/\//, ''), null, 'head');
    if (acc.ixtv) item('Renovar suscripción', 'Paga en la tienda con tu misma cuenta: el código no cambia y la app se actualiza sola.', function () {
      try { window.open(Ixtv.renewUrl(), '_blank'); } catch (e) { location.href = Ixtv.renewUrl(); }
    });
    item('Recargar listas', 'Vuelve a pedir canales, películas y series al proveedor.', function () {
      Api.clearCache(); index = null; toast('Actualizando listas…'); if (acc.ixtv) Ixtv.check();
    });
    function ask(t) { var v = window.prompt(t) || ''; return /^\d{4}$/.test(v) ? v : (v ? (toast('El PIN son 4 números'), '') : ''); }
    var par = item('Control parental', '', function () {
      if (Parental.unlocked()) { Parental.lock(); index = null; parText(); toast('Contenido para adultos oculto'); return; }
      if (!Parental.hasPin()) {
        var a = ask('Crea un PIN de 4 números para el contenido para adultos'); if (!a) return;
        var b = ask('Repite el PIN'); if (!b) return;
        if (a !== b) { toast('Los PIN no coinciden'); return; }
        Parental.setPin(a);
      } else {
        var p = ask('Escribe tu PIN (si lo olvidaste, cierra sesión y vuelve a entrar)'); if (!p) return;
        if (!Parental.check(p)) { toast('PIN incorrecto'); return; }
      }
      Parental.unlock(); index = null; parText(); toast('Visible hasta que cierres la app');
    });
    function parText() { q(par, 'small').textContent = Parental.unlocked() ? 'Contenido para adultos visible. Toca para ocultarlo.' : 'Contenido para adultos oculto. Toca para verlo con tu PIN.'; }
    parText();
    if (acc.ixtv && window.Sync) {
      var sy = item('Sincronizar entre aparatos', '', function () { Sync.choose(false, syText); });
      var syText = function () {
        var p = Sync.profile();
        q(sy, 'small').textContent = p ? 'Perfil «' + p + '»: favoritos y «Continuar viendo» compartidos con los aparatos del mismo perfil.'
          : p === '' ? 'Desactivado: lo de este aparato se queda solo aquí.' : 'Sin elegir: toca para elegir un perfil.';
      };
      syText();
    }
    item('Borrar historial y «Continuar viendo»', 'Los favoritos se conservan.', function () {
      if (!window.confirm('¿Borrar el historial y «Continuar viendo»?')) return;
      Store.set('recent', []); Store.set('pos', {}); toast('Historial borrado');
    });
    item('Versión para pantalla grande', 'La de las teles y el ordenador, con guía de programación.', function () { location.href = '../?tv=1'; });
    if (IOS && !navigator.standalone) item('Tenerla como app', 'En Safari pulsa Compartir y luego «Añadir a pantalla de inicio».', null);
    item('Cerrar sesión', 'Desconecta este dispositivo de tu cuenta.', function () {
      if (!window.confirm('¿Cerrar sesión en este dispositivo?')) return;
      Ixtv.logout(); Store.logout(); Api.clearCache(); index = null; login();
    }, 'danger');
    box.appendChild(h('<p class="note">IxTV Player es un reproductor: no incluye canales ni contenido.</p>'));
    view.appendChild(box);
  }

  // ---------------------------------------------------------------- reproductor (el de Safari)

  var player = null;
  // Pantalla encendida mientras el reproductor está abierto (si no, el iPhone se apaga solo).
  var wake = null;
  function awake(on) {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    if (on && !wake && !document.hidden) {
      navigator.wakeLock.request('screen').then(function (l) {
        if (!player) { l.release(); return; }
        wake = l;
        l.addEventListener('release', function () { if (wake === l) wake = null; });
      }, function () { /* no lo deja */ });
    } else if (!on && wake) { var l = wake; wake = null; try { l.release(); } catch (e) { /* nada */ } }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && player) awake(true); });

  function closePlayer() {
    if (!player) return;
    awake(false);
    saveNow();
    var v = q(player.el, 'video');
    try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* nada */ }
    player.el.parentNode.removeChild(player.el);
    clearInterval(player.timer); clearTimeout(player.idle);
    player = null;
    if (current === 'movies' || current === 'series') show(current); // "Continuar viendo" al día
  }
  function posKey(it) { return it.type + ':' + it.id; }
  function saveNow() {
    if (!player) return;
    var it = player.list[player.i], v = q(player.el, 'video');
    if (it.type === 'live' || !v.duration || !isFinite(v.duration)) return;
    var keep = { type: it.type, id: it.id, name: it.type === 'episode' ? (it.seriesName ? clean(it.seriesName) + ' · ' : '') + 'T' + it.season + ' E' + it.num : it.name,
      icon: it.icon, image: it.image, ext: it.ext };
    Store.savePosition(posKey(it), v.currentTime * 1000, v.duration * 1000, keep);
  }

  function play(list, i) {
    closePlayer();
    var el = h('<div class="player"><div class="pbar"><button class="close" aria-label="Cerrar">' + svg('back') + '</button>' +
      '<div class="tt"><b></b><span></span></div></div><video playsinline controls autoplay></video><div class="pctl"></div></div>');
    document.body.appendChild(el);
    player = { el: el, list: list, i: i, timer: null, idle: null };
    awake(true);
    tap(q(el, '.close'), closePlayer);
    var ctl = q(el, '.pctl');
    if (list[i].type === 'live' && list.length > 1) {
      var prev = h('<button>' + svg('up') + 'Anterior</button>'), next = h('<button>' + svg('down') + 'Siguiente</button>');
      tap(prev, function () { go(-1); }); tap(next, function () { go(1); });
      ctl.appendChild(prev); ctl.appendChild(next);
    } else if (list[i].type === 'episode' && list.length > 1) {
      var nx = h('<button>Siguiente episodio</button>');
      tap(nx, function () { if (player.i < player.list.length - 1) { saveNow(); load(player.i + 1); } });
      ctl.appendChild(nx);
    } else ctl.classList.add('hidden');
    function go(d) { var n = player.list.length; load((player.i + d + n) % n); }
    var v = q(el, 'video');
    v.addEventListener('error', function () {
      var it = player && player.list[player.i];
      if (!it) return;
      var odd = it.type !== 'live' && /^(mkv|avi|wmv|flv)$/i.test(it.ext || '');
      msg(odd ? 'Este formato (' + it.ext.toUpperCase() + ') no se puede ver en el iPhone. Prueba otra versión o la app de ordenador o tele.'
        : it.type === 'live' ? 'No se puede reproducir este canal ahora. Prueba otro o vuelve en un momento.' : 'No se puede reproducir este vídeo.');
    });
    v.addEventListener('playing', function () { msg(''); });
    v.addEventListener('ended', function () {
      var it = player.list[player.i];
      saveNow();
      if (it.type === 'episode' && player.i < player.list.length - 1) load(player.i + 1);
    });
    // En horizontal los controles se esconden solos; un toque los enseña.
    function wake() { el.classList.remove('idle'); clearTimeout(player.idle); player.idle = setTimeout(function () { if (player) el.classList.add('idle'); }, 3500); }
    el.addEventListener('touchstart', wake, { passive: true });
    wake();
    player.timer = setInterval(saveNow, 10000);
    load(i);
  }
  function msg(text) {
    var m = q(player.el, '.pmsg');
    if (!text) { if (m) m.parentNode.removeChild(m); return; }
    if (!m) { m = h('<div class="pmsg"></div>'); player.el.appendChild(m); }
    m.textContent = text;
  }
  function load(i) {
    player.i = i;
    var it = player.list[i], v = q(player.el, 'video');
    msg('');
    var ep = it.type === 'episode' && it.seriesName;
    q(player.el, '.tt b').textContent = ep ? clean(it.seriesName) + ' · T' + it.season + ' E' + it.num : clean(it.name);
    q(player.el, '.tt span').textContent = ep ? clean(it.name) : it.type === 'live' ? 'En directo' : '';
    if (it.type === 'live') {
      Api.shortEpg(it.id).then(function (l) { var p = nowOf(l); if (player && player.list[player.i] === it && p) q(player.el, '.tt span').textContent = 'Ahora: ' + p.title; });
    }
    // Directos en HLS (.m3u8): Safari los reproduce sin nada más.
    v.src = Api.streamUrl(it, it.type === 'live');
    var start = it.type === 'live' ? 0 : Store.position(posKey(it)) / 1000;
    if (start > 5) v.addEventListener('loadedmetadata', function once() { v.removeEventListener('loadedmetadata', once); try { v.currentTime = start; } catch (e) { /* nada */ } });
    var pr = v.play();
    if (pr && pr.catch) pr.catch(function () { /* el usuario pulsará play */ });
  }

  // ---------------------------------------------------------------- "Añadir a pantalla de inicio"

  function installHint() {
    if (!IOS || navigator.standalone || Store.get('m.installHide', false) || document.querySelector('.install')) return;
    var b = h('<div class="install"><img src="img/icon-180.png" alt=""><div style="flex:1">Instala IxTV: pulsa <svg viewBox="0 0 24 24"><path d="' + ICON.share +
      '"/></svg> <b>Compartir</b> y luego <b>Añadir a pantalla de inicio</b>.</div><button aria-label="Cerrar">×</button></div>');
    tap(q(b, 'button'), function () { Store.set('m.installHide', true); b.parentNode.removeChild(b); });
    document.body.appendChild(b);
  }

  // ---------------------------------------------------------------- arranque

  var acc = Store.account();
  if (acc) { Api.setAccount(acc); shell(); if (acc.ixtv) Ixtv.check(); } else login();
})();
