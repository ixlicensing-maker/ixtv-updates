/*
 * Pantallas: inicio de sesión, TV, Películas, Series, fichas, búsqueda y ajustes.
 * Cada pantalla pinta en #screen y devuelve el elemento que debe recibir el foco.
 */
var Screens = (function () {
  'use strict';
  var esc = Titles.esc;
  var h = UI.h, act = UI.act;

  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_INFO = '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';
  var ICON_STAR = '<svg viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';

  function page(screen) {
    var p = h('<div class="page"></div>');
    screen.appendChild(p);
    return p;
  }

  function setBackdrop(url) {
    var b = document.getElementById('backdrop');
    var img = b.querySelector('.bdimg');
    if (!url) { if (img) img.style.opacity = 0; return; }
    if (!img) { img = h('<div class="bdimg"></div>'); b.appendChild(img); }
    img.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    img.style.opacity = '';
  }

  // ================================================================ inicio de sesión

  function login(screen, params) {
    var acc = Store.account() || {};
    var el = h('<div class="login">' +
      '<img class="logo-v" src="img/logo_vertical.png" alt="IxTV Player">' +
      '<div class="card"></div></div>');
    screen.appendChild(el);
    var card = el.querySelector('.card'), polling = 0;
    function alive() { return document.body.contains(el); }

    // 1) Código de cliente IxTV (lo normal): un código trae todas las listas.
    function codeView(msg) {
      polling++;
      card.innerHTML = '<h2>Entra con tu cuenta IxTV</h2>' +
        field('Código de cliente', 'code', '', 'IX-XXXX-XXXX') +
        '<div class="error">' + esc(msg || '') + '</div>' +
        '<div class="buttons"><div class="btn primary focusable" id="code-btn">Entrar</div>' +
        '<div class="btn focusable" id="qr-btn">Entrar con QR</div></div>' +
        '<div class="login-alt focusable" id="own-btn">¿Tienes usuario y contraseña de un proveedor? <b>Usar mi propia lista</b></div>';
      var err = card.querySelector('.error'), input = card.querySelector('input[name=code]'), busy = false;
      act(card.querySelector('#code-btn'), function () {
        if (busy) return;
        busy = true; err.textContent = ''; UI.spinner(true);
        Ixtv.loginCode(input.value).then(function () { UI.spinner(false); App.home(); },
          function (e) { busy = false; UI.spinner(false); err.textContent = e.message; });
      });
      input._submit = function () { card.querySelector('#code-btn')._action(); };
      act(card.querySelector('#qr-btn'), qrView);
      act(card.querySelector('#own-btn'), ownView);
      Nav.focus(input);
      return input;
    }

    // 2) QR: se escanea con el móvil, se entra en la tienda y se aprueba este aparato.
    function qrView() {
      var me = ++polling;
      card.innerHTML = '<h2>Entra con el móvil</h2><div class="qr-wrap"><div class="qr-box"></div>' +
        '<div class="qr-text"><p>1. Escanea el código con la cámara del móvil.</p>' +
        '<p>2. Entra con tu cuenta de la tienda y confirma.</p>' +
        '<p class="qr-manual">O ve a <b>ixlicensing.tech/tv</b> y escribe:</p><div class="qr-code">· · · ·</div></div></div>' +
        '<div class="error"></div><div class="buttons"><div class="btn focusable" id="qr-back">Volver</div></div>';
      var err = card.querySelector('.error');
      act(card.querySelector('#qr-back'), function () { codeView(); });
      Nav.focus(card.querySelector('#qr-back'));
      Ixtv.deviceStart().then(function (d) {
        if (!alive() || me !== polling) return;
        card.querySelector('.qr-box').appendChild(QRGen.canvas(d.verify_url, 360));
        card.querySelector('.qr-code').textContent = d.user_code;
        var until = Date.now() + (d.expires_in || 600) * 1000;
        var tick = function () {
          if (!alive() || me !== polling) return;
          if (Date.now() > until) { codeView('El código QR ha caducado. Pulsa "Entrar con QR" para pedir otro.'); return; }
          Ixtv.devicePoll(d.device_code).then(function (a) {
            if (!alive() || me !== polling) return;
            if (a) { App.home(); return; }
            setTimeout(tick, (d.interval || 3) * 1000);
          }, function (e) {
            if (!alive() || me !== polling) return;
            if (e.status === 0) { setTimeout(tick, 5000); return; } // sin conexión un momento
            codeView(e.message);
          });
        };
        setTimeout(tick, (d.interval || 3) * 1000);
      }, function (e) { if (alive() && me === polling) err.textContent = e.message; });
    }

    // 3) Lista propia (Xtream), como antes.
    function ownView() {
      polling++;
      var own = acc.ixtv ? {} : acc;
      card.innerHTML = '<h2>Usar mi propia lista</h2>' +
        field('Servidor (URL)', 'server', own.server || '', 'http://servidor.com:8080') +
        field('Usuario', 'user', own.user || '', '') +
        field('Contraseña', 'pass', own.pass || '', '', true) +
        '<div class="error"></div>' +
        '<div class="buttons"><div class="btn primary focusable" id="login-btn">Iniciar sesión</div>' +
        '<div class="btn focusable" id="show-pass">Ver contraseña</div>' +
        '<div class="btn focusable" id="own-back">Volver</div></div>';
      var err = card.querySelector('.error');
      var pass = card.querySelector('input[name=pass]');
      act(card.querySelector('#show-pass'), function () {
        pass.type = pass.type === 'password' ? 'text' : 'password';
        card.querySelector('#show-pass').textContent = pass.type === 'password' ? 'Ver contraseña' : 'Ocultar contraseña';
      });
      act(card.querySelector('#own-back'), function () { codeView(); });
      var busy = false;
      act(card.querySelector('#login-btn'), function () {
        if (busy) return;
        busy = true; err.textContent = ''; UI.spinner(true);
        var v = function (n) { return card.querySelector('input[name=' + n + ']').value; };
        Api.login(v('server'), v('user'), v('pass')).then(function (r) {
          Store.setAccount(r.account);
          Store.set('userInfo', r.info.user_info || {});
          UI.spinner(false);
          App.home();
        }, function (e) {
          busy = false; UI.spinner(false);
          err.textContent = e.message;
        });
      });
      // "Hecho" en el teclado de la tele con la contraseña escrita = iniciar sesión.
      pass._submit = function () { card.querySelector('#login-btn')._action(); };
      Nav.focus(card.querySelector('input'));
      return card.querySelector('input');
    }

    // Quien ya usaba una lista propia vuelve a su formulario; el resto, al código IxTV.
    if (acc.server && !acc.ixtv && !(params && params.msg)) return ownView();
    return codeView(params && params.msg);
  }

  function field(label, name, value, placeholder, password) {
    return '<div class="field"><label>' + esc(label) + '</label><input class="focusable" name="' + name + '"' +
      (password ? ' type="password"' : ' type="text"') + ' value="' + esc(value) + '" placeholder="' + esc(placeholder) +
      '" autocomplete="off" autocapitalize="none" spellcheck="false"></div>';
  }

  // ================================================================ TV en directo

  function live(screen) {
    setBackdrop(null);
    // El escaparate se queda fijo arriba; las filas se desplazan por debajo.
    var spot = h('<div class="spotlight"><div class="live-dot">● EN DIRECTO</div><h1>Elige un canal</h1>' +
      '<div class="meta"></div><div class="bar hidden"><div></div></div><div class="next"></div><img class="big-logo hidden"></div>');
    screen.appendChild(spot);
    var rowsBox = h('<div class="vscroll live-rows"></div>');
    screen.appendChild(rowsBox);
    var p = page(rowsBox);
    var epgTimer = null;
    function showChannel(item) {
      spot.querySelector('h1').textContent = Titles.clean(item.name);
      spot.querySelector('.meta').textContent = item._catName || '';
      var logo = spot.querySelector('.big-logo');
      if (item.icon) { logo.src = item.icon; logo.classList.remove('hidden'); } else logo.classList.add('hidden');
      spot.querySelector('.next').textContent = '';
      spot.querySelector('.bar').classList.add('hidden');
      clearTimeout(epgTimer);
      epgTimer = setTimeout(function () {
        Api.shortEpg(item.id).then(function (epg) {
          if (spot.querySelector('h1').textContent !== Titles.clean(item.name)) return;
          var now = epg[0], next = epg[1];
          if (now) {
            spot.querySelector('.meta').textContent = Titles.hhmm(now.start) + ' – ' + Titles.hhmm(now.stop) + '  ·  ' + now.title;
            var pr = (Date.now() - now.start) / Math.max(1, now.stop - now.start);
            var bar = spot.querySelector('.bar'); bar.classList.remove('hidden');
            bar.firstChild.style.width = Math.max(0, Math.min(100, pr * 100)) + '%';
          }
          if (next) spot.querySelector('.next').textContent = 'A continuación  ' + Titles.hhmm(next.start) + '  ' + next.title;
        });
      }, 450);
    }

    function playFrom(list, item) { Playback.start(list, list.indexOf(item), true); }
    function liveTile(catName) {
      return function (item, i, list) {
        item._catName = catName;
        var el = UI.channel(item, function () { playFrom(list, item); }, function () { favOptions(item); });
        el.addEventListener('navfocus', function () { showChannel(item); });
        return el;
      };
    }

    var favs = Api.safeList(Store.favorites('live'));
    if (favs.length) p.appendChild(UI.row('Mis favoritos', favs.length, function () { return Promise.resolve(favs); }, liveTile('Favoritos'), true));
    var rec = Api.safeList(Store.recent());
    if (rec.length) p.appendChild(UI.row('Vistos hace poco', 0, function () { return Promise.resolve(rec); }, liveTile('Vistos hace poco'), true));

    var loading = h('<div class="empty"><h2>Cargando canales…</h2></div>');
    p.appendChild(loading);
    Api.categories('live').then(function (cats) {
      loading.remove();
      if (!cats.length && !favs.length) { p.appendChild(h('<div class="empty"><h2>No hay canales</h2><p>Revisa tu cuenta en Ajustes.</p></div>')); return; }
      cats.forEach(function (c) {
        p.appendChild(UI.row(c.name, 0, function () { return Api.liveStreams(c.id); }, liveTile(c.name), true));
      });
      UI.watchRows(rowsBox);
    }, function (e) {
      loading.innerHTML = '<h2>No se pudieron cargar los canales</h2><p>' + esc(e.message) + '</p>';
    });
    UI.watchRows(rowsBox);
    return null; // el foco se queda en la pestaña
  }

  function favOptions(item) {
    var fav = Store.isFav(item.type, item.id);
    UI.choose(Titles.clean(item.name), [{
      label: fav ? 'Quitar de favoritos' : 'Añadir a favoritos',
      action: function () {
        var on = Store.toggleFav(item.type, { type: item.type, id: item.id, name: item.name, icon: item.icon, ext: item.ext, cat: item.cat, url: item.url });
        UI.toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
      }
    }]);
  }

  // ================================================================ Películas y Series

  function vod(screen, params) {
    var series = params.kind === 'series';
    var kind = series ? 'series' : 'vod';
    var p = page(screen);
    var open = function (item) { App.go('detail', { item: item }); };
    var make = function (item) { return UI.poster(item, function () { open(item); }, function () { favOptions(item); }); };

    var hero = h('<div class="hero nav-block" data-top="1"><div class="hero-poster"></div><div class="hero-info">' +
      '<div class="kicker">DESTACADO</div><h1>Cargando…</h1><div class="meta"></div><div class="plot"></div>' +
      '<div class="buttons"><div class="btn primary focusable">' + ICON_PLAY + '<span>' + (series ? 'Ver episodios' : 'Reproducir') + '</span></div>' +
      '<div class="btn focusable">' + ICON_INFO + '<span>Ver detalles</span></div></div>' +
      '<div class="hero-dots"></div></div></div>');
    p.appendChild(hero);
    var heroItem = null, heroPopular = false, slides = [], slide = 0, heroTimer = null, heroInfo = {};
    var heroText = hero.querySelector('.hero-info'), dots = hero.querySelector('.hero-dots');

    function heroBackdrop(item, info) {
      return item.tmdbBackdrop || item.backdrop || (info && info.backdrop) || item.icon || '';
    }

    // Ficha del proveedor (sinopsis, género, fondo) del destacado, una vez por título.
    function heroDetails(item) {
      if (heroInfo[item.id]) return heroInfo[item.id];
      heroInfo[item.id] = (series ? Api.seriesInfo(item.id) : Api.vodInfo(item.id)).then(null, function () { return {}; });
      return heroInfo[item.id];
    }

    function setHero(item) {
      heroItem = item;
      var h1 = hero.querySelector('h1');
      h1.classList.remove('has-logo');
      h1.textContent = Titles.clean(item.name);
      if (window.Logos) Logos.apply(h1, { type: series ? 'series' : 'movie', id: item.id, name: item.name, tmdb: item.tmdb, year: item.year }, h1.textContent);
      hero.querySelector('.hero-poster').style.backgroundImage = item.icon ? 'url("' + item.icon.replace(/"/g, '%22') + '")' : '';
      var meta = function (info) {
        info = info || {};
        var year = String(info.year || item.year || '').substring(0, 4);
        var rating = item.rating || info.rating;
        return [rating ? '★ ' + Number(rating).toFixed(1) : '', year, Titles.language(item.name) || '', info.genre || item.genre || '']
          .filter(Boolean).join('   ·   ');
      };
      hero.querySelector('.meta').textContent = meta();
      hero.querySelector('.plot').textContent = item.plot || item.tmdbPlot || '';
      setBackdrop(heroBackdrop(item));
      heroDetails(item).then(function (info) {
        if (heroItem !== item || !document.body.contains(hero)) return;
        hero.querySelector('.meta').textContent = meta(info);
        if (info.plot) hero.querySelector('.plot').textContent = info.plot;
        if (!item.tmdbBackdrop && !item.backdrop && info.backdrop) setBackdrop(info.backdrop);
      });
      Array.prototype.forEach.call(dots.children, function (d, i) { d.classList.toggle('on', i === slide); });
    }

    /** Cambia de destacado con un fundido (dir: +1 siguiente, -1 anterior). */
    function goSlide(dir) {
      if (slides.length < 2) return;
      slide = (slide + dir + slides.length) % slides.length;
      heroText.classList.add('swap');
      setTimeout(function () {
        if (!document.body.contains(hero)) return;
        setHero(slides[slide]);
        heroText.classList.remove('swap');
      }, 250);
      // Tras moverse a mano, el siguiente cambio automático espera el intervalo completo.
      startTimer();
    }

    // Va pasando solo mientras se mira la cabecera (no al bajar por las filas ni viendo algo).
    function startTimer() {
      clearInterval(heroTimer);
      heroTimer = setInterval(function () {
        if (!document.body.contains(hero)) { clearInterval(heroTimer); return; }
        if (Playback.active() || UI.modalOpen() || document.hidden) return;
        var cur = Nav.current();
        if (cur && !hero.contains(cur) && !(document.getElementById('topbar') || document.body).contains(cur)) return;
        goSlide(1);
      }, 9000);
    }

    function setSlides(list) {
      var seen = {};
      slides = list.filter(function (it) {
        var k = it.tmdb ? 't' + it.tmdb : Titles.clean(it.name).toLowerCase();
        if (!it.icon || seen[k]) return false;
        seen[k] = 1; return true;
      }).slice(0, 8);
      if (!slides.length) return;
      slide = 0;
      dots.innerHTML = slides.length > 1 ? slides.map(function () { return '<span></span>'; }).join('') : '';
      setHero(slides[0]);
      if (slides.length > 1) startTimer();
    }

    var btns = hero.querySelectorAll('.btn');
    act(btns[0], function () { if (heroItem) { if (series) open(heroItem); else Playback.playItem(heroItem); } });
    act(btns[1], function () { if (heroItem) open(heroItem); });
    // ◀ en "Reproducir" = destacado anterior; ▶ en "Ver detalles" = siguiente.
    btns[0]._side = function (dir) { if (dir === 'left') goSlide(-1); };
    btns[1]._side = function (dir) { if (dir === 'right') goSlide(1); };

    // ---- Panel de información arriba: lo que tiene el foco (título/logo, nota, año, sinopsis) y su fondo.
    var app = document.getElementById('app');
    var panel = h('<div id="focus-panel"><div class="kicker"></div><h1></h1><div class="meta"></div><div class="plot"></div></div>');
    app.appendChild(panel);
    var panelTimer = null, panelItem = null;
    screen._cleanup = function () { clearTimeout(panelTimer); clearInterval(heroTimer); if (panel.parentNode) panel.parentNode.removeChild(panel); };

    function panelOff() {
      app.classList.remove('focus-mode');
      screen._focusTop = 0;
      panelItem = null;
      if (heroItem) setBackdrop(heroBackdrop(heroItem));
    }

    function panelOn(el) {
      app.classList.add('focus-mode');
      screen._focusTop = 330;
      var item = el._item;
      if (!item) {
        // Plataformas, géneros, "Ver todo": un texto sencillo.
        panelItem = null;
        panel.querySelector('.kicker').textContent = el._kicker || '';
        var hh = panel.querySelector('h1'); hh.classList.remove('has-logo'); hh.textContent = el._title || '';
        panel.querySelector('.meta').textContent = '';
        panel.querySelector('.plot').textContent = el._sub || '';
        return;
      }
      if (item === panelItem) return;
      panelItem = item;
      var name = Titles.clean(item.seriesName || item.name);
      panel.querySelector('.kicker').textContent = item.type === 'episode' ? 'CONTINUAR · ' + Titles.clean(item.name) : (series ? 'SERIE' : 'PELÍCULA');
      var h1 = panel.querySelector('h1');
      h1.classList.remove('has-logo');
      h1.textContent = name;
      var year = (/((?:19|20)\d{2})\s*\)?\s*$/.exec(item.name || '') || [])[1] || String(item.year || '').substring(0, 4);
      var meta = function (info) {
        info = info || {};
        var r = Number(item.rating || info.rating) || 0;
        return [r ? '★ ' + r.toFixed(1) : '', year || String(info.year || '').substring(0, 4), info.duration || '', info.genre || item.genre || '',
          Titles.language(item.name) || '', /(^|[^a-z0-9])(4k|uhd)([^a-z0-9]|$)/i.test(item.name || '') ? '4K' : '']
          .filter(Boolean).join('   ·   ');
      };
      panel.querySelector('.meta').textContent = meta();
      panel.querySelector('.plot').textContent = item.plot || item.tmdbPlot || '';
      // Lo caro (logo, ficha del proveedor, fondo) solo si el foco se queda un momento.
      clearTimeout(panelTimer);
      panelTimer = setTimeout(function () {
        if (panelItem !== item) return;
        setBackdrop(item.tmdbBackdrop || item.backdrop || item.icon);
        if (item.type === 'episode') return;
        if (window.Logos) Logos.apply(h1, { type: series ? 'series' : 'movie', id: item.id, name: item.name, tmdb: item.tmdb, year: item.year }, name);
        heroDetails(item).then(function (info) {
          if (panelItem !== item) return;
          panel.querySelector('.meta').textContent = meta(info);
          if (info.plot) panel.querySelector('.plot').textContent = info.plot;
          if (!item.tmdbBackdrop && !item.backdrop && info.backdrop) setBackdrop(info.backdrop);
        });
      }, 450);
    }

    p.addEventListener('navfocus', function (e) {
      var t = e.target;
      if (hero.contains(t)) { panelOff(); return; }
      panelOn(t);
    });
    // Al volver arriba (pestañas), el destacado vuelve a mandar.
    var tabsFocus = function (e) { if (!screen.contains(e.target)) panelOff(); };
    document.getElementById('topbar').addEventListener('navfocus', tabsFocus);
    var oldCleanup = screen._cleanup;
    screen._cleanup = function () { oldCleanup(); document.getElementById('topbar').removeEventListener('navfocus', tabsFocus); };

    var openGrid = function (title, ids, preload) { App.go('grid', { title: title, kind: kind, ids: ids, items: preload || null }); };

    // ---- Top 10 de hoy (lo más visto según TMDB que tiene el proveedor). El resto alimenta el destacado.
    if (window.Popular) {
      p.appendChild(UI.row('Top 10 de hoy', 0, function () {
        return Popular.row(series).then(function (list) {
          if (list.length) { heroPopular = true; setSlides(list); }
          return list.slice(0, 10);
        });
      }, function (item, i) {
        var el = make(item);
        el.classList.add('ranked');
        el.insertBefore(h('<div class="rank-num">' + (i + 1) + '</div>'), el.firstChild);
        return el;
      }));
    }

    // ---- Continuar viendo: tarjetas horizontales con lo que queda.
    var cont = Store.continueWatching(series ? 'episode' : 'movie').filter(function (c) { return !Api.hiddenItem(c.item); });
    if (cont.length) {
      p.appendChild(UI.row('Continuar viendo', cont.length, function () { return Promise.resolve(cont.map(function (c) { return c.item; })); },
        function (item) {
          var key = item.type + ':' + item.id, pr = Store.progress(key), pos = Store.position(key);
          var left = pr > 0 ? Math.max(0, pos / pr - pos) : 0;
          var mins = Math.round(left / 60000);
          return UI.wide(item, { foot: true, progress: pr, left: mins ? 'Quedan ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') : '' }, function () {
            // Episodio: sigue directamente. Película: su ficha (con "Continuar"), para poder leer la sinopsis.
            if (item.type === 'episode') Playback.start([item], 0, false); else open(item);
          }, function () {
            UI.choose(Titles.clean(item.name), [{ label: 'Quitar de Continuar viendo', action: function () { Store.removePosition(key); App.refresh(); } }]);
          });
        }, true));
    }

    var favs = Api.safeList(Store.favorites(series ? 'series' : 'movie'));
    if (favs.length) p.appendChild(UI.row('Mis favoritos', favs.length, function () { return Promise.resolve(favs); }, make));

    // ---- Categorías: Estrenos en tarjetas horizontales, plataformas y géneros como mosaico, el resto en filas.
    var PLATFORMS = {
      'Netflix': ['#141414', '#E50914'], 'Disney+': ['linear-gradient(135deg,#0B1A5C,#1F6FB2)', '#FFFFFF'],
      'HBO Max': ['linear-gradient(135deg,#2A0A6B,#6C2BD9)', '#FFFFFF'], 'Prime Video': ['#0F171E', '#1FA8E0'],
      'Apple TV+': ['#1B1B1D', '#F2F2F2'], 'Paramount+': ['#0064FF', '#FFFFFF'], 'Star+ y Hulu': ['linear-gradient(135deg,#0B3D2A,#1CE783)', '#FFFFFF']
    };
    var WIDE = { 'Estrenos': 1, 'En emisión': 1 };
    var GENRE_BG = {
      'Acción': ['#B23A2B', '#4A1A16'], 'Comedia': ['#C98A1C', '#5A3A10'], 'Terror': ['#3E1F4F', '#140B1A'], 'Infantil': ['#2C9A7A', '#123F33'],
      'Anime': ['#C2477A', '#4A1830'], 'Documentales': ['#3A6E8F', '#14283A'], 'Drama': ['#6A4C93', '#261B38'],
      'Ciencia ficción y fantasía': ['#1F7FA8', '#0D2A3D'], 'Suspense y crimen': ['#4A5568', '#1A202C'], 'Romance': ['#B8506A', '#47202B'],
      'Navidad': ['#2E7D4F', '#7A1F24'], '4K': ['#3FC6E6', '#1F5F78'], 'Novelas y doramas': ['#A85A3A', '#3A1E14'],
      'Clásicos': ['#8A7A5A', '#2A251C'], 'Sagas y colecciones': ['#5A6A9A', '#1C2236'], 'Deportes': ['#2F8A3F', '#10301A'],
      'Música y conciertos': ['#9A3AA8', '#2E1233'], 'Reality': ['#C06A2A', '#3A200E'], 'Stand-up': ['#B0912A', '#3A300E']
    };
    function familyOf(name) { var i = name.indexOf(' · '); return i > 0 ? { fam: name.slice(0, i), lang: name.slice(i + 3) } : { fam: name, lang: '' }; }

    var loading = h('<div class="empty"><h2>' + (series ? 'Cargando series…' : 'Cargando películas…') + '</h2></div>');
    p.appendChild(loading);
    var first = true;
    function heroFallback(list) {
      if (!first || !list.length) return list;
      first = false;
      if (heroPopular) return list;
      var best = list.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
      setTimeout(function () { if (!heroPopular) setSlides(best); }, window.Popular ? 2500 : 0);
      return list;
    }
    var loadCat = function (id) { return (series ? Api.seriesList(id) : Api.vodStreams(id)).then(heroFallback); };

    Api.categories(kind).then(function (cats) {
      loading.remove();
      if (!cats.length) { p.appendChild(h('<div class="empty"><h2>' + (series ? 'No hay series' : 'No hay películas') + '</h2></div>')); return; }
      var fams = {}, famOrder = [];
      cats.forEach(function (c) {
        var f = familyOf(c.name);
        if (!fams[f.fam]) { fams[f.fam] = { name: f.fam, ids: [], langs: [] }; famOrder.push(f.fam); }
        fams[f.fam].ids.push(c.id);
        if (f.lang && fams[f.fam].langs.indexOf(f.lang) < 0) fams[f.fam].langs.push(f.lang);
      });

      // 0) Filas inteligentes: lo último que han subido, estrenos por año y las de TMDB
      //    (Cine latino, Doramas…), con títulos de todas las listas juntas.
      var wideMake = function (badge) {
        return function (item) {
          return UI.wide(item, { badge: badge, tag: Titles.language(item.name) || '' }, function () { open(item); }, function () { favOptions(item); });
        };
      };
      var smart = function (title, load, mk, wide) {
        p.appendChild(UI.row(title, 0, load, mk, wide, function (data) { openGrid(title, [], data); }));
      };
      smart('Añadidos recientemente', function () { return Api.recentlyAdded(kind); }, wideMake('NUEVO'), true);
      var hasEstrenos = cats.some(function (c) { return familyOf(c.name).fam === 'Estrenos'; });
      if (!hasEstrenos) smart('Estrenos', function () { return Api.newReleases(kind); }, wideMake('ESTRENO'), true);
      if (window.Popular) Api.smartRows(kind).forEach(function (d) { smart(d.title, function () { return Popular.discover(d); }, make, false); });

      // 1) Estrenos / En emisión: horizontales.
      cats.forEach(function (c) {
        var f = familyOf(c.name);
        if (!WIDE[f.fam]) return;
        p.appendChild(UI.row(c.name, 0, function () { return loadCat(c.id); }, function (item) {
          return UI.wide(item, { badge: 'NUEVO', tag: f.lang || '' }, function () { open(item); }, function () { favOptions(item); });
        }, true, function (data) { openGrid(c.name, [c.id], data); }));
      });

      // 2) Plataformas.
      var plats = famOrder.filter(function (n) { return PLATFORMS[n]; });
      if (plats.length) {
        var ps = h('<section class="row nav-block"><div class="row-title">Plataformas</div><div class="row-items hscroll tiles"></div></section>');
        var pr = ps.querySelector('.row-items');
        plats.forEach(function (n) {
          var col = PLATFORMS[n];
          var t = act(h('<div class="ptile focusable" data-key="plat:' + esc(n) + '" data-style="background:' + col[0] + ';color:' + col[1] + '">' + esc(n) + '</div>'),
            function () { openGrid(n, fams[n].ids); });
          t._kicker = 'PLATAFORMA'; t._title = n;
          t._sub = 'Todo lo de ' + n + (fams[n].langs.length ? ' en ' + fams[n].langs.join(', ').toLowerCase() : '') + '.';
          pr.appendChild(t);
        });
        p.appendChild(ps);
      }

      // 3) Géneros: mosaico de colores (cada uno abre todas sus categorías juntas).
      var gens = famOrder.filter(function (n) { return !PLATFORMS[n] && !WIDE[n] && GENRE_BG[n]; });
      if (gens.length >= 3) {
        var gs = h('<section class="row nav-block"><div class="row-title">Géneros</div><div class="genres"></div></section>');
        var gr = gs.querySelector('.genres');
        gens.slice(0, 18).forEach(function (n) {
          var col = GENRE_BG[n];
          var t = act(h('<div class="gtile focusable" data-key="gen:' + esc(n) + '" data-style="background:linear-gradient(160deg,' + col[0] + ',' + col[1] + ')">' +
            '<b>' + esc(n) + '</b><small>' + esc(fams[n].langs.join(' · ')) + '</small></div>'), function () { openGrid(n, fams[n].ids); });
          t._kicker = 'GÉNERO'; t._title = n;
          t._sub = fams[n].langs.length ? 'En ' + fams[n].langs.join(', ').toLowerCase() + '.' : '';
          gr.appendChild(t);
        });
        p.appendChild(gs);
      }

      // 4) El resto de categorías, en filas (con nota, 4K y "Ver todo").
      cats.forEach(function (c) {
        var f = familyOf(c.name);
        if (WIDE[f.fam] || PLATFORMS[f.fam]) return;
        p.appendChild(UI.row(c.name, 0, function () { return loadCat(c.id); }, make, false, function (data) { openGrid(c.name, [c.id], data); }));
      });
      UI.watchRows(screen);
    }, function (e) {
      loading.innerHTML = '<h2>No se pudo cargar el catálogo</h2><p>' + esc(e.message) + '</p>';
      hero.style.display = 'none';
    });
    UI.watchRows(screen);
    return null;
  }

  // ================================================================ cuadrícula ("Ver todo")

  function grid(screen, params) {
    var series = params.kind === 'series';
    var p = page(screen);
    var head = h('<div class="grid-head nav-block" data-top="1"><h1>' + esc(params.title) + '</h1><span class="count"></span>' +
      '<div class="chips"></div></div>');
    p.appendChild(head);
    var body = h('<div class="grid-items"><div class="empty"><h2>Cargando…</h2></div></div>');
    p.appendChild(body);
    var all = [], shown = 0, PAGE = 42, mode = 'recent';
    var make = function (item) {
      var el = UI.poster(item, function () { App.go('detail', { item: item }); }, function () { favOptions(item); });
      el.classList.add('nav-block');
      return el;
    };
    function sorted() {
      var list = all.slice();
      if (mode === 'rating') list.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
      else if (mode === 'az') list.sort(function (a, b) { return Titles.clean(a.name).localeCompare(Titles.clean(b.name), 'es'); });
      else list.sort(function (a, b) { return (b.added || Number(String(b.year || '').substring(0, 4)) || 0) - (a.added || Number(String(a.year || '').substring(0, 4)) || 0); });
      return list;
    }
    var list = [];
    function more() {
      var end = Math.min(list.length, shown + PAGE);
      for (var i = shown; i < end; i++) body.appendChild(make(list[i]));
      shown = end;
      UI.loadImages(body);
    }
    function draw() {
      list = sorted(); shown = 0; body.innerHTML = '';
      if (!list.length) { body.innerHTML = '<div class="empty"><h2>No hay títulos</h2></div>'; return; }
      more();
    }
    body.addEventListener('navfocus', function (e) {
      var idx = Array.prototype.indexOf.call(body.children, e.target);
      if (idx > shown - 15 && shown < list.length) more();
      UI.loadImages(body);
    });
    screen._onscroll = function () { UI.loadImages(body); };
    var chips = head.querySelector('.chips');
    [['recent', 'Más recientes'], ['rating', 'Mejor valorados'], ['az', 'A–Z']].forEach(function (m) {
      var c = act(h('<div class="chip focusable' + (m[0] === mode ? ' active' : '') + '">' + m[1] + '</div>'), function () {
        mode = m[0];
        Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('active', x === c); });
        draw();
      });
      chips.appendChild(c);
    });
    var load = params.items ? Promise.resolve(params.items) : Promise.all(params.ids.map(function (id) {
      return (series ? Api.seriesList(id) : Api.vodStreams(id)).then(null, function () { return []; });
    })).then(function (parts) {
      var seen = {}, out = [];
      parts.forEach(function (l) { l.forEach(function (it) {
        var k = it.tmdb ? 't' + it.tmdb : 'n' + Titles.clean(it.name).toLowerCase();
        if (!seen[k]) { seen[k] = 1; out.push(it); }
      }); });
      return out;
    });
    load.then(function (items) {
      all = items;
      head.querySelector('.count').textContent = items.length + (items.length === 1 ? ' título' : ' títulos');
      draw();
    });
    setBackdrop(null);
    return chips.firstChild;
  }

  // ================================================================ fichas

  function detail(screen, params) {
    var item = params.item;
    var series = item.type === 'series';
    setBackdrop(item.backdrop || item.icon);
    var p = page(screen);
    var el = h('<div class="detail nav-block" data-top="1"><div class="poster-big"></div><div class="info">' +
      '<div class="kicker">' + (series ? 'SERIE' : 'PELÍCULA') + '</div><h1>' + esc(Titles.clean(item.name)) + '</h1>' +
      '<div class="meta"></div><div class="plot">' + esc(item.plot || 'Cargando…') + '</div>' +
      '<div class="buttons"></div></div></div>');
    p.appendChild(el);
    if (item.icon) el.querySelector('.poster-big').style.backgroundImage = 'url("' + item.icon + '")';
    var buttons = el.querySelector('.buttons');

    function meta(info) {
      // Logo oficial del título (TMDB) en lugar del texto, si lo hay.
      if (window.Logos) Logos.apply(el.querySelector('h1'), { type: item.type, id: item.id, name: item.name,
        tmdb: info.tmdb || item.tmdb, year: info.year || item.year }, Titles.clean(item.name));
      var lang = Titles.language(item.name);
      el.querySelector('.meta').textContent = [info.year ? String(info.year).substring(0, 4) : '', info.genre, info.duration,
        (info.rating || item.rating) ? '★ ' + Number(info.rating || item.rating).toFixed(1) : '', lang].filter(Boolean).join('   ·   ');
      el.querySelector('.plot').textContent = info.plot || item.plot || 'Sin sinopsis.';
      if (info.backdrop) setBackdrop(info.backdrop);
      if (info.director) {
        var dir = el.querySelector('.director') || el.querySelector('.info').insertBefore(h('<div class="director"></div>'), buttons);
        dir.textContent = 'Dirección: ' + info.director;
      }
      showCast(info);
    }

    // Reparto: fotos de TMDB; si no hay, los nombres que da el proveedor.
    var castShown = false;
    function showCast(info) {
      if (castShown) return;
      castShown = true;
      var put = function (people) {
        if (!people.length || !document.body.contains(el)) return;
        var block = h('<div class="cast-block nav-block"><h3>Reparto</h3><div class="cast hscroll"></div></div>');
        var rowEl = block.querySelector('.cast');
        people.forEach(function (c) {
          var card = h('<div class="cast-card focusable"><div class="cast-photo">' +
            (c.photo ? '' : '<span>' + esc(c.name.split(/\s+/).filter(function (w) { return /^[A-ZÁÉÍÓÚÑ]/i.test(w); }).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('')) + '</span>') + '</div>' +
            '<div class="cast-name">' + esc(c.name) + '</div>' +
            (c.role ? '<div class="cast-role">' + esc(c.role) + '</div>' : '') + '</div>');
          if (c.photo) UI.lazyBg(card.querySelector('.cast-photo'), c.photo);
          // OK sobre un actor = buscar sus películas y series en la lista.
          act(card, function () { App.go('search', { q: c.name }); });
          rowEl.appendChild(card);
        });
        // Debajo de la ficha (en las series, antes de las temporadas).
        p.insertBefore(block, el.nextSibling);
        UI.loadImages(rowEl);
      };
      var fallback = function () {
        put(String(info.cast || '').split(/\s*,\s*/).filter(Boolean).slice(0, 15).map(function (n) { return { name: n, role: '', photo: '' }; }));
      };
      if (window.Logos && Logos.cast) {
        Logos.cast(item, info.tmdb).then(function (list) { if (list.length) put(list); else fallback(); });
      } else fallback();
    }

    function favButton() {
      var fav = Store.isFav(item.type, item.id);
      var b = h('<div class="btn focusable">' + ICON_STAR + '<span>' + (fav ? 'Quitar de favoritos' : 'Favorito') + '</span></div>');
      act(b, function () {
        var on = Store.toggleFav(item.type, { type: item.type, id: item.id, name: item.name, icon: item.icon, ext: item.ext, rating: item.rating, plot: item.plot });
        b.querySelector('span').textContent = on ? 'Quitar de favoritos' : 'Favorito';
        UI.toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
      });
      return b;
    }

    if (!series) {
      var pos = Store.position('movie:' + item.id);
      var play = h('<div class="btn primary focusable">' + ICON_PLAY + '<span>' + (pos ? 'Continuar (' + Titles.duration(pos) + ')' : 'Reproducir') + '</span></div>');
      act(play, function () { Playback.playItem(item); });
      buttons.appendChild(play);
      if (pos) {
        var again = h('<div class="btn focusable"><span>Desde el principio</span></div>');
        act(again, function () { Store.removePosition('movie:' + item.id); Playback.playItem(item); });
        buttons.appendChild(again);
      }
      buttons.appendChild(favButton());
      Api.vodInfo(item.id).then(meta, function () { meta({}); });
      return play;
    }

    // ---- serie: temporadas y episodios
    buttons.appendChild(favButton());
    var seasonsEl = h('<div class="nav-block"><div class="chips hscroll"></div></div>');
    var epsEl = h('<div class="episodes"></div>');
    p.appendChild(seasonsEl);
    p.appendChild(epsEl);
    epsEl.appendChild(h('<div class="empty" data-style="padding-top:40px"><h2>Cargando episodios…</h2></div>'));
    Api.seriesInfo(item.id).then(function (info) {
      meta(info);
      epsEl.innerHTML = '';
      if (!info.seasons.length) { epsEl.appendChild(h('<div class="empty" data-style="padding-top:40px"><h2>Esta serie no tiene episodios</h2></div>')); return; }
      var chips = seasonsEl.querySelector('.chips');
      function showSeason(s) {
        Array.prototype.forEach.call(chips.children, function (c) { c.classList.toggle('active', c._season === s); });
        epsEl.innerHTML = '';
        s.episodes.forEach(function (ep, i) {
          ep.icon = ep.image || item.icon;
          ep.seriesName = Titles.clean(item.name);
          ep.seriesFull = item.name;            // con el prefijo de idioma, para "Ver en otro idioma"
          ep.seriesId = item.id;
          ep.seriesTmdb = info.tmdb || item.tmdb || 0;
          ep.seriesYear = info.year || item.year || '';
          var pr = Store.progress('episode:' + ep.id);
          var row = h('<div class="episode focusable nav-block" data-key="episode:' + ep.id + '"><div class="thumb"></div><div class="ep-info">' +
            '<div class="ep-num">T' + s.num + ' · E' + (ep.num || i + 1) + '</div><div class="ep-name">' + esc(ep.name) + '</div>' +
            (ep.plot ? '<div class="ep-plot">' + esc(ep.plot) + '</div>' : '') +
            (pr ? '<div class="ep-progress"><div data-style="width:' + Math.round(pr * 100) + '%"></div></div>' : '') + '</div></div>');
          if (ep.icon) UI.lazyBg(row.querySelector('.thumb'), ep.icon);
          act(row, function () { Playback.start(s.episodes, i, false); });
          epsEl.appendChild(row);
        });
        UI.loadImages(epsEl);
      }
      info.seasons.forEach(function (s) {
        var c = h('<div class="chip focusable">Temporada ' + esc(s.num) + '</div>');
        c._season = s;
        act(c, function () { showSeason(s); });
        c.addEventListener('navfocus', function () { showSeason(s); });
        chips.appendChild(c);
      });
      showSeason(info.seasons[0]);
      screen._onscroll = function () { UI.loadImages(epsEl); };
    }, function (e) {
      epsEl.innerHTML = '<div class="empty" data-style="padding-top:40px"><h2>No se pudo cargar la serie</h2><p>' + esc(e.message) + '</p></div>';
    });
    return buttons.firstChild;
  }

  // ================================================================ búsqueda

  var searchIndex = null;  // listas completas, se piden la primera vez que se busca

  function search(screen, params) {
    setBackdrop(null);
    var p = page(screen);
    var box = h('<div class="search-box nav-block" data-top="1">' + field('Buscar canales, películas y series', 'q', '', 'Pulsa OK para escribir') + '</div>');
    p.appendChild(box);
    var results = h('<div></div>');
    p.appendChild(results);
    var input = box.querySelector('input');
    var timer = null;

    function norm(s) { return String(s || '').toLowerCase().normalize ? String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : String(s || '').toLowerCase(); }

    function ensureIndex() {
      if (searchIndex) return Promise.resolve(searchIndex);
      results.innerHTML = '<div class="empty" data-style="padding-top:60px"><h2>Preparando la búsqueda…</h2><p>Solo la primera vez; puede tardar un poco.</p></div>';
      return Promise.all([
        Api.liveStreams(null).catch(function () { return []; }),
        Api.vodStreams(null).catch(function () { return []; }),
        Api.seriesList(null).catch(function () { return []; })
      ]).then(function (r) {
        searchIndex = r.map(function (list) { return list.map(function (x) { x._n = norm(Titles.clean(x.name)); return x; }); });
        return searchIndex;
      });
    }

    function run() {
      var q = norm(input.value.trim());
      if (q.length < 2) { results.innerHTML = '<div class="empty" data-style="padding-top:60px"><h2>Escribe al menos 2 letras</h2></div>'; return; }
      ensureIndex().then(function (idx) {
        results.innerHTML = '';
        var labels = ['Canales', 'Películas', 'Series'], any = false;
        idx.forEach(function (list, t) {
          var found = list.filter(function (x) { return x._n.indexOf(q) >= 0; }).slice(0, 80);
          if (!found.length) return;
          any = true;
          results.appendChild(UI.row(labels[t], found.length, function () { return Promise.resolve(found); }, function (item, i, all) {
            if (item.type === 'live') return UI.channel(item, function () { Playback.start(all, i, true); }, function () { favOptions(item); });
            return UI.poster(item, function () { App.go('detail', { item: item }); }, function () { favOptions(item); });
          }, t === 0));
        });
        if (!any) results.innerHTML = '<div class="empty" data-style="padding-top:60px"><h2>Sin resultados</h2></div>';
        UI.watchRows(screen);
      });
    }
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 600); });
    input._submit = run;
    // Desde el reparto de una ficha: busca directamente a ese actor.
    if (params && params.q) { input.value = params.q; setTimeout(run, 0); }
    return input;
  }

  // ================================================================ ajustes

  function settings(screen) {
    setBackdrop(null);
    var p = page(screen);
    var acc = Store.account() || {};
    var ui = Store.get('userInfo', {}) || {};
    var exp = ui.exp_date ? new Date(Number(ui.exp_date) * 1000).toLocaleDateString('es-ES') : 'sin fecha';
    var accountLine = acc.ixtv
      ? '<div class="item nav-block">Cuenta IxTV · ' + esc(acc.name || '') + '<small>Código terminado en ' + esc(acc.hint || '') +
        ' · caduca el ' + esc(Ixtv.expiryText(acc)) + ' · listas: ' +
        esc(Api.sources().map(function (s) { return s.name; }).join(', ') || 'ninguna') + '</small></div>'
      : '<div class="item nav-block">Cuenta<small>' + esc(acc.server || '') + ' · ' + esc(acc.user || '') + ' · caduca: ' + esc(exp) +
        (ui.max_connections ? ' · conexiones: ' + esc(ui.active_cons || 0) + '/' + esc(ui.max_connections) : '') + '</small></div>';
    var el = h('<div class="settings"><h2>Ajustes</h2>' + accountLine +
      '<div class="item focusable nav-block" id="s-reload">Recargar listas<small>Vuelve a pedir canales, películas y series al proveedor.</small></div>' +
      '<div class="item focusable nav-block" id="s-clear">Borrar historial y "Continuar viendo"<small>Los favoritos se conservan.</small></div>' +
      '<div class="item focusable nav-block" id="s-tvview">Vista de TV<small id="s-tvview-sub"></small></div>' +
      '<div class="item focusable nav-block" id="s-cats">Categorías<small id="s-cats-sub"></small></div>' +
      '<div class="item focusable nav-block" id="s-parental">Control parental<small id="s-parental-sub"></small></div>' +
      '<div class="item focusable nav-block" id="s-update">Buscar actualizaciones<small id="s-update-sub"></small></div>' +
      (window.Subs && Subs.available() ? '<div class="item focusable nav-block" id="s-subs">Subtítulos de internet automáticos<small id="s-subs-sub"></small></div>' : '') +
      '<div class="item focusable nav-block" id="s-tmdb">Clave de TMDB (omitir intro y créditos)<small id="s-tmdb-sub"></small></div>' +
      '<div class="field nav-block hidden" id="s-tmdb-field"><input class="focusable" id="s-tmdb-input" type="text" placeholder="API Key o token de lectura de themoviedb.org"></div>' +
      '<div class="item focusable nav-block" id="s-logout">Cerrar sesión<small>' + (acc.ixtv ? 'Desvincula esta tele de tu cuenta IxTV (libera el hueco).' : 'Para entrar con otra cuenta o servidor.') + '</small></div>' +
      '<div class="item nav-block">IxTV Player 2.0 · ' + esc(Platform.name) + '<small>Lectura de listas basada en open-tv (GPL-2.0).</small></div></div>');
    p.appendChild(el);
    act(el.querySelector('#s-reload'), function () { Api.clearCache(); searchIndex = null; UI.toast('Actualizando listas…'); Api.warm(); if (acc.ixtv) Ixtv.check(); });
    act(el.querySelector('#s-clear'), function () {
      UI.choose('¿Borrar historial y "Continuar viendo"?', [{ label: 'Sí, borrar', action: function () {
        Store.set('recent', []); Store.set('pos', {}); UI.toast('Historial borrado');
      } }]);
    });
    // Vista de TV: guía en rejilla (por defecto) o la pantalla de tarjetas anterior.
    var tvSub = el.querySelector('#s-tvview-sub');
    function tvText() {
      tvSub.textContent = Store.get('tvView', 'guide') === 'cards'
        ? 'Tarjetas: la pantalla anterior, con filas de canales. Pulsa OK para cambiar a Guía.'
        : 'Guía: rejilla de canales y horarios con vista previa. Pulsa OK para cambiar a Tarjetas.';
    }
    tvText();
    act(el.querySelector('#s-tvview'), function () {
      Store.set('tvView', Store.get('tvView', 'guide') === 'cards' ? 'guide' : 'cards');
      tvText();
      UI.toast('Vista de TV: ' + (Store.get('tvView') === 'cards' ? 'Tarjetas' : 'Guía'));
    });
    // Categorías: las de IxTV (todo junto y ordenado) o las de cada proveedor tal cual.
    var catsSub = el.querySelector('#s-cats-sub');
    function catsOn() { var m = Store.get('catMode', ''); return m ? m === 'ixtv' : Api.sources().length > 1; }
    function catsText() {
      catsSub.textContent = catsOn()
        ? 'IxTV: todo junto en categorías propias (Deportes, Infantil · Latino…). Pulsa OK para ver las del proveedor.'
        : 'Las del proveedor, tal como vienen. Pulsa OK para usar las categorías de IxTV.';
    }
    catsText();
    act(el.querySelector('#s-cats'), function () {
      Store.set('catMode', catsOn() ? 'provider' : 'ixtv');
      Api.clearCache(); searchIndex = null; catsText();
      UI.toast(catsOn() ? 'Categorías de IxTV' : 'Categorías del proveedor');
    });
    // Subtítulos de internet automáticos: Desactivados → Español → Inglés.
    var subsItem = el.querySelector('#s-subs');
    if (subsItem) {
      var subsText = function () {
        var v = Store.get('subsAuto', 'off');
        el.querySelector('#s-subs-sub').textContent = (v === 'es' ? 'Español' : v === 'en' ? 'Inglés' : 'Desactivados') +
          ': si un título no trae subtítulos, se ponen solos los más descargados. Pulsa OK para cambiar.';
      };
      subsText();
      act(subsItem, function () {
        var v = Store.get('subsAuto', 'off');
        Store.set('subsAuto', v === 'off' ? 'es' : v === 'es' ? 'en' : 'off');
        subsText();
      });
    }
    // Clave de TMDB: hace falta si el proveedor no da el número de TMDB de las series, y para el
    // respaldo IntroDB.app. TheIntroDB funciona sin clave.
    var tmdbSub = el.querySelector('#s-tmdb-sub'), tmdbField = el.querySelector('#s-tmdb-field'), tmdbInput = el.querySelector('#s-tmdb-input');
    function tmdbText() {
      tmdbSub.textContent = Store.get('tmdbKey', '') ? 'Usando tu clave. Pulsa OK para cambiarla o borrarla.'
        : Skip.builtInKey() ? 'Incluida en la app. Pulsa OK para usar otra.'
        : 'Sin clave: solo se usan las series cuyo número de TMDB da el proveedor. Pulsa OK para escribirla.';
    }
    tmdbText();
    act(el.querySelector('#s-tmdb'), function () {
      var opts = [{ label: 'Escribir una clave', action: function () {
        tmdbField.classList.remove('hidden'); tmdbInput.value = Store.get('tmdbKey', ''); Nav.focus(tmdbInput);
      } }];
      if (Store.get('tmdbKey', '')) opts.push({ label: 'Borrar mi clave', action: function () { Store.set('tmdbKey', ''); Skip.clearCache(); tmdbText(); UI.toast('Clave borrada'); } });
      UI.choose('Clave de TMDB', opts);
    });
    tmdbInput._submit = function () {
      var k = tmdbInput.value.trim();
      tmdbField.classList.add('hidden');
      Nav.focus(el.querySelector('#s-tmdb'));
      if (!k) return;
      UI.toast('Comprobando la clave…');
      Skip.checkKey(k).then(function (ok) {
        if (!ok) { UI.toast('TMDB no acepta esa clave. Revisa que esté completa.', 5000); return; }
        Store.set('tmdbKey', k); Skip.clearCache(); tmdbText(); UI.toast('Clave de TMDB guardada');
      });
    };
    // Control parental: lo de adultos oculto hasta poner el PIN (se vuelve a bloquear al cerrar la app).
    var parSub = el.querySelector('#s-parental-sub');
    function parText() {
      parSub.textContent = Parental.unlocked() ? 'Contenido para adultos visible hasta que cierres la app. Pulsa OK para bloquearlo o cambiar el PIN.'
        : Parental.hasPin() ? 'Contenido para adultos oculto. Pulsa OK y escribe tu PIN para verlo.'
        : 'Contenido para adultos oculto. Pulsa OK para crear un PIN y poder verlo.';
    }
    parText();
    function parChanged() { searchIndex = null; parText(); }
    function newPin(done) {
      UI.pin('Crea un PIN de 4 cifras', 'Lo pedirá la app para ver el contenido para adultos.', function (a) {
        UI.pin('Repite el PIN', '', function (b) {
          if (a !== b) { UI.toast('Los PIN no coinciden. Inténtalo otra vez.'); return; }
          Parental.setPin(a); UI.toast('PIN guardado'); if (done) done();
        });
      });
    }
    // Buscar actualizaciones (teles Samsung/LG y web): mira ya si hay una versión nueva.
    var upd = el.querySelector('#s-update');
    if (window.Updates && (window.IxBuild || {}).base) {
      el.querySelector('#s-update-sub').textContent = 'Versión ' + Updates.build() + '. Pulsa OK para ver si hay una nueva.';
      act(upd, function () { Updates.check(true, true); });
    } else if (upd) upd.parentNode.removeChild(upd);
    act(el.querySelector('#s-parental'), function () {
      if (Parental.unlocked()) {
        UI.choose('Control parental', [
          { label: 'Bloquear ahora', action: function () { Parental.lock(); parChanged(); UI.toast('Contenido para adultos oculto'); } },
          { label: 'Cambiar el PIN', action: function () {
            UI.pin('PIN actual', '', function (old) {
              if (!Parental.check(old)) { UI.toast('PIN incorrecto'); return; }
              newPin(parText);
            });
          } }
        ]);
        return;
      }
      if (!Parental.hasPin()) { newPin(function () { Parental.unlock(); parChanged(); UI.toast('Contenido para adultos visible hasta que cierres la app'); }); return; }
      UI.pin('Escribe tu PIN', '¿Lo has olvidado? Cierra sesión y vuelve a entrar: se borra.', function (pin) {
        if (!Parental.check(pin)) { UI.toast('PIN incorrecto'); return; }
        Parental.unlock(); parChanged(); UI.toast('Contenido para adultos visible hasta que cierres la app');
      });
    });
    act(el.querySelector('#s-logout'), function () {
      UI.choose('¿Cerrar sesión?', [{ label: 'Sí, cerrar sesión', action: function () {
        Ixtv.logout(); Store.logout(); Api.clearCache(); searchIndex = null; App.loginScreen();
      } }]);
    });
    return el.querySelector('#s-reload');
  }

  return { favOptions: favOptions, login: login, live: live, vod: vod, grid: grid, detail: detail, search: search, settings: settings, setBackdrop: setBackdrop };
})();
