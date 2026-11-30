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

  function login(screen) {
    var acc = Store.account() || {};
    var el = h('<div class="login">' +
      '<img class="logo-v" src="img/logo_vertical.png" alt="IxTV Player">' +
      '<div class="card"><h2>Inicia sesión con tu proveedor</h2>' +
      field('Servidor (URL)', 'server', acc.server || '', 'http://servidor.com:8080') +
      field('Usuario', 'user', acc.user || '', '') +
      field('Contraseña', 'pass', acc.pass || '', '', true) +
      '<div class="error"></div>' +
      '<div class="buttons"><div class="btn primary focusable" id="login-btn">Iniciar sesión</div>' +
      '<div class="btn focusable" id="show-pass">Ver contraseña</div></div></div></div>');
    screen.appendChild(el);
    var err = el.querySelector('.error');
    var pass = el.querySelector('input[name=pass]');
    act(el.querySelector('#show-pass'), function () {
      pass.type = pass.type === 'password' ? 'text' : 'password';
      el.querySelector('#show-pass').textContent = pass.type === 'password' ? 'Ver contraseña' : 'Ocultar contraseña';
    });
    var busy = false;
    act(el.querySelector('#login-btn'), function () {
      if (busy) return;
      busy = true; err.textContent = ''; UI.spinner(true);
      var v = function (n) { return el.querySelector('input[name=' + n + ']').value; };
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
    pass._submit = function () { el.querySelector('#login-btn')._action(); };
    return el.querySelector('input');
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

    var favs = Store.favorites('live');
    if (favs.length) p.appendChild(UI.row('Mis favoritos', favs.length, function () { return Promise.resolve(favs); }, liveTile('Favoritos'), true));
    var rec = Store.recent();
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
        var on = Store.toggleFav(item.type, { type: item.type, id: item.id, name: item.name, icon: item.icon, ext: item.ext, cat: item.cat });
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
      '<div class="btn focusable">' + ICON_INFO + '<span>Ver detalles</span></div></div></div></div>');
    p.appendChild(hero);
    var heroItem = null, heroPopular = false;
    function setHero(item) {
      heroItem = item;
      hero.querySelector('h1').textContent = Titles.clean(item.name);
      hero.querySelector('.hero-poster').style.backgroundImage = item.icon ? 'url("' + item.icon + '")' : '';
      hero.querySelector('.meta').textContent = [item.rating ? '★ ' + item.rating.toFixed(1) : '', Titles.language(item.name) || '', item.genre || '']
        .filter(Boolean).join('   ·   ');
      hero.querySelector('.plot').textContent = item.plot || '';
      setBackdrop(item.backdrop || item.icon);
    }
    var btns = hero.querySelectorAll('.btn');
    act(btns[0], function () { if (heroItem) { if (series) open(heroItem); else Playback.playItem(heroItem); } });
    act(btns[1], function () { if (heroItem) open(heroItem); });

    // Continuar viendo (guardado en la tele)
    var cont = Store.continueWatching(series ? 'episode' : 'movie');
    if (cont.length) {
      p.appendChild(UI.row('Continuar viendo', cont.length, function () { return Promise.resolve(cont.map(function (c) { return c.item; })); },
        function (item) {
          var el = UI.poster(item, function () {
            if (item.type === 'episode') Playback.start([item], 0, false); else Playback.playItem(item);
          }, function () {
            UI.choose(Titles.clean(item.name), [{ label: 'Quitar de Continuar viendo', action: function () { Store.removePosition(item.type + ':' + item.id); App.refresh(); } }]);
          });
          var pr = Store.progress(item.type + ':' + item.id);
          el.querySelector('.img').appendChild(h('<div data-style="position:absolute;left:0;bottom:0;height:8px;width:' + Math.round(pr * 100) + '%;background:#3FC6E6"></div>'));
          return el;
        }));
    }
    // Lo más popular ahora (TMDB: tendencias + España, Latinoamérica y EE. UU.) que tiene el proveedor.
    // El primero pasa a ser el destacado. Sin clave de TMDB o sin coincidencias, la fila no sale.
    if (window.Popular) {
      p.appendChild(UI.row('Lo más popular', 0, function () {
        return Popular.row(series).then(function (list) {
          if (list.length) { heroPopular = true; setHero(list[0]); }
          return list;
        });
      }, make));
    }
    var favs = Store.favorites(series ? 'series' : 'movie');
    if (favs.length) p.appendChild(UI.row('Mis favoritos', favs.length, function () { return Promise.resolve(favs); }, make));

    var loading = h('<div class="empty"><h2>' + (series ? 'Cargando series…' : 'Cargando películas…') + '</h2></div>');
    p.appendChild(loading);
    Api.categories(kind).then(function (cats) {
      loading.remove();
      if (!cats.length) { p.appendChild(h('<div class="empty"><h2>' + (series ? 'No hay series' : 'No hay películas') + '</h2></div>')); return; }
      var first = true;
      cats.forEach(function (c) {
        p.appendChild(UI.row(c.name, 0, function () {
          var pr = series ? Api.seriesList(c.id) : Api.vodStreams(c.id);
          return pr.then(function (list) {
            // Destacado: el título con mejor nota de la primera categoría que carga.
            if (first && list.length) {
              first = false;
              if (heroPopular) return list;
              var best = list.slice(0, 40).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); })[0];
              setHero(best);
            }
            return list;
          });
        }, make));
      });
      UI.watchRows(screen);
    }, function (e) {
      loading.innerHTML = '<h2>No se pudo cargar el catálogo</h2><p>' + esc(e.message) + '</p>';
      hero.style.display = 'none';
    });
    UI.watchRows(screen);
    return null;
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

  function search(screen) {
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
    return input;
  }

  // ================================================================ ajustes

  function settings(screen) {
    setBackdrop(null);
    var p = page(screen);
    var acc = Store.account() || {};
    var ui = Store.get('userInfo', {}) || {};
    var exp = ui.exp_date ? new Date(Number(ui.exp_date) * 1000).toLocaleDateString('es-ES') : 'sin fecha';
    var el = h('<div class="settings"><h2>Ajustes</h2>' +
      '<div class="item nav-block">Cuenta<small>' + esc(acc.server || '') + ' · ' + esc(acc.user || '') + ' · caduca: ' + esc(exp) +
      (ui.max_connections ? ' · conexiones: ' + esc(ui.active_cons || 0) + '/' + esc(ui.max_connections) : '') + '</small></div>' +
      '<div class="item focusable nav-block" id="s-reload">Recargar listas<small>Vuelve a pedir canales, películas y series al proveedor.</small></div>' +
      '<div class="item focusable nav-block" id="s-clear">Borrar historial y "Continuar viendo"<small>Los favoritos se conservan.</small></div>' +
      '<div class="item focusable nav-block" id="s-tvview">Vista de TV<small id="s-tvview-sub"></small></div>' +
      (window.Subs && Subs.available() ? '<div class="item focusable nav-block" id="s-subs">Subtítulos de internet automáticos<small id="s-subs-sub"></small></div>' : '') +
      '<div class="item focusable nav-block" id="s-tmdb">Clave de TMDB (omitir intro y créditos)<small id="s-tmdb-sub"></small></div>' +
      '<div class="field nav-block hidden" id="s-tmdb-field"><input class="focusable" id="s-tmdb-input" type="text" placeholder="API Key o token de lectura de themoviedb.org"></div>' +
      '<div class="item focusable nav-block" id="s-logout">Cerrar sesión<small>Para entrar con otra cuenta o servidor.</small></div>' +
      '<div class="item nav-block">IxTV Player 2.0 · ' + esc(Platform.name) + '<small>Lectura de listas basada en open-tv (GPL-2.0).</small></div></div>');
    p.appendChild(el);
    act(el.querySelector('#s-reload'), function () { Api.clearCache(); searchIndex = null; UI.toast('Listas recargadas'); });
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
    act(el.querySelector('#s-logout'), function () {
      UI.choose('¿Cerrar sesión?', [{ label: 'Sí, cerrar sesión', action: function () {
        Store.logout(); Api.clearCache(); searchIndex = null; App.loginScreen();
      } }]);
    });
    return el.querySelector('#s-reload');
  }

  return { favOptions: favOptions, login: login, live: live, vod: vod, detail: detail, search: search, settings: settings, setBackdrop: setBackdrop };
})();
