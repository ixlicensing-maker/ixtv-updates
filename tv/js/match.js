/*
 * Centro del partido: marcador grande, minuto a minuto, estadísticas, alineaciones, tabla y forma
 * (datos de ESPN, sin clave) y, a la derecha, la vista previa en directo con los canales de la lista
 * que lo emiten (primero los canales de evento y el que el cliente eligió para esa competición).
 */
(function () {
  'use strict';
  var h = UI.h, act = UI.act, esc = Titles.esc;
  var PV = { x: 1220, y: 128, w: 620, h: 349 };   // vista previa en el lienzo 1920×1080
  var ICON = {
    goal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.4 2.5-1.3 4h-4.2l-1.3-4zM12 3v4.5M15.4 10L20 8.5M14.1 14l2.7 3.8M9.9 14l-2.7 3.8M8.6 10L4 8.5"/></svg>',
    sub: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',
    half: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    yellow: '<i class="card y"></i>', red: '<i class="card r"></i>',
    play: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/></svg>'
  };
  ICON.own = ICON.goal; ICON.score = ICON.goal; ICON.end = ICON.half; ICON.start = ICON.half; ICON.miss = ICON.goal;
  var TABS = {
    soccer: [['events', 'Minuto a minuto'], ['stats', 'Estadísticas'], ['lineups', 'Alineaciones'], ['table', 'Tabla'], ['form', 'Forma']],
    other: [['events', 'Jugadas'], ['stats', 'Estadísticas'], ['leaders', 'Líderes'], ['table', 'Tabla'], ['form', 'Forma']]
  };

  function two(n) { return n < 10 ? '0' + n : String(n); }
  function when(ms) {
    var d = new Date(ms), now = new Date(), t = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return 'Hoy ' + t;
    if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return 'Mañana ' + t;
    return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }) + ' · ' + t;
  }
  function num(v) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }

  function screen(el, params) {
    var m = params.match;
    var soccer = m.league.sport === 'soccer';
    var app = document.getElementById('app');
    app.classList.add('match-mode');
    Screens.setBackdrop(null);
    var S = { data: null, tab: 'events', filter: /^es/i.test(navigator.language || 'es') ? 'es' : 'all', ranked: [], shown: [],
      previewId: null, previewTimer: null, alive: true, moved: false, tsTried: false };

    var root = h('<div class="mc">' +
      '<div class="mc-hole"></div><div class="mc-glow"></div>' +
      '<div class="mc-left">' +
        '<div class="mc-crumb">Deportes · <b>' + esc(m.league.name) + '</b></div>' +
        '<div class="mc-score"></div>' +
        '<div class="mc-tabs hscroll nav-block"></div>' +
        '<div class="mc-body vscroll"></div>' +
      '</div>' +
      '<div class="mc-right">' +
        '<div class="mc-pv"><div class="mc-pv-badge hidden"><i></i>EN VIVO</div><div class="mc-pv-msg">Buscando canales…</div>' +
          '<div class="mc-pv-spin hidden"></div><div class="mc-pv-foot hidden"></div></div>' +
        '<div class="mc-chhead"><b>Ver en vivo</b><span></span></div>' +
        '<div class="mc-filters nav-block"></div>' +
        '<div class="mc-list vscroll"></div>' +
      '</div>' +
      '<div class="mc-hints"><span><kbd>OK</kbd>Ver en pantalla completa</span><span><kbd>▲▼</kbd>Vista previa de otro canal</span>' +
        '<span><kbd>Mantén OK</kbd>Usar siempre para ' + esc(m.league.name) + '</span></div>' +
      '</div>');
    el.appendChild(root);
    var scoreEl = root.querySelector('.mc-score'), tabsEl = root.querySelector('.mc-tabs'), body = root.querySelector('.mc-body');
    var pv = root.querySelector('.mc-pv'), list = root.querySelector('.mc-list'), filters = root.querySelector('.mc-filters');
    var chhead = root.querySelector('.mc-chhead span');

    // ---------------------------------------------------------- marcador
    function logo(t) {
      return t.logo ? '<img src="' + esc(t.logo) + '" alt="" data-hide-err="1">' : '<span class="mc-badge">' + esc((t.abbr || t.name).substring(0, 3)) + '</span>';
    }
    function drawScore() {
      var d = S.data || {}, state = d.state || m.state;
      var hs = d.homeScore != null ? d.homeScore : m.home.score, as = d.awayScore != null ? d.awayScore : m.away.score;
      var clock = d.clock || m.clock;
      var mid = state === 'pre' ? '<div class="mc-vs">VS</div>' : '<div class="mc-result">' + esc(hs || '0') + '<em>–</em>' + esc(as || '0') + '</div>';
      var status = state === 'in' ? '<div class="mc-status live"><i></i>EN VIVO · ' + esc(clock) + '</div>'
        : state === 'post' ? '<div class="mc-status">Final</div>' : '<div class="mc-status">' + esc(when(m.date)) + '</div>';
      var scorers = (d.scorers || []).map(function (s) { return '<span class="' + s.side + '">' + ICON.goal + esc(s.name) + ' ' + esc(s.min) + '</span>'; }).join('');
      scoreEl.innerHTML = '<div class="mc-team">' + logo(m.home) + '<b>' + esc(m.home.name) + '</b></div>' +
        '<div class="mc-mid">' + mid + status + '</div>' +
        '<div class="mc-team">' + logo(m.away) + '<b>' + esc(m.away.name) + '</b></div>' +
        '<div class="mc-venue">' + esc([state === 'pre' ? '' : when(m.date), m.venue].filter(Boolean).join(' · ')) + '</div>' +
        (scorers ? '<div class="mc-scorers">' + scorers + '</div>' : '');
    }

    // ---------------------------------------------------------- pestañas
    function has(tab) {
      var d = S.data;
      if (!d) return tab === 'events';
      if (tab === 'events') return true;
      if (tab === 'stats') return d.stats.length > 0;
      if (tab === 'lineups') return d.lineups.length > 0;
      if (tab === 'table') return !!(d.table && d.table.rows.length);
      if (tab === 'form') return d.form.length > 0;
      if (tab === 'leaders') return d.leaders.length > 0;
      return false;
    }
    function drawTabs() {
      var defs = (soccer ? TABS.soccer : TABS.other).filter(function (t) { return has(t[0]); });
      if (!defs.some(function (t) { return t[0] === S.tab; })) S.tab = defs[0][0];
      var cur = Nav.current(), focusedTab = cur && tabsEl.contains(cur) ? cur._tab : null;
      tabsEl.innerHTML = '';
      defs.forEach(function (t) {
        var c = h('<div class="mc-tab focusable' + (t[0] === S.tab ? ' on' : '') + '">' + esc(t[1]) + '</div>');
        c._tab = t[0];
        act(c, function () { setTab(t[0]); var f = body.querySelector('.focusable'); if (f) Nav.focus(f); });
        c.addEventListener('navfocus', function () { setTab(t[0]); });
        tabsEl.appendChild(c);
        if (focusedTab === t[0]) Nav.focus(c);
      });
    }
    function setTab(t) {
      if (S.tab === t) return;
      S.tab = t;
      Array.prototype.forEach.call(tabsEl.children, function (c) { c.classList.toggle('on', c._tab === t); });
      drawBody();
    }

    function row(html, cls) {
      var head = /\bhead\b/.test(cls || '');
      var r = h('<div class="mc-row' + (head ? '' : ' focusable') + ' ' + (cls || '') + '">' + html + '</div>');
      body.appendChild(r); return r;
    }
    function empty(text) { body.innerHTML = '<div class="mc-empty">' + esc(text) + '</div>'; }

    function drawBody() {
      var d = S.data;
      body.innerHTML = '';
      body.scrollTop = 0;
      if (!d) { empty(S.failed ? 'No se pudieron cargar los datos del partido.' : 'Cargando datos del partido…'); return; }
      var tab = S.tab;
      if (tab === 'events') {
        if (!d.events.length) { empty(d.state === 'pre' || m.state === 'pre' ? 'El partido aún no ha empezado. Aquí irán los goles, cambios y tarjetas.' : 'Todavía no hay jugadas destacadas.'); return; }
        d.events.forEach(function (e) {
          row('<span class="mc-min">' + esc(e.min) + '</span><span class="mc-ico k-' + e.k + '">' + (ICON[e.k] || ICON.play) + '</span>' +
            '<span class="mc-txt"><b>' + esc(e.title) + '</b>' + (e.sub ? '<small>' + esc(e.sub) + '</small>' : '') + '</span>', 'ev k-' + e.k);
        });
      } else if (tab === 'stats') {
        row('<span class="mc-sh">' + esc(m.home.name) + '</span><span class="mc-sl"></span><span class="mc-sh r">' + esc(m.away.name) + '</span>', 'st head');
        d.stats.forEach(function (s) {
          var a = num(s.home), b = num(s.away), tot = a + b || 1;
          row('<span class="mc-sv">' + esc(s.home) + '</span><span class="mc-sl">' + esc(s.label) +
            '<span class="mc-bar"><i class="h" style="width:' + Math.round(a / tot * 100) + '%"></i><i class="a" style="width:' + Math.round(b / tot * 100) + '%"></i></span></span>' +
            '<span class="mc-sv r">' + esc(s.away) + '</span>', 'st' + (a > b ? ' hl-h' : b > a ? ' hl-a' : ''));
        });
      } else if (tab === 'lineups') {
        var cols = h('<div class="mc-cols"></div>');
        d.lineups.forEach(function (l) {
          var c = h('<div class="mc-col"><div class="mc-colh">' + esc(l.team) + (l.formation ? '<small>' + esc(l.formation) + '</small>' : '') + '</div></div>');
          var put = function (p) {
            var r = h('<div class="mc-row focusable pl"><span class="mc-num">' + esc(p.num) + '</span><b>' + esc(p.name) + '</b>' +
              (p.off ? '<span class="mc-subico out">' + ICON.sub + '</span>' : p.on ? '<span class="mc-subico in">' + ICON.sub + '</span>' : '') +
              '<small>' + esc(p.pos) + '</small></div>');
            c.appendChild(r);
          };
          l.starters.forEach(put);
          if (l.subs.length) { c.appendChild(h('<div class="mc-colsub">Suplentes</div>')); l.subs.forEach(put); }
          cols.appendChild(c);
        });
        body.appendChild(cols);
      } else if (tab === 'table') {
        var t = d.table;
        row('<span class="mc-rk">#</span><span class="mc-tn">' + esc(t.title) + '</span>' + t.cols.map(function (c) { return '<span class="mc-tc">' + esc(c) + '</span>'; }).join(''), 'tb head');
        t.rows.forEach(function (r) {
          row('<span class="mc-rk">' + esc(r.rank) + '</span><span class="mc-tn">' + esc(r.team) + '</span>' +
            r.vals.map(function (v) { return '<span class="mc-tc">' + esc(v) + '</span>'; }).join(''), 'tb' + (r.hl ? ' hl' : ''));
        });
        // La fila de uno de los equipos, a la vista.
        var hl = body.querySelector('.tb.hl');
        if (hl) setTimeout(function () { body.scrollTop = Math.max(0, hl.offsetTop - 160); }, 0);
      } else if (tab === 'form') {
        d.form.forEach(function (f) {
          row('<span class="mc-ft">' + esc(f.team) + '</span><span class="mc-fr">' + f.results.map(function (r) {
            return '<i class="r-' + esc(r.r) + '" title="' + esc(r.txt) + '">' + esc(r.r) + '</i>';
          }).join('') + '</span><small>' + esc(f.results.map(function (r) { return r.txt; }).filter(Boolean).slice(0, 3).join(' · ')) + '</small>', 'fm');
        });
      } else if (tab === 'leaders') {
        d.leaders.forEach(function (l) {
          row('<span class="mc-lc">' + esc(l.cat) + '</span><b>' + esc(l.name) + '</b><span class="mc-lv">' + esc(l.val) + '</span><small>' + esc(l.team) + '</small>', 'ld');
        });
      }
    }

    function load(first) {
      return Sports.summary(m).then(function (d) {
        if (!S.alive) return;
        if (!d) { S.failed = true; if (first) drawBody(); return; }
        S.data = d; S.failed = false;
        drawScore();
        var cur = Nav.current();
        drawTabs();
        // Si el cliente está leyendo la lista, no se le mueve: se redibuja al cambiar de pestaña.
        if (first || !(cur && body.contains(cur))) drawBody();
      }, function () { S.failed = true; if (first) drawBody(); });
    }

    // ---------------------------------------------------------- canales y vista previa
    function preview(ch) {
      if (!S.alive || Playback.active() || !ch || !App.shown(root)) return;
      if (S.previewId === ch.id && Player.url()) return;
      S.previewId = ch.id; S.tsTried = false;
      pv.querySelector('.mc-pv-msg').textContent = '';
      pv.querySelector('.mc-pv-badge').classList.remove('hidden');
      pv.querySelector('.mc-pv-spin').classList.remove('hidden');
      var foot = pv.querySelector('.mc-pv-foot');
      foot.innerHTML = (ch.icon ? '<span class="lg" style="background-image:url(&quot;' + esc(Api.webUrl(ch.icon)) + '&quot;)"></span>' : '') + '<b>' + esc(Titles.clean(ch.name)) + '</b>';
      foot.classList.remove('hidden');
      Player.setWindow(PV);
      Player.open(Api.streamUrl(ch, true), 0);
    }
    function stopPreview() {
      clearTimeout(S.previewTimer);
      if (!Playback.active()) Player.stop();
      Player.setWindow(null);
      S.previewId = null;
      pv.querySelector('.mc-pv-badge').classList.add('hidden');
      pv.querySelector('.mc-pv-spin').classList.add('hidden');
    }
    Player.on('playing', function () { if (S.alive && S.previewId && !Playback.active()) pv.querySelector('.mc-pv-spin').classList.add('hidden'); });
    Player.on('buffering', function (on) { if (S.alive && S.previewId && !Playback.active()) pv.querySelector('.mc-pv-spin').classList.toggle('hidden', !on); });
    Player.on('error', function () {
      if (!S.alive || Playback.active() || !S.previewId) return;
      var ch = S.shown.filter(function (c) { return c.id === S.previewId; })[0];
      if (ch && !S.tsTried) { S.tsTried = true; Player.open(Api.streamUrl(ch, false), 0); return; }
      pv.querySelector('.mc-pv-spin').classList.add('hidden');
      pv.querySelector('.mc-pv-msg').textContent = 'Este canal no emite ahora mismo';
    });

    function drawFilters() {
      filters.innerHTML = '';
      var defs = [['es', 'Español'], ['all', 'Cualquier país'], ['search', 'Buscar canales']];
      var pre = (S.data && S.data.state || m.state) === 'pre' && window.Extras && Screens.extras;
      if (pre) defs.push(['remind', Extras.hasReminder('match:' + m.id) ? '🔔 Te avisaremos' : '🔔 Avísame']);
      defs.forEach(function (f) {
        var c = h('<div class="mc-chip focusable' + (S.filter === f[0] ? ' on' : '') + (f[0] === 'remind' ? ' remind' + (Extras.hasReminder('match:' + m.id) ? ' on' : '') : '') + '">' + esc(f[1]) + '</div>');
        act(c, function () {
          if (f[0] === 'search') { App.go('search', { q: m.home.name }); return; }
          if (f[0] === 'remind') { Screens.extras.matchReminder(m); drawFilters(); Nav.focus(filters.lastChild); return; }
          S.filter = f[0]; drawFilters(); drawChannels(); Nav.focus(filters.children[f[0] === 'es' ? 0 : 1]);
        });
        filters.appendChild(c);
      });
    }

    function drawChannels() {
      var ranked = S.filter === 'es' ? S.ranked.filter(function (r) { return r.es; }) : S.ranked;
      if (S.filter === 'es' && !ranked.length) ranked = S.ranked;
      ranked = ranked.slice(0, 40);
      S.shown = ranked.map(function (r) { return r.c; });
      chhead.textContent = ranked.length ? ranked.length + (ranked.length === 1 ? ' canal' : ' canales') : '';
      list.innerHTML = '';
      list.scrollTop = 0;
      if (!ranked.length) {
        list.appendChild(h('<div class="mc-empty">No encontramos un canal de ' + esc(m.league.name) + ' en tu lista. Prueba «Buscar canales».</div>'));
        pv.querySelector('.mc-pv-msg').textContent = 'Sin canales para este partido';
        return;
      }
      ranked.forEach(function (r, i) {
        var c = r.c;
        var it = h('<div class="mc-ch focusable" data-key="mch:' + esc(c.id) + '">' +
          '<span class="lg">' + (c.icon ? '' : esc(Titles.initials(c.name))) + '</span>' +
          '<span class="tx"><b>' + esc(Titles.clean(c.name)) + '</b><small>' + esc(r.why) + '</small></span>' +
          (r.ppv ? '<span class="tag">EVENTO</span>' : '') + '</div>');
        if (c.icon) UI.lazyBg(it.querySelector('.lg'), c.icon);
        act(it, function () { stopPreview(); Playback.start(S.shown, i, true); }, function () {
          Sports.favChannel(m.league, Titles.clean(c.name));
          UI.toast('Usaremos siempre este canal para ' + m.league.name);
          S.ranked = Sports.rank(m, S.all || []);
          drawChannels();
          var f = list.querySelector('.mc-ch'); if (f) Nav.focus(f);
        });
        it.addEventListener('navfocus', function () {
          S.moved = true;
          clearTimeout(S.previewTimer);
          S.previewTimer = setTimeout(function () { preview(c); }, 600);
        });
        list.appendChild(it);
      });
      UI.loadImages(list);
    }

    Api.liveStreams(null).then(function (channels) {
      if (!S.alive) return;
      S.all = channels || [];
      S.ranked = Sports.rank(m, S.all);
      drawFilters();
      drawChannels();
      // Al entrar: el foco al primer canal (y su vista previa), si el cliente no se ha movido.
      var cur = Nav.current(), first = list.querySelector('.mc-ch');
      if (first && (!cur || !S.moved && !body.contains(cur))) Nav.focus(first);
      else if (first) S.previewTimer = setTimeout(function () { preview(S.shown[0]); }, 600);
    }, function () {
      list.innerHTML = '<div class="mc-empty">No se pudieron cargar los canales.</div>';
    });
    var tabFocus = 0;
    body.addEventListener('navfocus', function () { S.moved = true; });
    filters.addEventListener('navfocus', function () { S.moved = true; });
    tabsEl.addEventListener('navfocus', function () { if (++tabFocus > 1) S.moved = true; });

    drawScore();
    drawTabs();
    drawBody();
    load(true);
    // En vivo (o a punto de empezar): marcador y jugadas al día cada 30 s.
    var tick = setInterval(function () {
      if (!S.alive) { clearInterval(tick); return; }
      if (Playback.active() || document.hidden || !App.shown(root)) return;
      var st = (S.data && S.data.state) || m.state;
      if (st === 'in' || st === 'pre' && m.date - Date.now() < 20 * 60000) load(false);
    }, 30000);

    el._cleanup = function () {
      S.alive = false;
      clearInterval(tick);
      stopPreview();
      app.classList.remove('match-mode');
    };
    return tabsEl.firstChild;
  }

  Screens.match = screen;
})();
