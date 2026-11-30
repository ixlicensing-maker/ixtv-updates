/*
 * Reproducción a pantalla completa con el mando (mismos controles que la app de Android TV).
 *
 * Controles ocultos:
 * - Directo: ▲ ▼ o CH+/CH− cambian de canal; OK, ◀ ▶ o INFO muestran los controles.
 * - Películas y series: OK muestra los controles; ◀ ▶ ±10 s; ⏪ ⏩ ±30 s.
 * - Atrás: sale del reproductor.
 *
 * Controles a la vista: barra de tiempo (◀ ▶ avanzan o retroceden) y botones
 * Volver · ⟲10 · Pausa · ⟳10 · Intro · Audio · Subtítulos (o Volver · Canales · Audio · Subtítulos
 * en directo). Atrás los oculta. Se ocultan solos a los 5 s.
 *
 * Series: "Omitir intro / resumen" con los tiempos de TheIntroDB (o IntroDB.app) y, si no los hay,
 * con las marcas que guardes en el botón Intro; tarjeta del siguiente episodio con cuenta atrás de
 * 10 s al llegar a los créditos (o en los 2 últimos minutos).
 */
var Playback = (function () {
  'use strict';
  var HIDE_MS = 5000, NEXT_COUNTDOWN_MS = 10000, DEFAULT_CREDITS_MS = 120000;

  var queue = [], index = 0, live = false, active = false;
  var tick = null, saveTimer = null, hideTimer = null, retries = 0, hls = true;
  var appFocus = null, scoped = null, enterPending = false;
  var guide = null;                       // programa actual del canal: { start, stop }
  var marks = null;                      // marcas manuales de la serie (intro / créditos)
  var api = null, apiStatus = '';        // tiempos de TheIntroDB / IntroDB.app (tienen prioridad)
  var skippedEnds = [], skipTo = 0;
  var nextElapsed = -1, nextCancelled = false;
  var btn = {};
  var audioWarned = false;
  // Subtítulos de internet: { cues, label, offset } (offset > 0 = salen más tarde).
  var ext = null, extTimer = null, extShown = null, autoTried = '';

  var ICONS = {
    back: '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
    rew: '<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="12" y="16.2" font-size="6.5" font-weight="800" text-anchor="middle" font-family="Manrope">10</text>',
    ffwd: '<path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/><text x="12" y="16.2" font-size="6.5" font-weight="800" text-anchor="middle" font-family="Manrope">10</text>',
    play: '<path d="M8 5v14l11-7z"/>',
    pause: '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>',
    list: '<path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>',
    audio: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>',
    subs: '<path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM4 12h4v2H4v-2zm10 6H4v-2h10v2zm6 0h-4v-2h4v2zm0-4H10v-2h10v2z"/>',
    mark: '<path d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"/>',
    full: '<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>'
  };

  function $(id) { return document.getElementById(id); }
  function item() { return queue[index]; }
  function posKey(it) { return it.type + ':' + it.id; }
  function isEpisode() { var it = item(); return !!it && it.type === 'episode'; }
  function osdVisible() { return !$('osd').classList.contains('hidden'); }
  function panelOpen() { return !$('channel-panel').classList.contains('hidden'); }
  function nextVisible() { return !$('next-card').classList.contains('hidden'); }
  function skipVisible() { return !$('skip-intro').classList.contains('hidden'); }

  /** La navegación con las flechas se limita a [el] (controles o lista de canales). */
  function setScope(el) {
    if (scoped === el) return;
    if (scoped) Nav.popScope();
    scoped = el;
    if (el) Nav.pushScope(el);
  }

  // ---------------------------------------------------------------- inicio y fin

  /** Abre una película (o lo que sea) suelta. */
  function playItem(it) { start([it], 0, false); }

  function start(list, i, isLive) {
    queue = list.slice();
    index = Math.max(0, Math.min(i, queue.length - 1));
    live = !!isLive;
    active = true;
    appFocus = Nav.current();
    document.getElementById('app').classList.add('playing');
    buildButtons();
    clearInterval(tick);
    tick = setInterval(onTick, 500);
    clearInterval(saveTimer);
    saveTimer = setInterval(savePos, 10000);
    load();
  }

  function load() {
    var it = item();
    if (!it) { stop(); return; }
    retries = 0; hls = true; guide = null;
    skippedEnds = []; skipTo = 0; nextElapsed = -1; nextCancelled = false;
    api = null; apiStatus = ''; audioWarned = false;
    clearExt();
    $('next-card').classList.add('hidden');
    $('skip-intro').classList.add('hidden');
    marks = it.type === 'episode' && it.seriesId ? (Store.get('marks', {})[it.seriesId] || null) : null;
    if (live) Store.addRecent({ type: 'live', id: it.id, name: it.name, icon: it.icon });
    var startAt = live ? 0 : Store.position(posKey(it));
    var url = Api.streamUrl(it, live);
    Player.setWindow(null);
    // Si la guía ya lo estaba mostrando en pequeño, se sigue con la misma emisión (sin cortes).
    var base = function (u) { return String(u || '').replace(/\.(m3u8|ts)$/, ''); };
    if (live && Player.url() && base(Player.url()) === base(url)) hls = /\.m3u8$/.test(Player.url());
    else Player.open(url, startAt);
    if (startAt > 0) UI.toast('Continuando en ' + Titles.duration(startAt));

    $('osd-badge').classList.toggle('hidden', !live);
    $('osd-meta').textContent = live ? (it._catName || '') + (queue.length > 1 ? '  ·  ' + (index + 1) + ' de ' + queue.length : '') : '';
    $('osd-title').textContent = it.type === 'episode' ? (it.seriesName || '') : Titles.clean(it.name);
    $('osd-title').classList.remove('has-logo');
    if (!live && window.Logos) Logos.apply($('osd-title'), it, $('osd-title').textContent);
    $('osd-sub').textContent = it.type === 'episode' ? 'T' + it.season + ' · E' + it.num + ' · ' + it.name
      : live ? '' : (Titles.language(it.name) || '');
    $('osd-guide').classList.add('hidden');
    $('osd-timeline').classList.toggle('hidden', live);
    if (btn.mark) btn.mark.classList.toggle('hidden', !isEpisode());
    if (live) loadGuide(it);
    if (!Player.native) checkProviderAudio(it);
    if (it.type === 'episode') {
      apiStatus = 'Buscando tiempos en TheIntroDB…';
      Skip.lookup(it).then(function (res) {
        if (item() !== it) return;
        api = res.segments; apiStatus = res.status;
      });
    }
    showOsd(live ? btn.channels : btn.play);
    autoSubs();
  }

  function stop() {
    if (!active) return;
    savePos();
    active = false;
    clearInterval(tick); clearInterval(saveTimer); clearTimeout(hideTimer);
    clearExt();
    Player.stop();
    UI.spinner(false);
    if (UI.modalOpen()) UI.closeModal();
    ['osd', 'channel-panel', 'next-card', 'skip-intro'].forEach(function (id) { $(id).classList.add('hidden'); });
    setScope(null);
    document.getElementById('app').classList.remove('playing');
    App.afterPlayback(appFocus);
  }

  function savePos() {
    if (!active || live) return;
    var it = item(), t = Player.time(), d = Player.duration();
    if (it && t > 0) Store.savePosition(posKey(it), t, d, it);
  }

  // ---------------------------------------------------------------- botones

  function makeBtn(key, icon, label, action, big) {
    var el = UI.h('<div class="pbtn focusable' + (label ? ' with-label' : '') + (big ? ' big' : '') + '">' +
      '<svg viewBox="0 0 24 24">' + ICONS[icon] + '</svg>' + (label ? '<span>' + label + '</span>' : '') + '</div>');
    UI.act(el, action);
    btn[key] = el;
    return el;
  }

  function buildButtons() {
    var row = $('osd-buttons');
    row.innerHTML = '';
    btn = {};
    row.appendChild(makeBtn('back', 'back', 'Volver', stop));
    if (live) {
      row.appendChild(makeBtn('channels', 'list', 'Canales', openPanel));
      row.appendChild(UI.h('<div class="spacer"></div>'));
    } else {
      row.appendChild(makeBtn('rew', 'rew', '', function () { seek(-10000); }));
      row.appendChild(makeBtn('play', 'pause', '', togglePause, true));
      row.appendChild(makeBtn('ffwd', 'ffwd', '', function () { seek(10000); }));
      row.appendChild(UI.h('<div class="spacer"></div>'));
      row.appendChild(makeBtn('mark', 'mark', 'Intro', editMarks));
    }
    row.appendChild(makeBtn('audio', 'audio', 'Audio', function () { pickTrack('audio'); }));
    row.appendChild(makeBtn('subs', 'subs', 'Subtítulos', function () { pickTrack('text'); }));
    // PC: pantalla completa (también doble clic en el vídeo o la tecla F).
    if (Platform.isBrowser && window.Mouse) row.appendChild(makeBtn('full', 'full', '', Mouse.fullscreen));
    UI.act($('osd-bar'), function () { togglePause(); });
    UI.act($('skip-intro'), skipIntro);
  }

  function togglePause() { Player.toggle(); setTimeout(updatePlayIcon, 80); showOsd(); }
  function seek(ms) { Player.seekBy(ms); showOsd(); updateOsd(); }

  function updatePlayIcon() {
    if (!btn.play) return;
    btn.play.querySelector('svg').innerHTML = Player.isPlaying() ? ICONS.pause : ICONS.play;
  }

  // ---------------------------------------------------------------- controles en pantalla

  /** Muestra los controles. Con [focusEl], el foco va ahí (si no, se queda donde estaba). */
  function showOsd(focusEl) {
    var wasVisible = osdVisible();
    $('osd').classList.remove('hidden');
    if (!panelOpen()) {
      setScope($('player-ui'));
      if (focusEl) Nav.focus(focusEl);
      else if (!wasVisible) Nav.focus(live ? btn.channels : btn.play);
    }
    updateOsd();
    updatePlayIcon();
    scheduleHide();
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      // No se ocultan en pausa, con un diálogo abierto o con la lista de canales.
      if (!active || UI.modalOpen() || panelOpen()) { scheduleHide(); return; }
      if (!live && !Player.isPlaying()) { scheduleHide(); return; }
      hideOsd();
    }, HIDE_MS);
  }

  function hideOsd() {
    clearTimeout(hideTimer);
    $('osd').classList.add('hidden');
    if (!panelOpen()) setScope(null);
  }

  function updateOsd() {
    $('osd-clock').textContent = Titles.hhmm(Date.now());
    if (live) {
      if (guide && guide.stop > guide.start) {
        $('g-fill').style.width = Math.max(0, Math.min(100, (Date.now() - guide.start) / (guide.stop - guide.start) * 100)) + '%';
      }
      return;
    }
    var t = Player.time(), dur = Player.duration();
    $('osd-pos').textContent = Titles.duration(t);
    $('osd-dur').textContent = dur ? Titles.duration(dur) : '';
    var pct = dur ? Math.min(100, t / dur * 100) : 0;
    $('osd-fill').style.width = pct + '%';
    $('osd-knob').style.left = pct + '%';
  }

  function loadGuide(it) {
    Api.shortEpg(it.id).then(function (epg) {
      if (item() !== it) return;
      var now = epg[0], next = epg[1];
      if (!now) { $('osd-guide').classList.add('hidden'); return; }
      guide = now;
      $('g-now').textContent = now.title;
      $('g-start').textContent = Titles.hhmm(now.start);
      $('g-end').textContent = now.stop ? Titles.hhmm(now.stop) : '';
      $('g-next').textContent = next ? 'A continuación  ·  ' + Titles.hhmm(next.start) + '  ' + next.title : '';
      $('osd-guide').classList.remove('hidden');
      updateOsd();
    });
  }

  // ---------------------------------------------------------------- audio y subtítulos

  function pickTrack(kind) {
    var list = Player.tracks(kind), text = kind === 'text';
    if (!text) { pickAudio(list); return; }
    var online = !live && window.Subs && Subs.available();
    if (!list.length && !online) {
      UI.toast(live || !window.Subs ? 'Este contenido no trae subtítulos'
        : 'Este contenido no trae subtítulos y no hay clave de subtítulos de internet (subs.api.key)');
      return;
    }
    var anyOn = !ext && list.some(function (t) { return t.selected; });
    var opts = [];
    opts.push({ label: (!anyOn && !ext ? '✓  ' : '') + 'Desactivados', action: function () { clearExt(); Player.selectTrack('text', null); } });
    list.forEach(function (t) {
      opts.push({ label: (t.selected && !ext ? '✓  ' : '') + t.label, action: function () {
        clearExt();
        Player.selectTrack(kind, t.id);
        UI.toast('Subtítulos: ' + t.label);
      } });
    });
    if (ext) opts.push({ label: '✓  Internet · ' + ext.label, action: function () { /* ya está puesto */ } });
    if (online) opts.push({ label: 'Buscar subtítulos en internet…', action: searchSubs });
    if (ext) opts.push({ label: 'Ajustar sincronización (' + offsetText() + ')…', action: syncSubs });
    UI.choose('Subtítulos', opts, list.length ? '' : 'El proveedor no da subtítulos para este título: puedes buscarlos en internet.');
  }

  // ---------------------------------------------------------------- subtítulos de internet

  function clearExt() {
    ext = null; extShown = null;
    clearInterval(extTimer); extTimer = null;
    var el = $('subs'); if (el) { el.textContent = ''; el.classList.add('hidden'); }
  }
  function offsetText() { return !ext || !ext.offset ? 'en su sitio' : (ext.offset > 0 ? '+' : '') + (ext.offset / 1000).toFixed(1).replace('.', ',') + ' s'; }

  function applyExt(cues, label) {
    Player.selectTrack('text', null);                  // fuera los del proveedor, para no mezclarlos
    clearExt();
    ext = { cues: cues, label: label, offset: 0 };
    extTimer = setInterval(function () {
      if (!ext || !active) return;
      var cue = Subs.at(ext.cues, Player.time() - ext.offset), el = $('subs');
      if (cue === extShown) return;
      extShown = cue;
      el.textContent = cue ? cue.t : '';
      el.classList.toggle('hidden', !cue);
    }, 150);
  }

  function searchSubs() {
    var it = item();
    UI.toast('Buscando subtítulos…');
    Subs.ref(it).then(function (r) {
      if (item() !== it || !active) return null;
      if (!r) { UI.toast('No se encontró este título en TMDB: no se pueden buscar subtítulos'); return null; }
      return Subs.search(r, ['es', 'en']).then(function (list) {
        if (item() !== it || !active) return;
        if (!list.length) { UI.toast('No hay subtítulos en español ni en inglés para este título'); return; }
        UI.choose('Subtítulos de internet', list.slice(0, 40).map(function (x) {
          return { label: Subs.label(x), action: function () { loadSub(x, false); } };
        }));
      });
    }).catch(function (e) { UI.toast(subsError(e)); });
  }

  function subsError(e) {
    var st = e && e.status;
    return st === 401 || st === 403 ? 'La clave de subtítulos no es válida (subs.api.key)'
      : st === 429 ? 'Se ha llegado al límite diario de subtítulos de internet: prueba mañana'
      : st ? 'El servicio de subtítulos ha respondido con un error (' + st + ')'
      : 'No se pudo conectar con el servicio de subtítulos';
  }

  function loadSub(x, quiet) {
    var it = item();
    if (!quiet) UI.toast('Cargando subtítulos…');
    Subs.download(x).then(function (cues) {
      if (item() !== it || !active) return;
      if (!cues.length) { if (!quiet) UI.toast('No se pudieron cargar esos subtítulos: prueba con otros'); return; }
      applyExt(cues, Subs.langName(x.lang));
      UI.toast('Subtítulos en ' + Subs.langName(x.lang).toLowerCase() + ' (internet). Si no van a tiempo: Subtítulos → Ajustar sincronización');
    }, function (e) { if (!quiet) UI.toast(e && e.status ? subsError(e) : 'No se pudieron cargar esos subtítulos: prueba con otros'); });
  }

  function syncSubs() {
    if (!ext) return;
    var change = function (d) {
      return function () {
        if (!ext) return;
        ext.offset = d === 0 ? 0 : ext.offset + d; extShown = undefined;
        UI.toast('Subtítulos: ' + offsetText());
        if (d !== 0) setTimeout(syncSubs, 50);          // otra vez, para pulsar varias veces seguidas
      };
    };
    UI.choose('Sincronización: ' + offsetText(), [
      { label: 'Retrasar 0,5 s (salen antes de que hablen)', action: change(500) },
      { label: 'Adelantar 0,5 s (salen tarde)', action: change(-500) },
      { label: 'Volver a su sitio', action: change(0) }
    ]);
  }

  /** Ajuste "Subtítulos de internet automáticos": si el título no trae, se pone el más descargado. */
  function autoSubs() {
    var it = item(), lang = Store.get('subsAuto', 'off');
    if (live || !it || lang === 'off' || ext || !window.Subs || !Subs.available()) return;
    var k = it.type + ':' + it.id;
    if (autoTried === k) return;
    autoTried = k;
    setTimeout(function () {                           // tras cargar las pistas del proveedor
      if (item() !== it || !active || ext || Player.tracks('text').length) return;
      Subs.ref(it).then(function (r) {
        return r ? Subs.search(r, [lang]) : [];
      }).then(function (list) {
        var best = (list || []).filter(function (x) { return x.lang === lang; })[0];
        if (best && item() === it && active && !ext) loadSub(best, true);
      }, function () { /* sin red: nada */ });
    }, 4000);
  }

  /** Menú Audio: las pistas y, debajo, qué formato trae y si este aparato lo está descodificando. */
  function pickAudio(list) {
    var it = item();
    var need = it && it.type === 'movie' && it.audioCodec === undefined;
    var p = need ? Api.vodInfo(it.id).then(function (i) { it.audioCodec = i.audioCodec || ''; }, function () { it.audioCodec = ''; }) : Promise.resolve();
    p.then(function () {
      if (item() !== it || !active) return;
      var info = [];
      var codec = it && it.audioCodec ? Player.codecName(it.audioCodec) : '';
      if (codec) {
        var ok = Player.codecOk(it.audioCodec);
        info.push('Formato del audio principal: ' + codec + (ok === false ? ' (este aparato no lo reproduce)' : ok ? ' (compatible)' : ''));
      } else if (!live) info.push('El proveedor no indica el formato del audio');
      var d = Player.audioState();
      if (it && dropped(it)) info.push('El aparato ha descartado el audio de este archivo: no lo puede reproducir');
      info.push('Pistas de audio: ' + d.tracks + (d.decoding === true ? ' · se está oyendo audio' : d.decoding === false ? ' · NO llega audio descodificado' : ''));
      if (d.muted) info.push('El vídeo está silenciado');
      var opts = list.map(function (t) {
        return { label: (t.selected ? '✓  ' : '') + t.label + (t.unsupported ? '  (sin sonido en esta tele)' : ''), action: function () {
          Player.selectTrack('audio', t.id);
          UI.toast('Audio: ' + t.label);
        } };
      });
      UI.choose('Audio', opts, info.join('\n'));
    });
  }

  // ---------------------------------------------------------------- lista de canales (directo)

  function openPanel() {
    var listEl = $('cp-list');
    listEl.innerHTML = '';
    var cur = null;
    queue.forEach(function (ch, i) {
      var row = UI.h('<div class="cp-item focusable"><div class="cp-num">' + (i + 1) + '</div><div class="cp-logo"></div>' +
        '<div class="cp-name">' + Titles.esc(Titles.clean(ch.name)) + '</div></div>');
      if (ch.icon) {
        var img = new Image();
        img.onload = function () { row.querySelector('.cp-logo').style.backgroundImage = 'url("' + ch.icon + '")'; };
        img.src = ch.icon;
      }
      if (i === index) { row.classList.add('playing'); cur = row; }
      UI.act(row, function () { closePanel(); if (i !== index) { index = i; load(); } else showOsd(btn.channels); });
      listEl.appendChild(row);
    });
    hideOsd();
    $('channel-panel').classList.remove('hidden');
    setScope($('channel-panel'));
    Nav.focus(cur || Nav.first(listEl));
  }

  function closePanel() {
    $('channel-panel').classList.add('hidden');
    setScope(null);
  }

  // ---------------------------------------------------------------- intro y siguiente episodio

  function saveMarks(m) {
    var it = item(), all = Store.get('marks', {});
    if (m) all[it.seriesId] = m; else delete all[it.seriesId];
    Store.set('marks', all);
    marks = m;
  }

  /** Marcar la intro y los créditos de esta serie (se recuerdan para todos sus episodios). */
  function editMarks() {
    if (!isEpisode()) return;
    if (!item().seriesId) { UI.toast('Abre la serie desde su ficha para poder guardar marcas'); return; }
    var pos = Player.time(), dur = Player.duration(), now = Titles.duration(pos);
    var m = marks || {};
    var summary = [];
    if (m.introEnd != null) summary.push('intro ' + Titles.duration(m.introStart || 0) + '–' + Titles.duration(m.introEnd));
    if (m.creditsFromEnd != null) summary.push('créditos: últimos ' + Titles.duration(m.creditsFromEnd));
    UI.choose('Marcas de la serie · ' + (summary.length ? summary.join(' · ') : 'sin marcas todavía'), [
      { label: 'La intro empieza aquí (' + now + ')', action: function () { m.introStart = pos; saveMarks(m); UI.toast('Inicio de la intro guardado'); } },
      { label: 'La intro termina aquí (' + now + ')', action: function () { m.introEnd = pos; skippedEnds.push(pos); saveMarks(m); UI.toast('Fin de la intro guardado: en los demás episodios podrás saltarla'); } },
      { label: 'Los créditos empiezan aquí (' + now + ')', action: function () { if (dur > pos) { m.creditsFromEnd = dur - pos; saveMarks(m); UI.toast('Inicio de los créditos guardado'); } } },
      { label: 'Borrar las marcas de esta serie', action: function () { saveMarks(null); UI.toast('Marcas borradas'); } }
    ], apiStatus + (discardedApi() ? '\n(Algunos tiempos no cuadran con la duración de tu archivo y se ignoran)' : ''));
  }

  /** Un tramo de la base de datos vale si cabe en la duración de este archivo (puede ser otra versión). */
  function fits(sg, dur) { return !!sg && (!dur || (sg.start < dur && (sg.end || 0) <= dur)); }
  function discardedApi() {
    var dur = Player.duration();
    if (!api || !dur) return false;
    return [api.intro, api.recap, api.credits].some(function (sg) { return sg && !fits(sg, dur); });
  }

  function tickMarkers() {
    if (live || !isEpisode()) return;
    var t = Player.time(), dur = Player.duration(), m = marks;
    var apiIntro = api && api.intro && api.intro.end != null && fits(api.intro, dur) ? api.intro : null;
    var apiRecap = api && api.recap && api.recap.end != null && fits(api.recap, dur) ? api.recap : null;
    var apiCredits = api && api.credits && fits(api.credits, dur) && (!dur || api.credits.start > dur / 2) ? api.credits : null;

    // Omitir resumen / intro (de la base de datos o, si no hay, de tus marcas).
    var windows = [];
    if (apiRecap) windows.push({ start: apiRecap.start, end: apiRecap.end, label: 'Omitir resumen' });
    if (apiIntro) windows.push({ start: apiIntro.start, end: apiIntro.end, label: 'Omitir intro' });
    else if (m && m.introEnd != null) windows.push({ start: m.introStart || 0, end: m.introEnd, label: 'Omitir intro' });
    var w = null;
    windows.forEach(function (x) {
      if (!w && x.end > x.start && t >= x.start - 1000 && t < x.end - 1500 && skippedEnds.indexOf(x.end) < 0) w = x;
    });
    if (w && !nextVisible()) {
      skipTo = w.end;
      $('skip-label').textContent = w.label;
      if (!skipVisible()) {
        $('skip-intro').classList.remove('hidden');
        // Con los controles a la vista, el foco salta al botón (como en Android).
        if (osdVisible() && !UI.modalOpen()) Nav.focus($('skip-intro'));
      }
    } else {
      $('skip-intro').classList.add('hidden');
    }

    // Siguiente episodio: en los créditos o, si no se saben, en los últimos 2 minutos.
    if (index >= queue.length - 1 || !dur || dur < 5 * 60000 || nextCancelled) { if (nextVisible()) hideNext(); return; }
    var trigger = apiCredits ? apiCredits.start : dur - ((m && m.creditsFromEnd) || DEFAULT_CREDITS_MS);
    if (t < trigger) { if (nextVisible()) hideNext(); return; }
    if (!nextVisible()) { showNext(); $('skip-intro').classList.add('hidden'); }
    if (Player.isPlaying()) nextElapsed += 500;
    var left = Math.ceil(Math.max(0, NEXT_COUNTDOWN_MS - nextElapsed) / 1000);
    $('nc-count').textContent = 'Empieza en ' + left + ' s  ·  OK para verlo ya  ·  Atrás para seguir aquí';
    $('nc-fill').style.width = Math.min(100, nextElapsed / NEXT_COUNTDOWN_MS * 100) + '%';
    if (nextElapsed >= NEXT_COUNTDOWN_MS) playNext();
  }

  function showNext() {
    var next = queue[index + 1];
    $('nc-title').textContent = 'Episodio ' + (next.num || index + 2) + ' · ' + next.name;
    $('nc-img').style.backgroundImage = next.icon ? 'url("' + next.icon + '")' : '';
    nextElapsed = 0;
    $('next-card').classList.remove('hidden');
  }

  function hideNext() { nextElapsed = -1; $('next-card').classList.add('hidden'); }

  function playNext() {
    hideNext();
    savePos();
    if (index < queue.length - 1) { index++; load(); }
  }

  function skipIntro() {
    if (!skipTo) return;
    skippedEnds.push(skipTo);
    var wasFocused = Nav.current() === $('skip-intro');
    $('skip-intro').classList.add('hidden');
    Player.seekTo(skipTo);
    if (wasFocused && osdVisible()) Nav.focus(btn.play);
  }

  function onTick() {
    if (!active) return;
    if (osdVisible()) updateOsd();
    tickMarkers();
  }

  // ---------------------------------------------------------------- eventos del reproductor

  // Audio que este aparato no puede reproducir (la imagen sí se ve).
  Player.on('audio', function (a) {
    if (!active) return;
    var what = live ? 'canal' : 'vídeo';
    if (a.switched) {
      UI.toast('El audio' + (a.from ? ' ' + a.from : '') + ' no se puede reproducir en esta tele: cambiado a ' + a.to, 6000);
      return;
    }
    if (audioWarned) return;
    audioWarned = true;
    var codec = a.codec || Player.codecName(item() && item().audioCodec);
    UI.toast('Este aparato no puede reproducir el audio de este ' + what + (codec ? ' (' + codec + ')' : '') +
      '. Prueba otra versión o idioma si la hay.', 7000);
  });

  /** Películas y episodios: el proveedor dice el códec de la pista principal; si no suena aquí, se avisa ya. */
  function checkProviderAudio(it) {
    if (live) return;
    var p = it.type === 'movie' && !it.audioCodec ? Api.vodInfo(it.id).then(function (i) { it.audioCodec = i.audioCodec; }) : Promise.resolve();
    p.then(function () {
      if (item() !== it || !it.audioCodec) return;
      if (Player.codecOk(it.audioCodec) !== false) { setTimeout(function () { checkDropped(it); }, 5000); return; }
      // Si el archivo trae otra pista que sí suena, la tele la elegirá o se puede cambiar en Audio.
      setTimeout(function () {
        if (item() !== it || audioWarned) return;
        audioWarned = true;
        var others = Player.tracks('audio').length;
        if (others > 1) UI.toast('El audio principal es ' + Player.codecName(it.audioCodec) + ', que esta tele no reproduce. Elige otra pista en Audio.', 7000);
        else UI.toast('Este vídeo tiene el audio en ' + Player.codecName(it.audioCodec) + ', que esta tele no puede reproducir. Prueba otra versión o idioma si la hay.', 7000);
      }, 2500);
    }, function () { /* sin información */ });
  }

  /**
   * El archivo trae audio (lo dice el proveedor) pero el sistema no ve ninguna pista: lo ha
   * descartado al abrirlo (pasa en Safari con algunos Dolby Digital Plus / Atmos).
   */
  function dropped(it) {
    var d = Player.audioState();
    return !Player.native && !!it.audioCodec && d.trackApi && d.tracks === 0 && Player.time() > 2000;
  }
  function checkDropped(it) {
    if (!active || item() !== it || audioWarned || !dropped(it)) return;
    audioWarned = true;
    UI.toast('Este aparato no puede reproducir el audio ' + Player.codecName(it.audioCodec) +
      ' de este vídeo. Prueba otra versión o idioma si la hay.', 7000);
  }

  Player.on('buffering', function (on) { UI.spinner(on && active); });
  Player.on('playing', function () { retries = 0; UI.spinner(false); updatePlayIcon(); });
  Player.on('ended', function () {
    if (!active) return;
    if (live) { reconnect('La emisión se ha cortado. Reconectando…'); return; }
    Store.savePosition(posKey(item()), 1, 1, item()); // terminada: fuera de "Continuar viendo"
    if (index < queue.length - 1) { index++; UI.toast('Siguiente episodio'); load(); }
    else stop();
  });
  Player.on('error', function (msg) {
    if (!active) return;
    if (live) {
      // Primero HLS (.m3u8); si falla, el flujo .ts directo.
      if (hls && retries === 0) { hls = false; retries++; Player.open(Api.streamUrl(item(), false), 0); return; }
      reconnect('No se pudo reproducir el canal (' + msg + ')');
      return;
    }
    UI.spinner(false);
    UI.toast(msg + '. Prueba otra versión o idioma si la hay.', 5000);
    setTimeout(stop, 2500);
  });

  function reconnect(msg) {
    retries++;
    if (retries > 4) { UI.toast('El canal ha dejado de emitir. Prueba con otro canal.', 5000); UI.spinner(false); return; }
    UI.toast(msg);
    setTimeout(function () { if (active) { hls = true; Player.open(Api.streamUrl(item(), true), 0); } }, 1000 * retries);
  }

  function zap(delta) {
    if (!live || queue.length < 2) { showOsd(); return; }
    index = (index + delta + queue.length) % queue.length;
    load();
  }

  // ---------------------------------------------------------------- teclas

  function media(k) {
    var P = Platform;
    if (P.is(k, 'PLAYPAUSE')) { togglePause(); return true; }
    if (P.is(k, 'PLAY')) { Player.play(); showOsd(); setTimeout(updatePlayIcon, 80); return true; }
    if (P.is(k, 'PAUSE')) { Player.pause(); showOsd(); setTimeout(updatePlayIcon, 80); return true; }
    if (P.is(k, 'STOP')) { stop(); return true; }
    if (live && P.is(k, 'CHUP')) { zap(-1); return true; }
    if (live && P.is(k, 'CHDOWN')) { zap(1); return true; }
    if (!live && P.is(k, 'RW')) { seek(-30000); return true; }
    if (!live && P.is(k, 'FF')) { seek(30000); return true; }
    return false;
  }

  function arrows(k) {
    var P = Platform;
    if (P.is(k, 'LEFT')) return Nav.move('left');
    if (P.is(k, 'RIGHT')) return Nav.move('right');
    if (P.is(k, 'UP')) return Nav.move('up');
    if (P.is(k, 'DOWN')) return Nav.move('down');
    return false;
  }

  function key(e) {
    if (!active) return false;
    var k = e.keyCode, P = Platform;
    if (P.is(k, 'ENTER')) { enterPending = true; return true; } // se actúa al soltar (keyUp)
    // En el navegador, la barra espaciadora es Play/Pausa (y Retroceso, Atrás).
    if (media(k)) return true;

    // Lista de canales abierta
    if (panelOpen()) {
      if (P.is(k, 'BACK') || P.is(k, 'LEFT')) { closePanel(); showOsd(btn.channels); return true; }
      arrows(k);
      return true;
    }

    // Controles a la vista
    if (osdVisible()) {
      scheduleHide();
      if (P.is(k, 'BACK')) { hideOsd(); return true; }
      var cur = Nav.current();
      if (cur === $('osd-bar') && (P.is(k, 'LEFT') || P.is(k, 'RIGHT'))) { seek(P.is(k, 'LEFT') ? -10000 : 10000); return true; }
      if (!arrows(k) && live && (P.is(k, 'UP') || P.is(k, 'DOWN'))) zap(P.is(k, 'UP') ? -1 : 1);
      return true;
    }

    // Controles ocultos
    if (P.is(k, 'BACK')) {
      if (nextVisible()) { nextCancelled = true; hideNext(); return true; }
      stop(); return true;
    }
    if (live) {
      if (P.is(k, 'UP')) { zap(-1); return true; }
      if (P.is(k, 'DOWN')) { zap(1); return true; }
      showOsd();
      return true;
    }
    if (P.is(k, 'LEFT')) { Player.seekBy(-10000); showOsd($('osd-bar')); return true; }
    if (P.is(k, 'RIGHT')) { Player.seekBy(10000); showOsd($('osd-bar')); return true; }
    showOsd();
    return true;
  }

  function keyUp(e) {
    if (!active || !Platform.is(e.keyCode, 'ENTER') || !enterPending) return;
    enterPending = false;
    if (panelOpen()) { var c = Nav.current(); if (c && c._action) c._action(); return; }
    if (osdVisible()) {
      scheduleHide();
      var cur = Nav.current();
      if (cur && cur._action) cur._action();
      return;
    }
    if (nextVisible()) { playNext(); return; }
    if (skipVisible()) { skipIntro(); return; }
    showOsd();
  }

  // ---------------------------------------------------------------- ratón (PC)

  /** El ratón se ha movido: se enseñan los controles. */
  function pointerMove() { if (active && !panelOpen()) showOsd(); else if (active) scheduleHide(); }
  /** Clic en el vídeo (fuera de los botones). */
  function pointerClick() {
    if (!active) return;
    if (panelOpen()) { closePanel(); showOsd(btn.channels); return; }
    if (nextVisible()) { playNext(); return; }
    if (live) { if (osdVisible()) hideOsd(); else showOsd(); return; }
    togglePause();
  }
  /** Clic en la barra de tiempo: salta a esa posición (0–1). */
  function seekAt(frac) {
    if (!active || live) return;
    var d = Player.duration();
    if (!d) return;
    Player.seekTo(Math.max(0, Math.min(1, frac)) * d);
    showOsd($('osd-bar'));
    setTimeout(updateOsd, 120);
  }
  /** Tras pulsar un botón con el ratón: los controles siguen a la vista otros 5 s. */
  function poke() { if (active && osdVisible()) scheduleHide(); }
  function wheel(dir) { if (active && live && !panelOpen()) zap(dir); }

  return { start: start, playItem: playItem, stop: stop, key: key, keyUp: keyUp, active: function () { return active; },
    pointerMove: pointerMove, pointerClick: pointerClick, seekAt: seekAt, poke: poke, wheel: wheel, isLive: function () { return live; } };
})();
