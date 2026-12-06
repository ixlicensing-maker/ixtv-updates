/*
 * Pestaña «Inicio»: destacado a pantalla completa (tendencias de películas y series), un único
 * bloque de Deportes (fútbol, NBA y NFL en vivo y próximos, con filtros), Continuar viendo,
 * Mi lista, Top 10, novedades y eventos especiales.
 * Los marcadores vienen de ESPN (sin clave). Al pulsar un partido se buscan los canales de la
 * lista que suelen emitir esa competición.
 */
(function () {
  'use strict';
  var h = UI.h, act = UI.act, esc = Titles.esc;
  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_INFO = '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';
  var SPORT_ICON = {
    soccer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.4 2.5-1.3 4h-4.2l-1.3-4zM12 3v4.5M15.4 10L20 8.5M14.1 14l2.7 3.8M9.9 14l-2.7 3.8M8.6 10L4 8.5"/></svg>',
    nba: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/></svg>',
    nfl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 20C4 11 11 4 20 4c0 9-7 16-16 16z"/><path d="M8.5 15.5l7-7M10 11l3 3M12 9l3 3"/></svg>'
  };

  function two(n) { return n < 10 ? '0' + n : String(n); }
  function timeOf(m) {
    var d = new Date(m.date), now = new Date();
    var t = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return { day: 'Hoy', time: t };
    if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return { day: 'Mañana', time: t };
    return { day: d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }), time: t };
  }

  function teamRow(t, showScore, lead) {
    var logo = t.logo ? '<img src="' + esc(t.logo) + '" alt="" data-hide-err="1">' : '<span class="mt-badge">' + esc((t.abbr || t.name).substring(0, 3)) + '</span>';
    return '<div class="mt-team' + (lead ? ' lead' : '') + '"><span class="mt-logo">' + logo + '</span><b>' + esc(t.name) + '</b>' +
      (showScore ? '<em>' + esc(t.score) + '</em>' : '') + '</div>';
  }

  /** Tarjeta de partido (se redibuja con cada actualización del marcador). */
  function matchTile(m) {
    var el = h('<div class="mt focusable" data-key="match:' + esc(m.id) + '"></div>');
    el._draw = function (x) {
      var live = x.state === 'in';
      var hs = Number(x.home.score) || 0, as = Number(x.away.score) || 0;
      var tm = timeOf(x);
      el.classList.toggle('live', live);
      el.innerHTML = '<div class="mt-top"><span class="mt-league">' + SPORT_ICON[x.league.sport] + esc(x.league.name) + '</span>' +
        (live ? '<span class="mt-live"><i></i>EN VIVO · ' + esc(x.clock) + '</span>' : '<span class="mt-when">' + (window.Extras && Extras.hasReminder('match:' + x.id) ? '<span class="mt-bell">' + Screens.extras.ICON_BELL + '</span>' : '') + '<small>' + esc(tm.day) + '</small>' + esc(tm.time) + '</span>') + '</div>' +
        teamRow(x.home, live, live && hs > as) + teamRow(x.away, live, live && as > hs) +
        '<div class="mt-foot"><span>' + esc(x.venue) + '</span><span class="mt-cta">' + (live ? 'Ver ahora' : 'Buscar canal') + ' ›</span></div>';
      el._match = x;
    };
    el._draw(m);
    act(el, function () { App.go('match', { match: el._match }); }, function () {
      var x = el._match;
      if (x.state !== 'pre' || !window.Extras) return;
      var on = Extras.hasReminder('match:' + x.id);
      UI.choose(x.home.name + ' – ' + x.away.name, [{ label: on ? 'Quitar el aviso' : 'Avísame 5 minutos antes', action: function () { matchReminder(x); el._draw(x); } }]);
    });
    return el;
  }

  /** Busca en la lista los canales que suelen emitir el partido y deja elegir. */
  function watchMatch(m) {
    UI.toast('Buscando el canal…', 1500);
    Api.liveStreams(null).then(function (channels) {
      var found = Sports.channelsFor(m, channels || []);
      var title = m.home.name + ' – ' + m.away.name;
      if (!found.length) {
        UI.choose(title, [{ label: 'Buscar en todos los canales', action: function () { App.go('search', { q: m.league.ch[0] }); } }],
          'No encontramos un canal de ' + m.league.name + ' en tu lista. Prueba a buscarlo a mano.');
        return;
      }
      var tm = timeOf(m);
      UI.choose(title, found.map(function (c, i) {
        return { label: Titles.clean(c.name), action: function () { Playback.start(found, i, true); } };
      }), m.league.name + ' · ' + (m.state === 'in' ? 'en vivo ahora' : tm.day.toLowerCase() + ' a las ' + tm.time) + '\nCanales de tu lista que suelen emitirlo:');
    }, function () { UI.toast('No se pudieron cargar los canales'); });
  }

  /** Bloque único de Deportes: filtros arriba y los partidos (en vivo y próximos) debajo. */
  function sportsBlock() {
    var sec = h('<section class="sports nav-block"><div class="sp-head"><h2>Deportes</h2><span class="sp-count"></span></div>' +
      '<div class="sp-chips hscroll"></div><div class="sp-cards hscroll"><div class="mt ph"></div><div class="mt ph"></div><div class="mt ph"></div></div></section>');
    var chips = sec.querySelector('.sp-chips'), cards = sec.querySelector('.sp-cards'), count = sec.querySelector('.sp-count');
    var filter = 'all', list = [], inChips = false;
    var chipEls = {};
    Sports.filters.forEach(function (f) {
      var c = h('<div class="sp-chip focusable" data-key="spf:' + f.id + '">' + esc(f.label) + '<i></i></div>');
      act(c, function () { setFilter(f.id); var first = cards.querySelector('.mt.focusable'); if (first) Nav.focus(first); });
      c.addEventListener('navfocus', function () {
        // Al entrar en los filtros desde fuera, el foco va al filtro elegido (no cambia solo).
        if (!inChips && f.id !== filter) { inChips = true; Nav.focus(chipEls[filter]); return; }
        inChips = true; setFilter(f.id);
      });
      chipEls[f.id] = c; chips.appendChild(c);
    });
    document.addEventListener('navfocus', function track(e) {
      if (!document.body.contains(sec)) { document.removeEventListener('navfocus', track); return; }
      if (!chips.contains(e.target)) inChips = false;
    });
    function counts() {
      Sports.filters.forEach(function (f) {
        var n = Sports.pick(list, f.id).length;
        chipEls[f.id].classList.toggle('none', !n && f.id !== 'all');
        chipEls[f.id].querySelector('i').textContent = n ? String(n) : '';
      });
      var live = Sports.pick(list, 'live').length;
      count.innerHTML = live ? '<i></i>' + live + ' en vivo ahora' : '';
    }
    function draw() {
      Object.keys(chipEls).forEach(function (k) { chipEls[k].classList.toggle('on', k === filter); });
      var l = Sports.pick(list, filter);
      cards.innerHTML = '';
      if (!l.length) {
        cards.appendChild(h('<div class="sp-empty">' + (filter === 'live' ? 'Ahora mismo no hay partidos en vivo.' : 'No hay partidos en las próximas horas.') + '</div>'));
        return;
      }
      l.slice(0, 30).forEach(function (m) { cards.appendChild(matchTile(m)); });
    }
    function setFilter(f) { if (f === filter) return; filter = f; draw(); }
    sec._update = function (fresh) {
      list = fresh || [];
      counts();
      // Al actualizar, las tarjetas que ya están se redibujan en su sitio (no se pierde el foco).
      var shown = cards.querySelectorAll('.mt.focusable'), byId = {};
      list.forEach(function (m) { byId[m.id] = m; });
      if (shown.length && Array.prototype.every.call(shown, function (el) { return byId[el._match.id] && byId[el._match.id].state !== 'post'; })) {
        Array.prototype.forEach.call(shown, function (el) { el._draw(byId[el._match.id]); });
      } else if (!cards.contains(Nav.current())) draw();
    };
    sec._first = function (fresh) {
      list = fresh || [];
      if (!Sports.pick(list, 'all').length) { sec.style.display = 'none'; return; }
      counts();
      draw();
    };
    return sec;
  }

  // ---------------------------------------------------------------- filas de Extras (también en Películas y Series)

  var ICON_BELL = '<svg viewBox="0 0 24 24"><path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>';

  /** «Porque viste…»: hueco que se llena con hasta [max] filas cuando llegan las recomendaciones. */
  function becauseRows(kind, max, make) {
    var holder = h('<div class="because-rows"></div>');
    if (!window.Extras || !window.Popular) return holder;
    Extras.because(kind, max).then(function (rows) {
      if (!document.body.contains(holder) && !holder.parentNode) return;
      rows.forEach(function (r) {
        var row = UI.row(r.title, 0, function () { return Promise.resolve(r.items); }, make, false,
          function (data) { App.go('grid', { title: r.title, kind: r.tv ? 'series' : 'vod', ids: [], items: data }); });
        holder.appendChild(row);
        row._load();
      });
    });
    return holder;
  }

  /** Series con capítulos nuevos (de Continuar viendo y de las categorías «en emisión»). */
  function newEpisodesRow(open) {
    var row = UI.row('Nuevos episodios', 0, function () { return Extras.newEpisodes(); }, function (item) {
      return UI.wide(item, { badge: item._newEps ? (item._newEps > 1 ? '+' + item._newEps + ' EPISODIOS' : 'NUEVO EPISODIO') : 'EN EMISIÓN',
        tag: Titles.language(item.name) || '' }, function () { open(item); }, function () { Screens.favOptions(item); });
    }, true, function (data) { App.go('grid', { title: 'Nuevos episodios', kind: 'series', ids: [], items: data }); });
    return row;
  }

  /** Próximamente: estrenos que llegan, con «Avísame cuando esté en la lista». */
  function upcomingTile(u) {
    var it = { type: 'upcoming', id: 'u' + u.tmdb, name: u.title, icon: u.backdrop || u.poster };
    var el = UI.wide(it, { badge: Extras.dateText(u.date), tag: Extras.watching(u) ? '🔔 Te avisamos' : (u.tv ? 'Serie' : 'Cine') }, function () {
      var on = Extras.watching(u);
      UI.choose(u.title, [{ label: on ? 'Quitar el aviso' : 'Avísame cuando esté en la lista', action: function () {
        var now = Extras.toggleWatch(u);
        UI.toast(now ? 'Te avisaremos cuando «' + u.title + '» esté disponible' : 'Aviso quitado');
        var tag = el.querySelector('.wbadges span:not(.new)');
        if (tag) tag.textContent = now ? '🔔 Te avisamos' : (u.tv ? 'Serie' : 'Cine');
      } }], (u.tv ? 'Serie · ' : 'Estreno · ') + Extras.dateText(u.date) + (u.plot ? '\n\n' + u.plot : ''));
    });
    return el;
  }
  function upcomingRow(kind) {
    return UI.row('Próximamente', 0, function () {
      if (kind) return Extras.upcoming(kind === 'series');
      return Promise.all([Extras.upcoming(false), Extras.upcoming(true)]).then(function (r) {
        var out = [];
        for (var i = 0; out.length < 30 && (i < r[0].length || i < r[1].length); i++) { if (r[0][i]) out.push(r[0][i]); if (r[1][i]) out.push(r[1][i]); }
        return out.sort(function (a, b) { return a.date.localeCompare(b.date); });
      });
    }, upcomingTile, true);
  }

  /** Sagas: una tarjeta por saga; al pulsarla, sus películas en orden. */
  function sagasRow() {
    var row = UI.row('Sagas', 0, function () { return Extras.sagas(); }, function (s) {
      var it = { type: 'saga', id: 's' + s.id, name: s.name, icon: s.backdrop || s.poster };
      return UI.wide(it, { badge: s.items.length + (s.items.length === 1 ? ' PELÍCULA' : ' PELÍCULAS'), tag: s.items.length < s.total ? s.items.length + ' de ' + s.total : 'Completa' },
        function () { App.go('grid', { title: s.name, kind: 'vod', ids: [], items: s.items, ordered: true }); });
    }, true);
    row._unit = ['saga', 'sagas'];
    return row;
  }

  /** Lo que el cliente pidió con «Avísame cuando esté» y ya ha llegado a la lista. */
  function announceArrivals() {
    if (!window.Extras || !window.Popular) return;
    if (UI.modalOpen() || Playback.active()) { setTimeout(announceArrivals, 20000); return; }
    Extras.arrived().then(function (r) {
      if (!r.length) return;
      if (UI.modalOpen()) { setTimeout(announceArrivals, 20000); return; }
      var x = r[0];
      UI.choose('¡Ya disponible!', [{ label: 'Ver «' + Titles.clean(x.item.name) + '»', action: function () { App.go('detail', { item: x.item }); } }],
        '«' + x.title + '» ya está en tu lista' + (r.length > 1 ? ' (y ' + (r.length - 1) + ' más que pediste)' : '') + '.');
    });
  }

  /** Recordatorios de partidos y programas: aviso 5 minutos antes. */
  function startReminders() {
    if (!window.Extras) return;
    Extras.watchReminders(function (r) {
      var go = r.kind === 'match' ? function () { App.go('match', { match: r.data }); }
        : function () { if (r.data) Playback.start([r.data], 0, true); };
      UI.choose('Está a punto de empezar', [{ label: r.kind === 'match' ? 'Ver el partido' : 'Ver el canal', action: go }],
        r.title + ' · ' + Titles.hhmm(r.at));
    });
  }
  function matchReminder(m) {
    var on = Extras.toggleReminder({ id: 'match:' + m.id, kind: 'match', title: m.home.name + ' – ' + m.away.name, at: new Date(m.date).getTime(), data: m });
    UI.toast(on ? 'Te avisaremos 5 minutos antes' : 'Aviso quitado');
    return on;
  }

  Screens.extras = { because: becauseRows, newEpisodes: newEpisodesRow, upcoming: upcomingRow, sagas: sagasRow, matchReminder: matchReminder, ICON_BELL: ICON_BELL };

  function home(screen) {
    var app = document.getElementById('app');
    app.classList.add('home-mode');
    var p = h('<div class="page home"></div>');
    screen.appendChild(p);
    var open = function (item) { App.go('detail', { item: item }); };
    var make = function (item) { return UI.poster(item, function () { open(item); }, function () { Screens.favOptions(item); }); };

    // ---- Destacado a pantalla completa: tendencias de hoy (películas y series alternadas).
    var hero = h('<div class="home-hero loading nav-block" data-top="1"><div class="hh-info">' +
      '<div class="hh-kicker"></div><h1>IxTV Player</h1><div class="hh-meta"></div><div class="hh-plot"></div>' +
      '<div class="buttons"><div class="btn primary focusable">' + ICON_PLAY + '<span>Reproducir</span></div>' +
      '<div class="btn focusable">' + ICON_INFO + '<span>Ver detalles</span></div></div><div class="hero-dots"></div></div>' +
      '<div class="hh-resume focusable hidden"></div></div>');
    p.appendChild(hero);
    var slides = [], slide = 0, heroItem = null, heroTimer = null, info = {};
    var heroText = hero.querySelector('.hh-info'), dots = hero.querySelector('.hero-dots'), btns = hero.querySelectorAll('.btn');

    function details(item) {
      if (!info[item.id]) info[item.id] = (item.type === 'series' ? Api.seriesInfo(item.id) : Api.vodInfo(item.id)).then(null, function () { return {}; });
      return info[item.id];
    }
    function chip(t) { return t ? '<span>' + esc(t) + '</span>' : ''; }
    function setHero(item) {
      heroItem = item;
      hero.classList.remove('loading');
      var series = item.type === 'series';
      hero.querySelector('.hh-kicker').innerHTML = (item._rank ? '<b>N.º ' + item._rank + '</b> en tendencias' : 'Destacado') + ' · ' + (series ? 'Serie' : 'Película');
      var h1 = hero.querySelector('h1');
      h1.classList.remove('has-logo');
      h1.textContent = Titles.clean(item.name);
      if (window.Logos) Logos.apply(h1, { type: series ? 'series' : 'movie', id: item.id, name: item.name, tmdb: item.tmdb, year: item.year }, h1.textContent);
      var meta = function (x) {
        x = x || {};
        var r = Number(item.rating || x.rating) || 0;
        return (r ? '<span class="star">★ ' + r.toFixed(1) + '</span>' : '') + chip(String(x.year || item.year || '').substring(0, 4)) +
          chip((x.genre || item.genre || '').split(/[,/]/)[0]) + chip(Titles.language(item.name) || '');
      };
      hero.querySelector('.hh-meta').innerHTML = meta();
      hero.querySelector('.hh-plot').textContent = item.plot || item.tmdbPlot || '';
      btns[0].querySelector('span').textContent = series ? 'Ver episodios' : 'Reproducir';
      if (App.shown(hero)) Screens.setBackdrop(item.tmdbBackdrop || item.backdrop || item.icon || '');
      details(item).then(function (x) {
        if (heroItem !== item || !document.body.contains(hero)) return;
        hero.querySelector('.hh-meta').innerHTML = meta(x);
        if (x.plot && !item.tmdbPlot) hero.querySelector('.hh-plot').textContent = x.plot;
        if (!item.tmdbBackdrop && !item.backdrop && x.backdrop && App.shown(hero)) Screens.setBackdrop(x.backdrop);
      });
      Array.prototype.forEach.call(dots.children, function (d, i) { d.classList.toggle('on', i === slide); });
    }
    function goSlide(dir) {
      if (slides.length < 2) return;
      slide = (slide + dir + slides.length) % slides.length;
      heroText.classList.add('swap');
      setTimeout(function () { if (document.body.contains(hero)) { setHero(slides[slide]); heroText.classList.remove('swap'); } }, 250);
      startTimer();
    }
    function startTimer() {
      clearInterval(heroTimer);
      heroTimer = setInterval(function () {
        if (!document.body.contains(hero)) { clearInterval(heroTimer); return; }
        if (Playback.active() || UI.modalOpen() || document.hidden || !App.shown(hero)) return;
        var cur = Nav.current();
        if (cur && !hero.contains(cur) && !(document.getElementById('topbar') || document.body).contains(cur)) return;
        goSlide(1);
      }, 9000);
    }
    function setSlides(list) {
      var seen = {};
      slides = list.filter(function (it) {
        var k = it.type + (it.tmdb ? 't' + it.tmdb : Titles.clean(it.name).toLowerCase());
        if (!it.icon || seen[k]) return false;
        seen[k] = 1; return true;
      }).slice(0, 10);
      if (!slides.length) return;
      slide = 0;
      dots.innerHTML = slides.length > 1 ? slides.map(function () { return '<span></span>'; }).join('') : '';
      setHero(slides[0]);
      if (slides.length > 1) startTimer();
    }
    act(btns[0], function () { if (heroItem) { if (heroItem.type === 'series') open(heroItem); else Playback.playItem(heroItem); } });
    act(btns[1], function () { if (heroItem) open(heroItem); });
    btns[0]._side = function (dir) { if (dir === 'left') goSlide(-1); };
    btns[1]._side = function (dir) { if (dir === 'right') goSlide(1); };

    // «Reanudar …» arriba a la derecha: lo último que se dejó a medias.
    var cont = Store.continueWatching('movie').concat(Store.continueWatching('episode'))
      .filter(function (c) { return !Api.hiddenItem(c.item); })
      .sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    if (cont.length) {
      var last = cont[0].item, resume = hero.querySelector('.hh-resume');
      resume.innerHTML = ICON_PLAY + '<small>Reanudar</small><b>' + esc(Titles.clean(last.seriesName ? last.seriesName + ' · ' + last.name : last.name)) + '</b>';
      resume.classList.remove('hidden');
      act(resume, function () { if (last.type === 'episode') Playback.start([last], 0, false); else open(last); });
    }

    var topMovies = window.Popular ? Popular.row(false).then(null, function () { return []; }) : Promise.resolve([]);
    var topSeries = window.Popular ? Popular.row(true).then(null, function () { return []; }) : Promise.resolve([]);
    Promise.all([topMovies, topSeries]).then(function (r) {
      var mix = [];
      for (var i = 0; i < 5; i++) {
        if (r[0][i]) { r[0][i]._rank = i + 1; mix.push(r[0][i]); }
        if (r[1][i]) { r[1][i]._rank = i + 1; mix.push(r[1][i]); }
      }
      if (mix.length) { setSlides(mix); return; }
      Api.recentlyAdded('vod').then(function (l) {
        setSlides(l.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }));
      }, function () { /* sin destacado */ });
    });

    // ---- Deportes (un solo bloque).
    var kids = Api.kidsMode && Api.kidsMode();
    var sports = sportsBlock();
    if (!kids) {
      p.appendChild(sports);
      Sports.all().then(function (l) { if (document.body.contains(sports)) sports._first(l); });
    }

    // ---- Continuar viendo.
    if (cont.length) {
      p.appendChild(UI.row('Continuar viendo', cont.length, function () { return Promise.resolve(cont.map(function (c) { return c.item; })); },
        function (item) {
          var key = item.type + ':' + item.id, pr = Store.progress(key), pos = Store.position(key);
          var left = pr > 0 ? Math.max(0, pos / pr - pos) : 0, mins = Math.round(left / 60000);
          return UI.wide(item, { foot: true, progress: pr, left: mins ? 'Quedan ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') : '' }, function () {
            if (item.type === 'episode') Playback.start([item], 0, false); else open(item);
          }, function () {
            UI.choose(Titles.clean(item.name), [{ label: 'Quitar de Continuar viendo', action: function () { Store.removePosition(key); App.refresh(); } }]);
          });
        }, true));
    }

    // ---- Series que siguen con capítulos nuevos.
    if (window.Extras) p.appendChild(newEpisodesRow(open));

    // ---- Descargas (solo en el ordenador): lo guardado, para verlo sin internet.
    if (window.Downloads && Downloads.mode() === 'desktop') {
      var dlRow = UI.row('Mis descargas', 0, function () {
        return Downloads.all().then(function (l) {
          if (!l.length) dlRow.style.display = 'none';
          return l.slice(0, 30).map(function (d) { var it = Downloads.playable(d); it._dl = d; return it; });
        });
      }, function (it) {
        var d = it._dl, done = d.state === 'completed';
        return UI.wide(it, { foot: true, progress: done ? 0 : (d.total ? d.received / d.total : 0.01),
          left: done ? '' : Downloads.stateText(d) }, function () {
          if (done) Playback.start([it], 0, false); else App.go('downloads');
        }, function () { App.go('downloads'); });
      }, true, function () { App.go('downloads'); });
      p.appendChild(dlRow);
    }

    // ---- Lo mío: canales favoritos y Mi lista.
    var favCh = Api.safeList(Store.favorites('live'));
    if (favCh.length) {
      p.appendChild(UI.row('Mis canales', favCh.length, function () { return Promise.resolve(favCh); }, function (item, i, all) {
        return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
      }, true));
    }
    var favVod = Api.safeList(Store.favorites('movie').concat(Store.favorites('series')));
    if (favVod.length) p.appendChild(UI.row('Mi lista', favVod.length, function () { return Promise.resolve(favVod); }, make));

    // ---- Porque viste…: recomendaciones de lo último que se ha visto en este perfil.
    p.appendChild(becauseRows(null, 2, make));

    // ---- Lo más visto hoy.
    if (window.Popular) {
      var ranked = function (item, i) {
        var el = make(item);
        el.classList.add('ranked');
        el.insertBefore(h('<div class="rank-num">' + (i + 1) + '</div>'), el.firstChild);
        return el;
      };
      p.appendChild(UI.row('Top 10 películas hoy', 0, function () { return topMovies.then(function (l) { return l.slice(0, 10); }); }, ranked));
      p.appendChild(UI.row('Top 10 series hoy', 0, function () { return topSeries.then(function (l) { return l.slice(0, 10); }); }, ranked));
    }

    // ---- Novedades.
    var wideNew = function (badge) {
      return function (item) { return UI.wide(item, { badge: badge, tag: Titles.language(item.name) || '' }, function () { open(item); }, function () { Screens.favOptions(item); }); };
    };
    p.appendChild(UI.row('Recién llegadas: películas', 0, function () { return Api.recentlyAdded('vod'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Películas añadidas recientemente', kind: 'vod', ids: [], items: data }); }));
    p.appendChild(UI.row('Recién llegadas: series', 0, function () { return Api.recentlyAdded('series'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Series añadidas recientemente', kind: 'series', ids: [], items: data }); }));
    p.appendChild(UI.row('Estrenos de cine', 0, function () { return Api.newReleases('vod'); }, wideNew('ESTRENO'), true));
    if (window.Extras && window.Popular && Popular.hasKey()) {
      if (!kids) p.appendChild(upcomingRow(null));
      p.appendChild(sagasRow());
    }

    // ---- Eventos especiales: categorías de eventos y PPV de la lista.
    var ev = kids ? null : UI.row('Eventos especiales y PPV', 0, function () {
      return Api.categories('live').then(function (cats) {
        var ids = cats.filter(function (c) { return /\b(ppv|eventos?|events?|especiales?|ufc|boxeo|box|wwe)\b/i.test(c.name); }).slice(0, 4);
        if (!ids.length) { ev.style.display = 'none'; return []; }
        return Promise.all(ids.map(function (c) { return Api.liveStreams(c.id).then(null, function () { return []; }); }))
          .then(function (ls) { var l = [].concat.apply([], ls).slice(0, 60); if (!l.length) ev.style.display = 'none'; return l; });
      });
    }, function (item, i, all) {
      return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
    }, true);
    if (ev) p.appendChild(ev);

    // Marcadores al día mientras se mira Inicio (cada minuto).
    var tick = setInterval(function () {
      if (!document.body.contains(p)) { clearInterval(tick); return; }
      if (Playback.active() || document.hidden || !App.shown(p)) return;
      Sports.all(true).then(function (l) { if (document.body.contains(sports)) sports._update(l); });
    }, 60000);
    screen._cleanup = function () { clearInterval(heroTimer); clearInterval(tick); app.classList.remove('home-mode'); };
    // Al volver a Inicio desde otra sección: marcadores al día y el fondo del destacado.
    screen._resume = function () {
      if (heroItem) Screens.setBackdrop(heroItem.tmdbBackdrop || heroItem.backdrop || heroItem.icon || '');
      Sports.all().then(function (l) { if (App.shown(sports)) sports._update(l); });
    };

    UI.watchRows(screen);
    Preload.soon(4000);
    setTimeout(announceArrivals, 6000);
    if (!startReminders.on) { startReminders.on = true; startReminders(); }
    return null;
  }

  Screens.home = home;
})();
