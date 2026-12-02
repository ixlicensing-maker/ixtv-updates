/*
 * IxTV Player para iPhone y móviles (web instalable en la pantalla de inicio).
 * Usa el mismo código de listas y cuenta IxTV que la app de las teles (api.js, store.js…);
 * aquí solo va la interfaz táctil y el reproductor del propio iPhone (vídeo de Safari).
 */
(function () {
  'use strict';
  var M = document.getElementById('m');
  var esc = Titles.esc, clean = Titles.clean;
  var IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var PAGE = 60;

  // ---------------------------------------------------------------- piezas que espera api.js (Ixtv.check)
  window.UI = { toast: toast, choose: function (title, opts, msg) { if (window.confirm(title + (msg ? '\n\n' + msg : ''))) opts[0].action(); } };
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

  function login(msg) {
    closePlayer(); closeSheet();
    M.innerHTML = '';
    var el = h('<div class="login"><img src="img/logo.png" alt="IxTV Player">' +
      '<div><h1>Entra en IxTV</h1><p>Escribe el código de tu cuenta IxTV.<br>Lo tienes en tu área de cliente de la tienda.</p></div>' +
      '<div class="form" id="f-code"><input class="field code" id="code" placeholder="IX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false">' +
      '<button class="btn full" id="go">Entrar</button></div>' +
      '<div class="form hidden" id="f-own"><input class="field" id="srv" placeholder="Servidor (http://…)" autocapitalize="none" autocorrect="off" inputmode="url">' +
      '<input class="field" id="usr" placeholder="Usuario" autocapitalize="none" autocorrect="off"><input class="field" id="pwd" type="password" placeholder="Contraseña">' +
      '<button class="btn full" id="go2">Entrar</button></div>' +
      '<div class="err" id="err"></div><button class="link" id="sw">Usar mi propia lista Xtream</button></div>');
    M.appendChild(el);
    var err = q(el, '#err'), own = false, busy = false;
    if (msg) err.textContent = msg;
    tap(q(el, '#sw'), function () {
      own = !own;
      q(el, '#f-code').classList.toggle('hidden', own); q(el, '#f-own').classList.toggle('hidden', !own);
      q(el, '#sw').textContent = own ? 'Entrar con código IxTV' : 'Usar mi propia lista Xtream';
      err.textContent = '';
    });
    function run(p) {
      if (busy) return; busy = true; err.textContent = 'Entrando…';
      p.then(function () { busy = false; shell(); }, function (e) { busy = false; err.textContent = e.message || 'No se pudo entrar'; });
    }
    tap(q(el, '#go'), function () { run(Ixtv.loginCode(q(el, '#code').value)); });
    q(el, '#code').addEventListener('keydown', function (e) { if (e.keyCode === 13) q(el, '#go').click(); });
    tap(q(el, '#go2'), function () {
      run(Api.login(q(el, '#srv').value, q(el, '#usr').value, q(el, '#pwd').value).then(function (r) {
        Store.setAccount(r.account); Store.set('userInfo', r.info.user_info || {});
      }));
    });
  }

  // ---------------------------------------------------------------- estructura con pestañas

  var view = null, current = '';
  var TABS = [['live', 'TV', 'tv'], ['movies', 'Películas', 'film'], ['series', 'Series', 'series'], ['search', 'Buscar', 'search'], ['me', 'Cuenta', 'user']];
  function shell() {
    M.innerHTML = '';
    var el = h('<div class="shell"><div class="head"><img src="img/logo.png" alt="IxTV Player"></div><div class="view"></div><nav class="tabs"></nav></div>');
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
    img.onload = function () { el.textContent = ''; el.style.backgroundImage = 'url("' + ch.icon + '")'; };
    img.src = ch.icon;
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

  function vodTab(kind) {
    var cont = Store.continueWatching(kind === 'movie' ? 'movie' : 'episode');
    if (cont.length) {
      view.appendChild(h('<div class="sec">Continuar viendo</div>'));
      var row = h('<div class="row"></div>');
      cont.forEach(function (p) {
        var it = p.item, w = h('<div class="wide"><span class="t">' + esc(clean(it.name)) + '</span><span class="p" style="width:' + Math.round(p.ms / p.dur * 100) + '%"></span></div>');
        if (it.image || it.icon) w.style.backgroundImage = 'url("' + (it.image || it.icon) + '")';
        tap(w, function () { if (it.type === 'episode' && it._list) play(it._list, it._i); else play([it], 0); });
        row.appendChild(w);
      });
      view.appendChild(row);
    }
    var box = h('<div></div>');
    var favs = Api.safeList(Store.favorites(kind));
    // Filas inteligentes como chips: lo último subido, estrenos y las de TMDB (Cine latino…).
    var ak = kind === 'movie' ? 'vod' : 'series';
    var extra = [{ id: '__new', name: 'Añadidos recientemente' }, { id: '__estrenos', name: 'Estrenos del año' }];
    if (window.Popular) Api.smartRows(ak).forEach(function (d, i) { extra.push({ id: '__smart' + i, name: d.title, def: d }); });
    if (favs.length) extra.unshift({ id: '__fav', name: '★ Mi lista' });
    chips(kind, extra, function (c) {
      spinner(box);
      var keep = c && (c.id === '__new' || c.id.indexOf('__smart') === 0);
      var p = !c ? Promise.resolve([]) : c.id === '__fav' ? Promise.resolve(favs)
        : c.id === '__new' ? Api.recentlyAdded(ak) : c.id === '__estrenos' ? Api.newReleases(ak)
        : c.def ? Popular.discover(c.def)
        : kind === 'movie' ? Api.vodStreams(c.id) : Api.seriesList(c.id);
      p.then(function (list) {
        if (!keep) list = list.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
        posterGrid(box, list);
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
    });
    view.appendChild(box);
  }

  function poster(it) {
    var el = h('<div class="poster"><span class="t">' + esc(clean(it.name)) + '</span>' + (it.rating ? '<span class="r">★ ' + Number(it.rating).toFixed(1) + '</span>' : '') + '</div>');
    if (it.icon) {
      var img = new Image();
      img.onload = function () { el.style.backgroundImage = 'url("' + it.icon + '")'; el.classList.add('has-img'); };
      el._load = function () { img.src = it.icon; };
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
      '<h3>' + esc(clean(it.name)) + '</h3><div class="meta"></div><div class="acts" style="display:flex;gap:10px"></div><div class="plot"></div><div class="extra"></div></div></div>');
    document.body.appendChild(sheet);
    var self = sheet;
    tap(q(sheet, '.close'), closeSheet);
    if (it.backdrop || it.icon) q(sheet, '.hero').style.backgroundImage = 'url("' + (it.backdrop || it.icon) + '")';
    var acts = q(sheet, '.acts'), extra = q(sheet, '.extra');
    var favBtn = h('<button class="btn soft"></button>');
    function favText() { favBtn.textContent = Store.isFav(it.type, it.id) ? '✓ En mi lista' : '+ Mi lista'; }
    favText();
    tap(favBtn, function () { Store.toggleFav(it.type, { type: it.type, id: it.id, name: it.name, icon: it.icon, rating: it.rating, ext: it.ext }); favText(); });
    extra.innerHTML = '<div class="spin"></div>';
    (series ? Api.seriesInfo(it.id) : Api.vodInfo(it.id)).then(function (info) {
      if (sheet !== self) return;
      if (info.backdrop) q(sheet, '.hero').style.backgroundImage = 'url("' + info.backdrop + '")';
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
          if (e.image || it.backdrop || it.icon) q(row, '.th').style.backgroundImage = 'url("' + (e.image || it.backdrop || it.icon) + '")';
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

  function meTab() {
    var acc = Store.account() || {};
    var box = h('<div class="settings"></div>');
    var lines = acc.ixtv
      ? '<b>' + esc(acc.name || 'Cuenta IxTV') + '</b><small>' + (acc.expires ? 'Caduca el ' + esc(Ixtv.expiryText(acc)) : 'Cuenta IxTV') + '</small>'
      : '<b>Lista propia</b><small>' + esc((acc.server || '').replace(/^https?:\/\//, '')) + '</small>';
    box.appendChild(h('<div class="card">' + lines + '</div>'));
    var reload = h('<button class="btn soft">Actualizar listas</button>');
    tap(reload, function () { Api.clearCache(); index = null; toast('Actualizando listas…'); if (acc.ixtv) Ixtv.check(); });
    var tv = h('<a class="btn soft" href="../?tv=1" style="text-decoration:none">Versión para pantalla grande</a>');
    var out = h('<button class="btn soft" style="color:#FF8A8E">Cerrar sesión</button>');
    tap(out, function () {
      if (!window.confirm('¿Cerrar sesión en este dispositivo?')) return;
      Ixtv.logout(); Store.logout(); Api.clearCache(); index = null; login();
    });
    // Control parental: lo de adultos oculto hasta escribir el PIN (vuelve a bloquearse al cerrar).
    var par = h('<button class="btn soft"></button>');
    function parText() { par.textContent = Parental.unlocked() ? 'Ocultar contenido para adultos' : 'Ver contenido para adultos (PIN)'; }
    function ask(q) { var v = window.prompt(q) || ''; return /^\d{4}$/.test(v) ? v : (v ? (toast('El PIN son 4 números'), '') : ''); }
    tap(par, function () {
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
    parText();
    box.appendChild(reload); box.appendChild(par); box.appendChild(tv); box.appendChild(out);
    if (IOS && !navigator.standalone) box.appendChild(h('<div class="card"><b>Tenerla como app</b><small>En Safari pulsa Compartir y luego "Añadir a pantalla de inicio".</small></div>'));
    box.appendChild(h('<div class="card"><small>IxTV Player es un reproductor: no incluye canales ni contenido.</small></div>'));
    view.appendChild(box);
  }

  // ---------------------------------------------------------------- reproductor (el de Safari)

  var player = null;
  function closePlayer() {
    if (!player) return;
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
