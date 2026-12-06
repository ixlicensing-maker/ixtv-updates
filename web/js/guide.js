/*
 * Guía de programación (pestaña "Guía"):
 *
 *   ┌ ficha del programa elegido ───────────────┐ ┌ vista previa ┐
 *   │ canal · título · hora · progreso · sinopsis│ │  (en directo) │
 *   └────────────────────────────────────────────┘ └──────────────┘
 *   [Favoritos] [Todos] [categoría] [categoría] …
 *   ┌ nº logo canal ┬ 23:00 ── 23:30 ── 00:00 ── 00:30 ┐
 *   │ 001 ▣ La 1    │ programa │ programa  │ programa  │
 *   │ …             │                  ┃ (ahora)       │
 *
 * Mando: ▲ ▼ canal, ◀ ▶ programa (la rejilla avanza en el tiempo), OK ver el canal a pantalla
 * completa, mantener OK = favoritos. Al pararse en un canal se ve en pequeño arriba a la derecha.
 *
 * La vista previa se hace con el mismo reproductor (AVPlay en Samsung, <video> en LG): la pantalla
 * deja un "hueco" transparente donde se pinta el vídeo, que está por debajo de la interfaz.
 */
var Guide = (function () {
  'use strict';
  var ROWS = 5, ROW_H = 94, CH_W = 400, GRID_W = 1760;
  var TL_W = GRID_W - CH_W;                 // ancho de la línea de tiempo
  var SPAN = 120 * 60000;                   // 2 horas a la vista
  var STEP = 30 * 60000;
  var PX = TL_W / SPAN;                     // píxeles por milisegundo
  var PREVIEW = { x: 1264, y: 128, w: 576, h: 324 }; // en el lienzo 1920×1080 (pantalla empieza en y=120)
  var EPG_TTL = 30 * 60000;

  var epgCache = {};                        // id → { list, at, loading }
  var DAYS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
  var MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

  function h(html) { return UI.h(html); }
  function esc(s) { return Titles.esc(s); }
  function floor30(t) { return Math.floor(t / STEP) * STEP; }
  function pad3(n) { n = String(n); while (n.length < 3) n = '0' + n; return n; }

  /** Calidad que indica el nombre del canal ("FHD", "4K"…). */
  function quality(name) {
    var m = /\b(UHD|4K|FHD|HD|SD|HEVC|H265)\b/i.exec(name || '');
    return m ? m[1].toUpperCase().replace('H265', 'HEVC') : '';
  }

  // Iconos de las categorías (trazos SVG, 24×24) según el nombre.
  var ICONS = [
    [/vistos/i, 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'],
    [/favorit/i, 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
    [/^todos$/i, 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
    [/evento|ppv/i, 'M3 9V6h18v3a3 3 0 0 0 0 6v3H3v-3a3 3 0 0 0 0-6zM10 6v12'],
    [/deport|f[uú]tbol|sport/i, 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7l4 3-1.5 5h-5L8 10zM12 3v4M21 10l-5 0M3 10h5M9.5 15L7 19M14.5 15l2.5 4'],
    [/notic|news/i, 'M9 3h6v10a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3'],
    [/infantil|kids|niñ/i, 'M12 21s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z'],
    [/cine|serie|24\/7|pel[ií]cul/i, 'M4 5h16v14H4zM4 9h16M8 5l2 4M14 5l2 4'],
    [/docu/i, 'M3 7h18v12H3zM8 3l4 4 4-4'],
    [/m[uú]sica|radio/i, 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
    [/religi/i, 'M12 3v18M6 9h12'],
    [/canales de|espa|m[eé]xic|argent|colomb|latino/i, 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18']
  ];
  function iconFor(name) {
    for (var i = 0; i < ICONS.length; i++) if (ICONS[i][0].test(name)) return ICONS[i][1];
    return 'M4 7h16v11H4zM8 3l4 4 4-4';
  }
  // Color del resplandor de la cabecera: uno fijo por canal (no cambia entre aperturas).
  var GLOWS = ['31,111,178', '178,58,43', '44,154,122', '201,138,28', '106,76,147', '194,71,122', '31,127,168', '58,110,143'];
  function glowFor(name) {
    var n = 0, s2 = String(name || '');
    for (var i = 0; i < s2.length; i++) n = (n * 31 + s2.charCodeAt(i)) % 9973;
    return GLOWS[n % GLOWS.length];
  }


  // ---------------------------------------------------------------- programación

  function epgOf(ch, cb) {
    var c = epgCache[ch.id];
    if (c && c.list && Date.now() - c.at < EPG_TTL) return c.list;
    if (c && c.loading) return c.list || null;
    epgCache[ch.id] = { list: c ? c.list : null, at: 0, loading: true };
    Api.epg(ch.id).then(function (list) {
      epgCache[ch.id] = { list: list, at: Date.now(), loading: false };
      if (cb) cb();
    });
    return c ? c.list : null;
  }

  function programAt(list, t) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (list[i].start <= t && t < list[i].stop) return list[i];
    return null;
  }

  // ---------------------------------------------------------------- pantalla

  function screen(el) {
    Screens.setBackdrop(null);
    document.getElementById('app').classList.add('guide-mode');

    var root = h('<div class="guide">' +
      '<div class="g-hole"></div>' +
      '<div class="g-glow"></div>' +
      '<div class="g-head">' +
        '<div class="g-kicker">GUÍA DE PROGRAMACIÓN</div>' +
        '<div class="g-info">' +
          '<div class="g-chan"><div class="g-chan-logo"></div><span class="g-chan-name"></span></div>' +
          '<div class="g-title">Elige un canal</div>' +
          '<div class="g-when-row"><span class="g-live hidden"><i></i>EN VIVO</span><span class="g-when"></span></div>' +
          '<div class="g-progress hidden"><div></div></div>' +
          '<div class="g-desc"></div>' +
          '<div class="g-after"></div>' +
        '</div>' +
      '</div>' +
      '<div class="g-preview"><div class="g-pv-msg">La vista previa aparece al elegir un canal</div>' +
        '<div class="g-pv-badge hidden"><span class="dot"></span> EN DIRECTO</div><div class="g-pv-spin hidden"></div>' +
        '<div class="g-pv-foot hidden"><div class="g-pv-logo"></div><div class="g-pv-txt"><div class="g-pv-title"></div><div class="g-pv-bar"><div></div></div></div></div></div>' +
      '<div class="chips g-chips hscroll nav-block"></div>' +
      '<div class="g-grid focusable">' +
        '<div class="g-ruler"><div class="g-guide-label">CANALES</div><div class="g-times"></div></div>' +
        '<div class="g-rows"></div>' +
        '<div class="gd-now hidden"></div><div class="gd-now-label hidden"></div>' +
        '<div class="g-empty hidden"></div>' +
      '</div>' +
      '<div class="g-jump hidden"><small>IR AL CANAL</small><b></b><span></span></div>' +
    '</div>');
    el.appendChild(root);

    var chipsEl = root.querySelector('.g-chips'), grid = root.querySelector('.g-grid');
    var rowsEl = root.querySelector('.g-rows'), timesEl = root.querySelector('.g-times');
    var nowEl = root.querySelector('.gd-now'), emptyEl = root.querySelector('.g-empty');
    var nowLabel = root.querySelector('.gd-now-label'), glowEl = root.querySelector('.g-glow');
    var pv = root.querySelector('.g-preview');
    // Pantallas más altas que la tele (iPad): más canales a la vista en lugar de un hueco vacío abajo.
    var extraRows = Math.max(0, Math.floor(((window.ixtvH || 1080) - 1080 - 20) / ROW_H));
    ROWS = 5 + extraRows;
    if (extraRows) {
      grid.style.height = (520 + extraRows * ROW_H) + 'px';
      rowsEl.style.height = (470 + extraRows * ROW_H) + 'px';
    }

    var S = { cat: null, channels: [], row: 0, top: 0, t0: floor30(Date.now()) - STEP, focusT: Date.now(), col: 'prog',
      previewId: null, previewTimer: null, tsTried: false, alive: true };

    // ---------------------------------------------------------- reloj
    function tickClock() {
      drawNow();
    }
    tickClock();
    var clock = setInterval(tickClock, 30000);

    // ---------------------------------------------------------- categorías
    function chip(label, id, load) {
      var c = h('<div class="chip focusable g-chip" data-key="gcat:' + esc(id) + '"><svg viewBox="0 0 24 24"><path d="' + iconFor(label.replace(/^★\s*/, 'Favoritos ')) + '"/></svg>' +
        '<span>' + esc(label.replace(/^★\s*/, '')) + '</span><small></small></div>');
      c._cat = { id: id, name: label, load: load };
      var t = null;
      // Al pasar por una categoría se carga (con una pequeña espera, para poder pasar rápido).
      c.addEventListener('navfocus', function () { clearTimeout(t); t = setTimeout(function () { if (Nav.current() === c) selectCat(c); }, 450); });
      UI.act(c, function () { selectCat(c); Nav.focus(grid); });
      chipsEl.appendChild(c);
      return c;
    }

    function selectCat(c) {
      if (S.cat && S.cat.id === c._cat.id) return;
      S.cat = c._cat;
      Store.set('guideCat', c._cat.id);
      Array.prototype.forEach.call(chipsEl.children, function (x) { x.classList.toggle('active', x === c); });
      S.channels = []; S.row = 0; S.top = 0; S.col = 'prog';
      showMessage('Cargando canales…');
      var catName = c._cat.name;
      c._cat.load().then(function (list) {
        if (!S.alive || S.cat !== c._cat) return;
        S.channels = (list || []).map(function (ch) { ch._catName = catName; return ch; });
        c.querySelector('small').textContent = S.channels.length || '';
        if (!S.channels.length) { showMessage('No hay canales en esta categoría'); return; }
        emptyEl.classList.add('hidden');
        // Se vuelve al último canal visto (si está en esta categoría).
        var last = Store.get('guideCh', null);
        for (var i = 0; i < S.channels.length; i++) if (String(S.channels[i].id) === String(last)) { S.row = i; break; }
        S.top = Math.max(0, Math.min(S.row - 1, S.channels.length - ROWS));
        // La vista previa arranca sola con el canal elegido.
        onFocusChannel();
      }, function () { showMessage('No se pudieron cargar los canales'); });
    }

    function showMessage(msg) {
      rowsEl.innerHTML = '';
      emptyEl.textContent = msg;
      emptyEl.classList.remove('hidden');
      nowEl.classList.add('hidden');
    }

    var favs = Store.favorites('live');
    var saved = Store.get('guideCat', '');
    var initial = null;
    if (favs.length) {
      var f = chip('★ Favoritos', 'fav', function () { return Promise.resolve(Store.favorites('live')); });
      if (saved === 'fav') initial = f;
    }
    if (Store.recent().length) {
      var rc = chip('Vistos hace poco', 'recent', function () { return Promise.resolve(Store.recent()); });
      if (saved === 'recent') initial = rc;
    }
    var all = chip('Todos', 'all', function () { return Api.liveStreams(null); });
    if (saved === 'all') initial = all;
    Api.categories('live').then(function (cats) {
      if (!S.alive) return;
      cats.forEach(function (cat) {
        var c = chip(cat.name, cat.id, function () { return Api.liveStreams(cat.id); });
        if (saved === cat.id) initial = c;
      });
      if (!initial) initial = chipsEl.children[Array.prototype.indexOf.call(chipsEl.children, all) + 1] || all;
      selectCat(initial);
      // Número de canales de cada categoría, poco a poco y por detrás.
      var chipsList = Array.prototype.slice.call(chipsEl.children), ci = 0;
      (function countNext() {
        if (!S.alive || ci >= chipsList.length) return;
        var cc = chipsList[ci++];
        cc._cat.load().then(function (l) { cc.querySelector('small').textContent = (l && l.length) || ''; setTimeout(countNext, 60); },
          function () { setTimeout(countNext, 60); });
      })();
      // La categoría elegida, a la vista.
      chipsEl.scrollLeft = Math.max(0, initial.offsetLeft - 80);
    }, function () { selectCat(initial || all); });

    // ---------------------------------------------------------- dibujo

    function drawRuler() {
      var html = '', nowX = (Date.now() - S.t0) * PX;
      for (var t = S.t0; t <= S.t0 + SPAN; t += STEP) {
        var x = (t - S.t0) * PX, d = new Date(t);
        var hour = d.getMinutes() === 0;
        // La hora de la marca se esconde si choca con la etiqueta de "ahora".
        var clash = x - nowX > -115 && x - nowX < 35;
        html += '<div class="g-tick' + (hour ? ' hour' : '') + (clash ? ' clash' : '') + '" data-style="left:' + x + 'px"><span>' + Titles.hhmm(t) + '</span></div>';
      }
      timesEl.innerHTML = html;
    }

    function drawNow() {
      var x = (Date.now() - S.t0) * PX;
      if (x < 0 || x > TL_W || !S.channels.length) { nowEl.classList.add('hidden'); nowLabel.classList.add('hidden'); return; }
      nowEl.style.left = (CH_W + x) + 'px';
      nowEl.classList.remove('hidden');
      // La hora exacta arriba de la línea.
      nowLabel.textContent = Titles.hhmm(Date.now());
      nowLabel.style.left = (CH_W + x) + 'px';
      nowLabel.classList.remove('hidden');
    }

    function focusedProgram() {
      var ch = S.channels[S.row];
      return ch ? programAt(epgOf(ch, draw), S.focusT) : null;
    }

    function draw() {
      if (!S.alive) return;
      drawRuler();
      var html = '', now = Date.now(), end = S.t0 + SPAN, gridFocused = grid.classList.contains('focused');
      var fp = null;
      for (var r = S.top; r < Math.min(S.channels.length, S.top + ROWS); r++) {
        var ch = S.channels[r], name = Titles.clean(ch.name), q = quality(ch.name);
        var list = epgOf(ch, draw);
        var isRow = r === S.row;
        var playing = S.previewId != null && String(S.previewId) === String(ch.id);
        html += '<div class="g-row' + (isRow && gridFocused ? ' current' : '') + (playing ? ' playing' : '') + '" data-r="' + r + '" data-style="top:' + ((r - S.top) * ROW_H) + 'px">';
        html += '<div class="g-ch' + (isRow && gridFocused && S.col === 'chan' ? ' sel' : '') + '">' +
          (playing ? '<div class="g-eq"><i></i><i></i><i></i></div>' : '<div class="g-num">' + pad3(ch.num || r + 1) + '</div>') +
          '<div class="g-logo">' + (ch.icon ? '<img src="' + esc((window.Api && Api.webUrl ? Api.webUrl(ch.icon) : ch.icon)) + '" data-hide-err="1">' : '<span>' + esc(Titles.initials(name)) + '</span>') + '</div>' +
          '<div class="g-name"><div>' + esc(name) + (Store.isFav('live', ch.id) ? ' <b class="g-star">★</b>' : '') + '</div>' +
          (q ? '<span class="g-q">' + q + '</span>' : '') + '</div></div>';
        html += '<div class="gd-line">';
        if (list === null) {
          html += '<div class="g-p loading" data-style="left:0;width:' + TL_W + 'px"><div class="pt">Cargando programación…</div></div>';
        } else if (!list.length) {
          var selEmpty = isRow && gridFocused && S.col === 'prog';
          html += '<div class="g-p none' + (selEmpty ? ' sel' : '') + '" data-style="left:0;width:' + TL_W + 'px"><div class="pt">' + esc(name) + '</div><div class="pm">Sin información de programación</div></div>';
        } else {
          list.forEach(function (p) {
            if (p.stop <= S.t0 || p.start >= end) return;
            var x0 = Math.max(0, (p.start - S.t0) * PX), x1 = Math.min(TL_W, (p.stop - S.t0) * PX);
            var w = x1 - x0;
            if (w < 2) return;
            var live = p.start <= now && now < p.stop, past = p.stop <= now;
            var sel = isRow && gridFocused && S.col === 'prog' && p.start <= S.focusT && S.focusT < p.stop;
            if (sel) fp = p;
            // En emisión: relleno con lo que lleva y punto rojo.
            var fill = live ? '<div class="pf" data-style="width:' + Math.round((now - Math.max(p.start, S.t0)) * PX) + 'px"></div>' : '';
            html += '<div data-s="' + p.start + '" class="g-p' + (live ? ' live' : '') + (past ? ' past' : '') + (sel ? ' sel' : '') + (w < 120 ? ' narrow' : '') +
              (w < 46 ? ' tiny' : '') + '" data-style="left:' + x0 + 'px;width:' + (w - 6) + 'px">' + fill +
              '<div class="pt">' + (live ? '<i class="ld"></i>' : '') + esc(p.title) + '</div><div class="pm">' + Titles.hhmm(p.start) + ' – ' + Titles.hhmm(p.stop) + '</div></div>';
          });
        }
        html += '</div></div>';
      }
      rowsEl.innerHTML = html;
      drawNow();
      if (!gridFocused) {
        var cr = S.channels[S.row];
        fp = cr ? programAt(epgCache[cr.id] && epgCache[cr.id].list, Date.now()) : null;
      }
      drawInfo(fp);
      // Se piden por adelantado las filas de alrededor.
      for (var k = Math.max(0, S.top - 2); k < Math.min(S.channels.length, S.top + ROWS + 3); k++) epgOf(S.channels[k], draw);
    }

    function drawInfo(p) {
      var ch = S.channels[S.row];
      if (!ch) return;
      var info = root.querySelector('.g-info');
      glowEl.style.background = 'radial-gradient(ellipse 760px 360px at 40% 28%, rgba(' + glowFor(ch.name) + ',.42), rgba(14,20,32,0))';
      info.querySelector('.g-chan-name').textContent = pad3(ch.num || S.row + 1) + '  ·  ' + Titles.clean(ch.name);
      var logo = info.querySelector('.g-chan-logo');
      logo.style.backgroundImage = ch.icon ? 'url("' + ch.icon + '")' : '';
      logo.style.display = ch.icon ? '' : 'none';
      var now = Date.now(), list = epgCache[ch.id] && epgCache[ch.id].list;
      if (S.col === 'chan' || !p) p = S.col === 'chan' ? programAt(list, now) : null;
      var bar = info.querySelector('.g-progress');
      if (!p) {
        info.querySelector('.g-title').textContent = Titles.clean(ch.name);
        info.querySelector('.g-when').textContent = list === null || list === undefined ? 'Cargando programación…' : 'Sin información de programación';
        info.querySelector('.g-desc').textContent = 'Pulsa OK para verlo.';
        info.querySelector('.g-after').textContent = '';
        info.querySelector('.g-live').classList.add('hidden');
        bar.classList.add('hidden');
        return;
      }
      var live = p.start <= now && now < p.stop;
      var mins = Math.round((p.stop - p.start) / 60000);
      var when = (live ? '' : p.stop <= now ? 'YA EMITIDO  ·  ' : sameDay(p.start, now) ? 'HOY  ·  ' : dayName(p.start) + '  ·  ') +
        Titles.hhmm(p.start) + ' – ' + Titles.hhmm(p.stop) + '  ·  ' + mins + ' min';
      if (live) when += '  ·  quedan ' + Math.max(1, Math.round((p.stop - now) / 60000)) + ' min';
      info.querySelector('.g-title').textContent = p.title || Titles.clean(ch.name);
      info.querySelector('.g-when').textContent = when;
      info.querySelector('.g-when').classList.toggle('live', live);
      info.querySelector('.g-live').classList.toggle('hidden', !live);
      info.querySelector('.g-desc').textContent = p.desc || '';
      // "Después": el programa que sigue en ese canal.
      var next = null;
      if (list) for (var i = 0; i < list.length; i++) if (list[i].start >= p.stop) { next = list[i]; break; }
      var after = info.querySelector('.g-after');
      after.innerHTML = next ? 'Después  <b>·  ' + Titles.hhmm(next.start) + '  ' + esc(next.title) + '</b>' : '';
      bar.classList.toggle('hidden', !live);
      if (live) bar.firstChild.style.width = Math.min(100, (now - p.start) / (p.stop - p.start) * 100) + '%';
    }
    function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }
    function dayName(t) { var d = new Date(t); return DAYS[d.getDay()] + ' ' + d.getDate(); }

    // ---------------------------------------------------------- vista previa

    function onFocusChannel() {
      draw();
      clearTimeout(S.previewTimer);
      var ch = S.channels[S.row];
      if (!ch || Playback.active() || S.paused) return;
      Store.set('guideCh', ch.id);
      S.previewTimer = setTimeout(function () { preview(ch); }, 700);
    }

    function preview(ch) {
      if (!S.alive || S.paused || Playback.active() || !ch) return;
      if (S.previewId === ch.id && Player.url()) return;
      S.previewId = ch.id; S.tsTried = false;
      pv.querySelector('.g-pv-msg').textContent = '';
      pv.querySelector('.g-pv-badge').classList.remove('hidden');
      pv.querySelector('.g-pv-spin').classList.remove('hidden');
      Player.setWindow(PREVIEW);
      Player.open(Api.streamUrl(ch, true), 0);
      previewFoot(ch);
      draw();
    }

    // Abajo en la vista previa: logo, programa y progreso.
    function previewFoot(ch) {
      var foot = pv.querySelector('.g-pv-foot');
      if (!ch) { foot.classList.add('hidden'); return; }
      var p = programAt(epgCache[ch.id] && epgCache[ch.id].list, Date.now());
      var logo = foot.querySelector('.g-pv-logo');
      logo.style.backgroundImage = ch.icon ? 'url("' + ch.icon + '")' : '';
      logo.style.display = ch.icon ? '' : 'none';
      foot.querySelector('.g-pv-title').textContent = p ? p.title : Titles.clean(ch.name);
      var b = foot.querySelector('.g-pv-bar');
      b.style.display = p ? '' : 'none';
      if (p) b.firstChild.style.width = Math.min(100, (Date.now() - p.start) / (p.stop - p.start) * 100) + '%';
      foot.classList.remove('hidden');
    }

    function stopPreview() {
      clearTimeout(S.previewTimer);
      if (!Playback.active()) Player.stop();
      Player.setWindow(null);
      S.previewId = null;
      pv.querySelector('.g-pv-foot').classList.add('hidden');
      pv.querySelector('.g-pv-badge').classList.add('hidden');
      pv.querySelector('.g-pv-spin').classList.add('hidden');
    }

    Player.on('playing', function () { if (S.alive && !Playback.active()) pv.querySelector('.g-pv-spin').classList.add('hidden'); });
    Player.on('buffering', function (on) { if (S.alive && !Playback.active() && S.previewId) pv.querySelector('.g-pv-spin').classList.toggle('hidden', !on); });
    Player.on('error', function () {
      if (!S.alive || Playback.active() || !S.previewId) return;
      var ch = S.channels.filter(function (c) { return c.id === S.previewId; })[0];
      if (ch && !S.tsTried) { S.tsTried = true; Player.open(Api.streamUrl(ch, false), 0); return; }
      pv.querySelector('.g-pv-spin').classList.add('hidden');
      pv.querySelector('.g-pv-msg').textContent = 'Este canal no emite ahora mismo';
    });

    // ---------------------------------------------------------- mando

    function keepRowVisible() {
      if (S.row < S.top) S.top = S.row;
      if (S.row >= S.top + ROWS) S.top = S.row - ROWS + 1;
    }

    /** Ajusta la ventana de tiempo para que se vea el programa [p]. */
    function showTime(p) {
      var minT0 = floor30(Date.now()) - 6 * 3600000, maxT0 = floor30(Date.now()) + 24 * 3600000;
      while (p.start >= S.t0 + SPAN - 20 * 60000 && p.start > S.t0 && S.t0 < maxT0) S.t0 += STEP;
      while (p.stop <= S.t0 + 15 * 60000 && S.t0 > minT0) S.t0 -= STEP;
      if (p.start < S.t0 && p.stop > S.t0 + SPAN) S.t0 = floor30(p.start);
    }

    /** Lleva el foco a la fila [to] (con límites). */
    function goRow(to) {
      to = Math.max(0, Math.min(S.channels.length - 1, to));
      if (to === S.row) return;
      S.row = to;
      // Si se estaba mirando el pasado y ya no existe, al presente.
      if (S.focusT < S.t0) S.focusT = Math.max(S.t0, Date.now());
      keepRowVisible();
      onFocusChannel();
    }

    // Mantener la flecha pulsada acelera: de uno en uno, luego de 3, de 8 y de 20.
    var hold = 0, lastArrow = 0;
    function arrowStep(e) {
      var now = Date.now();
      hold = (e.repeat || now - lastArrow < 230) ? hold + 1 : 0;
      lastArrow = now;
      return hold < 6 ? 1 : hold < 16 ? 3 : hold < 30 ? 8 : 20;
    }

    function move(dir) {
      var ch = S.channels[S.row];
      if (!ch) return false;
      var list = epgCache[ch.id] && epgCache[ch.id].list || [];
      var cur = programAt(list, S.focusT), i;
      if (dir === 'up' || dir === 'down') {
        var to = S.row + (dir === 'up' ? -1 : 1);
        if (to < 0) return false;                       // sube a las categorías
        if (to >= S.channels.length) return true;
        goRow(to);
        return true;
      }
      if (dir === 'right') {
        if (S.col === 'chan') { S.col = 'prog'; S.focusT = Math.max(Date.now(), S.t0); draw(); return true; }
        var next = null;
        for (i = 0; i < list.length; i++) if (list[i].start >= (cur ? cur.stop : S.focusT)) { next = list[i]; break; }
        if (!next) {
          // Sin más programas: se avanza la rejilla igualmente (hasta 24 h).
          if (S.t0 < floor30(Date.now()) + 24 * 3600000) { S.t0 += STEP; S.focusT = Math.max(S.focusT, S.t0); draw(); }
          return true;
        }
        S.focusT = next.start;
        showTime(next);
        draw();
        return true;
      }
      if (dir === 'left') {
        if (S.col === 'chan') return true;
        var prev = null;
        for (i = list.length - 1; i >= 0; i--) if (list[i].stop <= (cur ? cur.start : S.focusT)) { prev = list[i]; break; }
        var minT0 = floor30(Date.now()) - 6 * 3600000;
        // Sin programa anterior (o demasiado antiguo): a la columna del canal.
        if (!prev || prev.stop <= minT0) { S.col = 'chan'; draw(); return true; }
        S.focusT = prev.start;
        showTime(prev);
        draw();
        return true;
      }
      return false;
    }

    grid._onKey = function (e) {
      var P = Platform, k = e.keyCode;
      if (!S.channels.length) return false;
      if (P.is(k, 'UP') || P.is(k, 'DOWN')) {
        var step = arrowStep(e), up = P.is(k, 'UP');
        // Arriba en el primer canal = a las categorías (solo con una pulsación, no manteniendo).
        if (up && S.row === 0) return hold > 0;
        goRow(S.row + (up ? -step : step));
        return true;
      }
      if (P.is(k, 'LEFT')) return move('left');
      if (P.is(k, 'RIGHT')) return move('right');
      // CH+/CH− (y Re Pág/Av Pág): de página en página.
      if (P.is(k, 'CHUP')) { goRow(S.row - ROWS); return true; }
      if (P.is(k, 'CHDOWN')) { goRow(S.row + ROWS); return true; }
      if (k === 36) { goRow(0); return true; }                       // Inicio
      if (k === 35) { goRow(S.channels.length - 1); return true; }   // Fin
      // Atrás = a la barra de categorías (otra vez Atrás sale de la guía).
      if (P.is(k, 'BACK')) {
        var act = chipsEl.querySelector('.g-chip.active') || chipsEl.firstChild;
        if (act) { Nav.focus(act); return true; }
      }
      return false;
    };

    // ---------------------------------------------------------- número de canal
    // Teclear el número con el mando (p. ej. 1292) lleva a ese canal; salta al dejar de teclear.
    var jumpEl = root.querySelector('.g-jump'), digits = '', jumpTimer = null;
    function numOf(ch, i) { return Number(ch.num) || i + 1; }
    function jumpTo(n) {
      for (var i = 0; i < S.channels.length; i++) {
        if (numOf(S.channels[i], i) === n) { S.col = 'prog'; goRow(i); Nav.focus(grid); return; }
      }
      // No está en esta categoría: se busca en todos los canales.
      Api.liveStreams(null).then(function (list) {
        if (!S.alive) return;
        var found = null;
        (list || []).forEach(function (c) { if (!found && Number(c.num) === n) found = c; });
        if (!found) { UI.toast('No hay ningún canal con el número ' + n); return; }
        Store.set('guideCh', found.id);
        S.cat = null;               // fuerza la recarga aunque ya estuviera en "Todos"
        selectCat(all);
        Nav.focus(grid);
      });
    }
    function digitKey(e) {
      var k = e.keyCode, d = k >= 48 && k <= 57 ? k - 48 : k >= 96 && k <= 105 ? k - 96 : -1;
      if (d < 0 || !root.parentNode || Playback.active() || UI.modalOpen()) return;
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      e.preventDefault(); e.stopPropagation();
      if (digits.length >= 5) digits = '';
      digits += d;
      jumpEl.querySelector('b').textContent = digits;
      var n = Number(digits), name = '';
      for (var i = 0; i < S.channels.length; i++) if (numOf(S.channels[i], i) === n) { name = Titles.clean(S.channels[i].name); break; }
      jumpEl.querySelector('span').textContent = name;
      jumpEl.classList.remove('hidden');
      clearTimeout(jumpTimer);
      jumpTimer = setTimeout(function () {
        jumpEl.classList.add('hidden');
        var v = Number(digits); digits = '';
        if (v) jumpTo(v);
      }, 1300);
    }
    document.addEventListener('keydown', digitKey, true);

    // Ratón (PC): clic = elegir canal/programa; clic en lo ya elegido o doble clic = verlo;
    // botón derecho = opciones; rueda = canales arriba/abajo.
    grid._onPointer = function (e, kind) {
      if (!S.channels.length) return;
      if (kind === 'wheel') { move(e.deltaY > 0 ? 'down' : 'up'); return; }
      var rowEl = e.target.closest ? e.target.closest('.g-row') : null;
      if (!rowEl) return;
      var r = Number(rowEl.getAttribute('data-r')), pEl = e.target.closest('.g-p'), onChan = !!e.target.closest('.g-ch');
      var col = onChan ? 'chan' : 'prog';
      var t = pEl && pEl.getAttribute('data-s') ? Number(pEl.getAttribute('data-s')) : null;
      var ch = S.channels[r];
      var list = ch && epgCache[ch.id] && epgCache[ch.id].list || [];
      var p = t != null ? list.filter(function (x) { return x.start === t; })[0] : null;
      var same = grid.classList.contains('focused') && r === S.row && col === S.col &&
        (col === 'chan' || !p || (p.start <= S.focusT && S.focusT < p.stop));
      if (kind === 'context') { if (ch) options(ch); return; }
      var changed = r !== S.row;
      S.row = r; S.col = col;
      if (p) S.focusT = p.start <= Date.now() && Date.now() < p.stop ? Date.now() : p.start;
      if (Nav.current() !== grid) Nav.focus(grid);
      if (kind === 'dblclick' || (kind === 'click' && same)) { grid._action(); return; }
      if (changed) onFocusChannel(); else draw();
    };

    UI.act(grid, function () {
      var ch = S.channels[S.row];
      if (!ch) return;
      var p = S.col === 'prog' ? focusedProgram() : null, now = Date.now();
      if (p && p.start > now) { UI.toast(p.title + ' empieza a las ' + Titles.hhmm(p.start) + '. Te ponemos el canal.', 3500); }
      clearTimeout(S.previewTimer);
      Playback.start(S.channels, S.row, true);
    }, function () {
      var ch = S.channels[S.row];
      if (ch) options(ch);
    });

    /** Mantener OK: favoritos y otras versiones del mismo canal (calidad, idioma, país). */
    function baseName(name) {
      return Titles.clean(name).toLowerCase()
        .replace(/\b(uhd|4k|fhd|hd|sd|hevc|h265|1080p?|720p?|50fps|60fps|backup|alt|\+1)\b/g, '')
        .replace(/[^a-z0-9áéíóúñü]/g, '');
    }
    function options(ch) {
      var fav = Store.isFav('live', ch.id);
      var opts = [{ label: fav ? 'Quitar de favoritos' : 'Añadir a favoritos', action: function () {
        var on = Store.toggleFav('live', { type: 'live', id: ch.id, name: ch.name, icon: ch.icon, cat: ch.cat, num: ch.num, url: ch.url });
        UI.toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
        draw();
      } }];
      // Programa que aún no ha empezado: «Avísame cuando empiece».
      var pr = S.col === 'prog' ? focusedProgram() : null;
      if (pr && pr.start > Date.now() && window.Extras) {
        var rid = 'tv:' + ch.id + ':' + pr.start, has = Extras.hasReminder(rid);
        opts.unshift({ label: (has ? 'Quitar el aviso de «' : 'Avísame cuando empiece «') + pr.title + '»', action: function () {
          var on = Extras.toggleReminder({ id: rid, kind: 'tv', title: pr.title + ' · ' + Titles.clean(ch.name), at: pr.start,
            data: { type: 'live', id: ch.id, name: ch.name, icon: ch.icon, cat: ch.cat, num: ch.num, url: ch.url } });
          UI.toast(on ? 'Te avisaremos 5 minutos antes (' + Titles.hhmm(pr.start) + ')' : 'Aviso quitado');
        } });
      }
      Api.liveStreams(null).then(function (all) {
        var key = baseName(ch.name);
        var versions = key ? all.filter(function (c) { return baseName(c.name) === key; }) : [];
        if (versions.length > 1) {
          versions.forEach(function (v) {
            var q = quality(v.name);
            opts.push({ label: '▶  ' + Titles.clean(v.name) + (q && Titles.clean(v.name).toUpperCase().indexOf(q) < 0 ? '  ·  ' + q : '') + (v.id === ch.id ? '  (este)' : ''),
              action: function () { Playback.start([v], 0, true); } });
          });
        }
        UI.choose(Titles.clean(ch.name), opts, versions.length > 1 ? 'Versiones de este canal: elige una para verla.' : null);
      }, function () { UI.choose(Titles.clean(ch.name), opts); });
    }

    grid.addEventListener('navfocus', function () {
      // Al entrar en la rejilla, el foco en el programa de ahora.
      if (S.focusT < S.t0 || S.focusT > S.t0 + SPAN) S.focusT = Math.max(Date.now(), S.t0);
      onFocusChannel();
    });
    // Al salir de la rejilla se quita el resaltado.
    grid.addEventListener('navblur', function () { setTimeout(draw, 0); });

    // Apartada al cambiar de sección: se para la vista previa y las teclas; al volver, sigue igual.
    el._pause = function () {
      S.paused = true;
      stopPreview();
      document.removeEventListener('keydown', digitKey, true);
    };
    el._resume = function () {
      S.paused = false;
      Screens.setBackdrop(null);
      document.addEventListener('keydown', digitKey, true);
      tickClock();
      var ch = S.channels[S.row];
      if (ch) { clearTimeout(S.previewTimer); S.previewTimer = setTimeout(function () { preview(ch); }, 500); }
    };
    el._cleanup = function () {
      S.alive = false;
      clearInterval(clock);
      clearTimeout(jumpTimer);
      document.removeEventListener('keydown', digitKey, true);
      stopPreview();
      document.getElementById('app').classList.remove('guide-mode');
    };
    return null; // el foco se queda en la pestaña
  }

  return { screen: screen };
})();

Screens.guide = Guide.screen;
