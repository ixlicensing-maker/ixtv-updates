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
      '<div class="pfme-grid"></div><button class="btn pfme-save">Guardar</button><button class="pfm-x">Cancelar</button></div>';
    var input = el.querySelector('input'), prev = el.querySelector('.pfme-prev'), grid = el.querySelector('.pfme-grid');
    input.value = m0.name || '';
    function draw() { prev.innerHTML = avatar(m0.look(input.value || m0.name, chosen)); }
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
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', share: 'M12 3v12M7 8l5-5 5 5M5 13v8h14v-8'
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

  var view = null, current = '';
  var TABS = [['live', 'TV', 'tv'], ['movies', 'Películas', 'film'], ['series', 'Series', 'series'], ['search', 'Buscar', 'search'], ['me', 'Cuenta', 'user']];
  function shell() {
    M.innerHTML = '';
    var el = h('<div class="shell"><div class="head"><img src="img/logo.png" alt="IxTV Player"><button class="prof-btn hidden" aria-label="Perfil"></button></div><div class="view"></div><nav class="tabs"></nav></div>');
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
    view = q(el, '.view');
    var nav = q(el, '.tabs');
    TABS.forEach(function (t) {
      var b = h('<button data-t="' + t[0] + '">' + svg(t[2]) + t[1] + '</button>');
      tap(b, function () { if (current === t[0]) { view.scrollTop = 0; return; } show(t[0]); });
      nav.appendChild(b);
    });
    show(Store.get('m.tab', 'live'));
    installHint();
  }
  function show(tab) {
    closePage();
    current = tab;
    Store.set('m.tab', tab);
    Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === tab); });
    view.innerHTML = ''; view.scrollTop = 0;
    ({ live: liveTab, movies: function () { vodTab('movie'); }, series: function () { vodTab('series'); }, search: searchTab, me: meTab })[tab]();
  }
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
      (Titles.language(it.name) ? '<span class="lang">' + esc(Titles.language(it.name)) + '</span>' : '') +
      '<span class="t">' + esc(clean(it.name)) + '</span>' + (progress ? '<span class="p" style="width:' + progress + '%"></span>' : '') + '</div>');
    if (img) { var im = new Image(); im.onload = function () { w.style.backgroundImage = 'url("' + Api.webUrl(img) + '")'; }; w._load = function () { im.src = Api.webUrl(img); }; }
    return w;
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
    var el = h('<div class="poster"><span class="t">' + esc(clean(it.name)) + '</span>' + (it.rating ? '<span class="r">★ ' + Number(it.rating).toFixed(1) + '</span>' : '') +
      (Store.isFav(it.type, it.id) ? '<span class="fv">★</span>' : '') + '</div>');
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
      if (!series) {
        var key = 'movie:' + it.id, pos = Store.position(key);
        var playBtn = h('<button class="btn">' + (pos > 60000 ? 'Continuar · ' + Math.round(pos / 60000) + ' min' : '▶ Ver') + '</button>');
        tap(playBtn, function () { play([it], 0); });
        acts.appendChild(playBtn); acts.appendChild(favBtn);
        return;
      }
      acts.appendChild(favBtn);
      var seasons = info.seasons || [];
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
          var f = function (l) { return l.filter(function (x) { return norm(x.name).indexOf(t) >= 0; }).slice(0, 30); };
          var live = f(all[0]), vod = f(all[1]), ser = f(all[2]);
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
