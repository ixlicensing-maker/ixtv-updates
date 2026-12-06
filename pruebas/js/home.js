/*
 * Pestaña «Inicio»: destacados (tendencias de películas y series), fútbol en directo (marcadores de
 * ESPN, sin clave), Continuar viendo, favoritos, Top 10, novedades y eventos especiales.
 * Al pulsar un partido se buscan los canales de la lista que suelen emitir esa competición.
 */
var Sports = (function () {
  'use strict';
  var BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
  // Competiciones (código de ESPN), su grupo y palabras para encontrar el canal en la lista.
  var LEAGUES = [
    { id: 'col.1', name: 'Liga BetPlay', group: 'col', ch: ['win sport', 'win+', 'winsport'] },
    { id: 'col.2', name: 'Torneo BetPlay', group: 'col', ch: ['win sport', 'win+', 'winsport'] },
    { id: 'col.copa', name: 'Copa Colombia', group: 'col', ch: ['win sport', 'win+', 'winsport'] },
    { id: 'esp.1', name: 'LaLiga', group: 'eur', ch: ['laliga', 'la liga', 'dazn', 'movistar'] },
    { id: 'uefa.champions', name: 'Champions League', group: 'eur', ch: ['champions', 'liga de campeones', 'movistar', 'espn', 'tnt sport'] },
    { id: 'eng.1', name: 'Premier League', group: 'eur', ch: ['premier', 'dazn', 'espn', 'sky sport'] },
    { id: 'conmebol.libertadores', name: 'Copa Libertadores', group: 'lat', ch: ['libertadores', 'espn', 'fox sport', 'dsports', 'directv sport', 'paramount'] },
    { id: 'conmebol.sudamericana', name: 'Copa Sudamericana', group: 'lat', ch: ['sudamericana', 'espn', 'dsports', 'directv sport'] },
    { id: 'arg.1', name: 'Liga Argentina', group: 'lat', ch: ['tnt sport', 'espn premium', 'tyc', 'espn'] },
    { id: 'mex.1', name: 'Liga MX', group: 'lat', ch: ['tudn', 'fox sport', 'espn', 'azteca', 'canal 5', 'televisa'] },
    { id: 'bra.1', name: 'Brasileirão', group: 'lat', ch: ['premiere', 'sportv', 'globo', 'espn'] },
    { id: 'chi.1', name: 'Liga de Chile', group: 'lat', ch: ['tnt sport', 'tnt sports chile'] },
    { id: 'per.1', name: 'Liga 1 Perú', group: 'lat', ch: ['liga 1', 'gol peru', 'l1max'] },
    { id: 'ecu.1', name: 'LigaPro Ecuador', group: 'lat', ch: ['gol tv', 'golty', 'ecdf', 'zapping'] },
    { id: 'ita.1', name: 'Serie A', group: 'eur', ch: ['serie a', 'espn', 'dazn'] },
    { id: 'ger.1', name: 'Bundesliga', group: 'eur', ch: ['bundesliga', 'espn', 'movistar', 'dazn'] },
    { id: 'fra.1', name: 'Ligue 1', group: 'eur', ch: ['ligue 1', 'dazn', 'espn', 'movistar'] },
    { id: 'uefa.europa', name: 'Europa League', group: 'eur', ch: ['europa league', 'movistar', 'espn'] }
  ];
  var byId = {};
  LEAGUES.forEach(function (l, i) { l.order = i; byId[l.id] = l; });
  var cache = { at: 0, list: null, pending: null };

  function get(url) {
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = 12000;
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) { /* nada */ } resolve(x.status === 200 ? d : null); };
      x.onerror = x.ontimeout = function () { resolve(null); };
      try { x.send(); } catch (e) { resolve(null); }
    });
  }

  function team(c) {
    var t = (c && c.team) || {};
    return { name: t.shortDisplayName || t.displayName || t.name || '', logo: t.logo || '', score: c && c.score != null ? String(c.score) : '' };
  }

  function parse(league, data) {
    var out = [];
    ((data && data.events) || []).forEach(function (e) {
      var comp = (e.competitions || [])[0] || {};
      var cs = comp.competitors || [];
      var home = null, away = null;
      cs.forEach(function (c) { if (c.homeAway === 'home') home = c; else away = c; });
      if (!home || !away) { home = cs[0]; away = cs[1]; }
      var st = (e.status || {}).type || {};
      out.push({
        id: e.id, league: league, date: Date.parse(e.date) || 0,
        state: st.state || 'pre',               // pre | in | post
        clock: (e.status || {}).displayClock || st.shortDetail || '',
        detail: st.shortDetail || '',
        home: team(home), away: team(away),
        venue: ((comp.venue || e.venue || {}).fullName) || ((comp.venue || e.venue || {}).displayName) || ''
      });
    });
    return out;
  }

  /** Partidos de hoy de todas las competiciones (en caché un minuto). */
  function all(force) {
    if (!force && cache.list && Date.now() - cache.at < 60000) return Promise.resolve(cache.list);
    if (cache.pending) return cache.pending;
    cache.pending = Promise.all(LEAGUES.map(function (l) {
      return get(BASE + l.id + '/scoreboard?lang=es&region=co').then(function (d) { return parse(l, d); });
    })).then(function (lists) {
      var list = [].concat.apply([], lists);
      cache = { at: Date.now(), list: list, pending: null };
      return list;
    }, function () { cache.pending = null; return cache.list || []; });
    return cache.pending;
  }

  var RANK = { 'in': 0, pre: 1, post: 2 };
  /** En juego primero; luego los próximos (por hora) y los terminados (los últimos primero). */
  function sort(list) {
    return list.slice().sort(function (a, b) {
      if (a.state !== b.state) return RANK[a.state] - RANK[b.state];
      if (a.state === 'post') return b.date - a.date;
      if (a.state === 'pre') return a.date - b.date;
      return a.league.order - b.league.order;
    });
  }

  function group(list, g) { return sort(list.filter(function (m) { return !g || m.league.group === g; })); }

  /** Lo más interesante ahora: lo que está en juego o empieza en las próximas horas. */
  function highlights(list) {
    var now = Date.now();
    var hot = list.filter(function (m) { return m.state === 'in' || (m.state === 'pre' && m.date - now < 6 * 3600000); });
    return sort(hot.length ? hot : list).slice(0, 20);
  }

  function norm(s) {
    s = String(s || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s;
  }

  /** Canales de la lista que seguramente emiten el partido (por competición y equipos). */
  function channelsFor(match, channels) {
    var keys = match.league.ch.map(norm);
    var teams = [match.home.name, match.away.name].map(norm).filter(function (t) { return t.length > 3; });
    var scored = [];
    channels.forEach(function (c) {
      var n = norm(Titles.clean(c.name));
      var s = 0;
      keys.forEach(function (k, i) { if (n.indexOf(k) >= 0) s += 10 - Math.min(i, 6); });
      teams.forEach(function (t) { if (n.indexOf(t) >= 0) s += 12; });
      if (s) scored.push({ c: c, s: s + (/\b(fhd|hd|4k)\b/.test(n) ? 1 : 0) });
    });
    scored.sort(function (a, b) { return b.s - a.s; });
    return scored.slice(0, 12).map(function (x) { return x.c; });
  }

  return { all: all, group: group, highlights: highlights, channelsFor: channelsFor, leagues: LEAGUES };
})();

(function () {
  'use strict';
  var h = UI.h, act = UI.act, esc = Titles.esc;
  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_INFO = '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';

  function two(n) { return n < 10 ? '0' + n : String(n); }
  function when(m) {
    if (m.state === 'in') return '<i class="live-dot"></i>EN VIVO · ' + esc(m.clock);
    if (m.state === 'post') return 'FINAL';
    var d = new Date(m.date), now = new Date();
    var t = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return 'HOY · ' + t;
    var tm = new Date(now.getTime() + 86400000);
    return (d.toDateString() === tm.toDateString() ? 'MAÑANA · ' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + ' · ') + t;
  }

  function teamRow(t, showScore, lead) {
    var logo = t.logo ? '<img src="' + esc(t.logo) + '" alt="" data-hide-err="1">' : '<span class="m-noflag"></span>';
    return '<div class="m-team' + (lead ? ' lead' : '') + '">' + logo + '<b>' + esc(t.name) + '</b>' + (showScore ? '<em>' + esc(t.score) + '</em>' : '') + '</div>';
  }

  /** Tarjeta de partido (se actualiza sola mientras se mira Inicio). */
  function matchTile(m) {
    var el = h('<div class="mtile focusable" data-key="match:' + esc(m.id) + '"></div>');
    el._draw = function (x) {
      var score = x.state !== 'pre';
      var hs = Number(x.home.score) || 0, as = Number(x.away.score) || 0;
      el.classList.remove('state-pre', 'state-in', 'state-post');
      el.classList.add('state-' + x.state);
      el.innerHTML = '<div class="m-head"><span>' + esc(x.league.name) + '</span><span class="m-when">' + when(x) + '</span></div>' +
        teamRow(x.home, score, score && hs > as) + teamRow(x.away, score, score && as > hs) +
        '<div class="m-venue">' + esc(x.venue) + '</div>';
      el._match = x;
    };
    el._draw(m);
    el._kicker = m.league.name; el._title = m.home.name + ' – ' + m.away.name;
    act(el, function () { watchMatch(el._match); });
    return el;
  }

  /** Busca en la lista los canales que suelen emitir el partido y deja elegir. */
  function watchMatch(m) {
    UI.toast('Buscando el canal…', 1500);
    Api.liveStreams(null).then(function (channels) {
      var found = Sports.channelsFor(m, channels || []);
      if (!found.length) {
        UI.choose(m.home.name + ' – ' + m.away.name, [{ label: 'Buscar en todos los canales', action: function () { App.go('search', { q: m.league.ch[0] }); } }],
          'No encontramos un canal de ' + m.league.name + ' en tu lista. Prueba a buscarlo a mano.');
        return;
      }
      UI.choose(m.home.name + ' – ' + m.away.name, found.map(function (c, i) {
        return { label: Titles.clean(c.name), action: function () { Playback.start(found, i, true); } };
      }), m.league.name + ' · ' + (m.state === 'in' ? 'en vivo ahora' : m.state === 'pre' ? 'empieza ' + when(m).replace(/<[^>]+>/g, '').toLowerCase() : 'terminado') +
        '\nCanales de tu lista que suelen emitirlo:');
    }, function () { UI.toast('No se pudieron cargar los canales'); });
  }

  function home(screen) {
    var p = h('<div class="page"></div>');
    screen.appendChild(p);
    var open = function (item) { App.go('detail', { item: item }); };
    var make = function (item) { return UI.poster(item, function () { open(item); }, function () { Screens.favOptions(item); }); };

    // ---- Destacado: tendencias de hoy (películas y series alternadas) que están en la lista.
    var hero = h('<div class="hero home-hero nav-block" data-top="1"><div class="hero-poster"></div><div class="hero-info">' +
      '<div class="kicker">DESTACADO</div><h1>IxTV Player</h1><div class="meta"></div><div class="plot"></div>' +
      '<div class="buttons"><div class="btn primary focusable">' + ICON_PLAY + '<span>Reproducir</span></div>' +
      '<div class="btn focusable">' + ICON_INFO + '<span>Ver detalles</span></div></div><div class="hero-dots"></div></div></div>');
    p.appendChild(hero);
    var slides = [], slide = 0, heroItem = null, heroTimer = null, info = {};
    var heroText = hero.querySelector('.hero-info'), dots = hero.querySelector('.hero-dots'), btns = hero.querySelectorAll('.btn');

    function details(item) {
      if (!info[item.id]) info[item.id] = (item.type === 'series' ? Api.seriesInfo(item.id) : Api.vodInfo(item.id)).then(null, function () { return {}; });
      return info[item.id];
    }
    function setHero(item) {
      heroItem = item;
      var series = item.type === 'series';
      hero.querySelector('.kicker').textContent = (item._rank ? 'N.º ' + item._rank + ' EN TENDENCIAS · ' : 'DESTACADO · ') + (series ? 'SERIE' : 'PELÍCULA');
      var h1 = hero.querySelector('h1');
      h1.classList.remove('has-logo');
      h1.textContent = Titles.clean(item.name);
      if (window.Logos) Logos.apply(h1, { type: series ? 'series' : 'movie', id: item.id, name: item.name, tmdb: item.tmdb, year: item.year }, h1.textContent);
      var icon = item.icon ? Api.webUrl(item.icon) : '';
      hero.querySelector('.hero-poster').style.backgroundImage = icon ? 'url("' + icon.replace(/"/g, '%22') + '")' : '';
      var meta = function (x) {
        x = x || {};
        var r = Number(item.rating || x.rating) || 0;
        return [r ? '★ ' + r.toFixed(1) : '', String(x.year || item.year || '').substring(0, 4), x.genre || item.genre || '', Titles.language(item.name) || '']
          .filter(Boolean).join('   ·   ');
      };
      hero.querySelector('.meta').textContent = meta();
      hero.querySelector('.plot').textContent = item.plot || item.tmdbPlot || '';
      btns[0].querySelector('span').textContent = series ? 'Ver episodios' : 'Reproducir';
      Screens.setBackdrop(item.tmdbBackdrop || item.backdrop || item.icon || '');
      details(item).then(function (x) {
        if (heroItem !== item || !document.body.contains(hero)) return;
        hero.querySelector('.meta').textContent = meta(x);
        if (x.plot && !item.tmdbPlot) hero.querySelector('.plot').textContent = x.plot;
        if (!item.tmdbBackdrop && !item.backdrop && x.backdrop) Screens.setBackdrop(x.backdrop);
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
        if (Playback.active() || UI.modalOpen() || document.hidden) return;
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

    var topMovies = window.Popular ? Popular.row(false).then(null, function () { return []; }) : Promise.resolve([]);
    var topSeries = window.Popular ? Popular.row(true).then(null, function () { return []; }) : Promise.resolve([]);
    Promise.all([topMovies, topSeries]).then(function (r) {
      var mix = [];
      for (var i = 0; i < 5; i++) {
        if (r[0][i]) { r[0][i]._rank = i + 1; mix.push(r[0][i]); }
        if (r[1][i]) { r[1][i]._rank = i + 1; mix.push(r[1][i]); }
      }
      if (mix.length) { setSlides(mix); return; }
      // Sin TMDB: lo último que ha subido el proveedor, con nota.
      Api.recentlyAdded('vod').then(function (l) {
        setSlides(l.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }));
      }, function () { hero.style.display = 'none'; });
    });

    // ---- Filas.
    var sportsRows = [];
    function sportsRow(title, pick) {
      var row = UI.row(title, 0, function () {
        return Sports.all().then(function (list) {
          var l = pick(list);
          if (!l.length) row.style.display = 'none';
          return l;
        });
      }, function (m) { var t = matchTile(m); return t; }, true);
      row.classList.add('sports-row');
      row._unit = ['partido', 'partidos'];
      sportsRows.push(row);
      p.appendChild(row);
    }
    sportsRow('Fútbol en directo', Sports.highlights);

    var cont = Store.continueWatching('movie').concat(Store.continueWatching('episode'))
      .filter(function (c) { return !Api.hiddenItem(c.item); })
      .sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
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

    var favCh = Api.safeList(Store.favorites('live'));
    if (favCh.length) {
      p.appendChild(UI.row('Mis canales', favCh.length, function () { return Promise.resolve(favCh); }, function (item, i, all) {
        return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
      }, true));
    }
    var favVod = Api.safeList(Store.favorites('movie').concat(Store.favorites('series')));
    if (favVod.length) p.appendChild(UI.row('Mi lista', favVod.length, function () { return Promise.resolve(favVod); }, make));

    sportsRow('Fútbol colombiano', function (l) { return Sports.group(l, 'col'); });
    sportsRow('Fútbol en Latinoamérica', function (l) { return Sports.group(l, 'lat'); });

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
    var wideNew = function (badge) {
      return function (item) { return UI.wide(item, { badge: badge, tag: Titles.language(item.name) || '' }, function () { open(item); }, function () { Screens.favOptions(item); }); };
    };
    p.appendChild(UI.row('Películas añadidas recientemente', 0, function () { return Api.recentlyAdded('vod'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Películas añadidas recientemente', kind: 'vod', ids: [], items: data }); }));
    p.appendChild(UI.row('Series añadidas recientemente', 0, function () { return Api.recentlyAdded('series'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Series añadidas recientemente', kind: 'series', ids: [], items: data }); }));
    p.appendChild(UI.row('Estrenos de cine', 0, function () { return Api.newReleases('vod'); }, wideNew('ESTRENO'), true));

    // ---- Eventos especiales: categorías de canales de eventos y PPV de la lista.
    var ev = UI.row('Eventos especiales', 0, function () {
      return Api.categories('live').then(function (cats) {
        var ids = cats.filter(function (c) { return /\b(ppv|eventos?|events?|especiales?|ufc|boxeo|box|wwe|nba|nfl|f1|formula)\b/i.test(c.name); }).slice(0, 4);
        if (!ids.length) { ev.style.display = 'none'; return []; }
        return Promise.all(ids.map(function (c) { return Api.liveStreams(c.id).then(null, function () { return []; }); }))
          .then(function (ls) { var l = [].concat.apply([], ls).slice(0, 60); if (!l.length) ev.style.display = 'none'; return l; });
      });
    }, function (item, i, all) {
      return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
    }, true);
    p.appendChild(ev);

    sportsRow('Fútbol europeo', function (l) { return Sports.group(l, 'eur'); });

    // Marcadores al día mientras se mira Inicio (cada minuto).
    var tick = setInterval(function () {
      if (!document.body.contains(p)) { clearInterval(tick); return; }
      if (Playback.active() || document.hidden) return;
      Sports.all(true).then(function (list) {
        var byId = {};
        list.forEach(function (m) { byId[m.id] = m; });
        Array.prototype.forEach.call(p.querySelectorAll('.mtile'), function (el) {
          var m = el._match && byId[el._match.id];
          if (m) el._draw(m);
        });
      });
    }, 60000);
    screen._cleanup = function () { clearInterval(heroTimer); clearInterval(tick); };

    UI.watchRows(screen);
    return null;
  }

  Screens.home = home;
})();
