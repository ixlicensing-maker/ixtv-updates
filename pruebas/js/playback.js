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
  var appFocus = null, scoped = null, enterPending = false, enterAt = 0, longDone = false;
  var guide = null;                       // programa actual del canal: { start, stop }
  var marks = null;                      // marcas manuales de la serie (intro / créditos)
  var api = null, apiStatus = '';        // tiempos de TheIntroDB / IntroDB.app (tienen prioridad)
  var skippedEnds = [], skipTo = 0;
  var nextElapsed = -1, nextCancelled = false;
  var btn = {};
  var audioWarned = false;
  // Subtítulos de internet: { cues, label, offset } (offset > 0 = salen más tarde).
  var ext = null, extTimer = null, extShown = null, autoTried = '';
  var startOverride = null;              // "Ver en otro idioma": seguir en el mismo minuto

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
    full: '<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>',
    pip: '<path d="M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z"/>',
    up: '<path d="M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z"/>',
    down: '<path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/>',
    guide: '<path d="M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM8 19H4v-4h4v4zm0-6H4V9h4v4zm0-6H4V5h4v2zm12 12H10v-4h10v4zm0-6H10V9h10v4zm0-6H10V5h10v2z"/>',
    history: '<path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/>',
    star: '<path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z"/>',
    starOn: '<path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/>',
    format: '<path d="M19 12h-2v3h-3v2h5v-5zM7 9h3V7H5v5h2V9zm14-6H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16.01H3V4.99h18v14.02z"/>',
    versions: '<path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z"/>'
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

  function load(zapped) {
    var it = item();
    if (!it) { stop(); return; }
    if (window.Dolby) Dolby.stop();
    dolbyOk = false;
    retries = 0; hls = true; guide = null;
    skippedEnds = []; skipTo = 0; nextElapsed = -1; nextCancelled = false;
    api = null; apiStatus = ''; audioWarned = false;
    clearExt();
    $('next-card').classList.add('hidden');
    $('skip-intro').classList.add('hidden');
    marks = it.type === 'episode' && it.seriesId ? (Store.get('marks', {})[it.seriesId] || null) : null;
    if (live) Store.addRecent({ type: 'live', id: it.id, name: it.name, icon: it.icon, url: it.url });
    var startAt = live ? 0 : startOverride != null ? startOverride : Store.position(posKey(it));
    startOverride = null;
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
    $('osd').classList.toggle('live', live);
    if (live) lvChannel(it);
    if (btn.mark) btn.mark.classList.toggle('hidden', !isEpisode());
    if (!Player.native) checkProviderAudio(it);
    if (it.type === 'episode') {
      apiStatus = 'Buscando tiempos en TheIntroDB…';
      Skip.lookup(it).then(function (res) {
        if (item() !== it) return;
        api = res.segments; apiStatus = res.status;
      });
    }
    // Al cambiar de canal con los controles ocultos: solo el cartel del canal.
    if (live && zapped) { if (osdVisible()) showOsd(); else showBanner(); } else showOsd(live ? btn.channels : btn.play);
    autoSubs();
  }

  function stop() {
    if (!active) return;
    savePos();
    exitPip();
    active = false;
    clearInterval(tick); clearInterval(saveTimer); clearTimeout(hideTimer);
    clearExt();
    if (window.Dolby) Dolby.stop();
    awake(false);
    Player.stop();
    UI.spinner(false);
    if (UI.modalOpen()) UI.closeModal();
    ['osd', 'channel-panel', 'next-card', 'skip-intro'].forEach(function (id) { $(id).classList.add('hidden'); });
    lvHideAll();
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
    var el = UI.h('<div class="pbtn focusable' + (label ? ' with-label' : '') + (big ? ' big' : '') + '" data-k="' + key + '">' +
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
      row.appendChild(UI.h('<div class="pb-sep"></div>'));
      row.appendChild(makeBtn('chup', 'up', '', function () { zap(-1); }));
      row.appendChild(makeBtn('chdown', 'down', '', function () { zap(1); }));
      row.appendChild(makeBtn('channels', 'list', 'Canales', openPanel));
      row.appendChild(makeBtn('guide', 'guide', 'Guía', openMini));
      row.appendChild(makeBtn('last', 'history', '', goLast));
      row.appendChild(makeBtn('fav', 'star', '', toggleFav));
      row.appendChild(UI.h('<div class="spacer"></div>'));
      row.appendChild(makeBtn('audio', 'audio', 'Audio', function () { pickTrack('audio'); }));
      row.appendChild(makeBtn('format', 'format', '', function () { UI.toast('Imagen: ' + Player.nextFormat()); }));
      row.appendChild(makeBtn('versions', 'versions', '', pickVersion));
      btn.versions.appendChild(UI.h('<span class="pb-badge hidden"></span>'));
      if (pipAvailable()) row.appendChild(makeBtn('pip', 'pip', '', togglePip));
      if (Platform.isBrowser && window.Mouse) row.appendChild(makeBtn('full', 'full', '', Mouse.fullscreen));
      UI.act($('osd-bar'), function () { togglePause(); });
      UI.act($('skip-intro'), skipIntro);
      return;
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
    if (pipAvailable()) row.appendChild(makeBtn('pip', 'pip', '', togglePip));
    if (Platform.isBrowser && window.Mouse) row.appendChild(makeBtn('full', 'full', '', Mouse.fullscreen));
    UI.act($('osd-bar'), function () { togglePause(); });
    UI.act($('skip-intro'), skipIntro);
  }

  /** Ventana flotante (navegador y ordenador): el vídeo sigue encima de otras ventanas. */
  function pipVideo() { var v = document.querySelectorAll('video'); for (var i = 0; i < v.length; i++) if (v[i].readyState > 0 && v[i].offsetWidth) return v[i]; return v[0] || null; }
  function pipAvailable() {
    if (!Platform.isBrowser) return false;
    var v = document.createElement('video');
    return !!(document.pictureInPictureEnabled || (v.webkitSupportsPresentationMode && typeof v.webkitSetPresentationMode === 'function'));
  }
  function togglePip() {
    var v = pipVideo();
    if (!v) return;
    try {
      if (document.pictureInPictureElement) { document.exitPictureInPicture(); return; }
      if (v.requestPictureInPicture) { v.requestPictureInPicture().then(null, function () { UI.toast('La ventana flotante no está disponible con este vídeo'); }); return; }
      if (v.webkitSetPresentationMode) v.webkitSetPresentationMode(v.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
    } catch (e) { UI.toast('La ventana flotante no está disponible con este vídeo'); }
  }
  function exitPip() { try { if (document.pictureInPictureElement) document.exitPictureInPicture(); } catch (e) { /* nada */ } }

  function togglePause() { Player.toggle(); setTimeout(updatePlayIcon, 80); showOsd(); }
  function seek(ms) { Player.seekBy(ms); showOsd(); updateOsd(); }

  function updatePlayIcon() {
    if (!btn.play) return;
    btn.play.querySelector('svg').innerHTML = Player.isPlaying() ? ICONS.pause : ICONS.play;
  }

  // ---------------------------------------------------------------- controles en pantalla

  /** Muestra los controles. Con [focusEl], el foco va ahí (si no, se queda donde estaba). */
  function showOsd(focusEl) {
    if (miniOpen()) return;
    hideBanner();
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
    if (live) { lvUpdate(); return; }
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
        UI.choose('Subtítulos de internet', list.map(function (x) {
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
    // Otras versiones de idioma del proveedor (como mucho 4 s de espera para no bloquear el menú).
    var versions = [];
    var vp = live || !window.Versions ? Promise.resolve() : Promise.race([
      Versions.find(it).then(function (v) { versions = v; }),
      new Promise(function (r) { setTimeout(r, 4000); })
    ]);
    if (!live && window.Versions) UI.toast('Buscando pistas e idiomas…');
    Promise.all([p, vp]).then(function () {
      if (item() !== it || !active) return;
      var info = [];
      var lost = !!(it && dropped(it)) && !(Player.converting && Player.converting());
      var conv = !!(Player.converting && Player.converting());
      var bad = !conv && it && it.audioCodec && Player.codecOk(it.audioCodec) === false;
      var d = Player.audioState();
      // Para el cliente solo importa si se oye o no, y qué hacer (los detalles van al informe de errores).
      if (lost || bad) info.push(noSoundText());
      if (d.muted) info.push('El vídeo está silenciado.');
      var opts = list.map(function (t) {
        return { label: (t.selected ? '✓  ' : '') + t.label + (t.unsupported ? '  (no se oye en este aparato)' : ''), action: function () {
          if (t.unsupported) { UI.toast('Este aparato no puede reproducir ' + t.label + ': elige otra pista'); return; }
          Player.selectTrack('audio', t.id);
          UI.toast('Audio: ' + t.label);
        } };
      });
      // Navegador sin sonido Dolby: activarlo con el descodificador de la app (en pruebas).
      if (lost && dolbyOk && Platform.isBrowser && !window.IxDesktop && /^(eac3|ac3|e-ac-3|ac-3|ec-3)$/i.test(String(it.audioCodec || ''))) {
        loadDolby();
        var on = window.Dolby && Dolby.active();
        opts.unshift(on ? { label: 'Desactivar el sonido de la app', action: function () { Dolby.stop(); } }
          : { label: 'Activar el sonido', action: function () { startDolby(it); } });
      }
      // "Ver en Latino", "Ver en Castellano"…: la misma película/episodio de otra lista del proveedor.
      versions.forEach(function (v) {
        opts.push({ label: 'Ver en ' + v.lang + '  (otra versión del proveedor)', action: function () { switchVersion(v); } });
      });
      if (versions.length && (lost || bad)) info.push('O prueba otro idioma: sigue en el mismo minuto.');
      UI.choose('Audio', opts, info.join('\n'));
    });
  }

  /** Pasa a otra versión de idioma, en el mismo minuto (si dura parecido). */
  function switchVersion(v) {
    if (!active) return;
    var pos = Player.time();
    savePos();
    queue = v.list.slice();
    index = v.index;
    startOverride = pos > 5000 ? pos : 0;
    UI.toast('Cambiando a ' + v.lang + '…');
    load();
  }

  // ---------------------------------------------------------------- directo: datos comunes

  var EPG = {}, EPG_TTL = 10 * 60000;
  /** Programación del canal (se guarda 10 min). Devuelve lo que haya ya y llama a [cb] al llegar. */
  function epgFor(ch, cb) {
    if (!ch || ch.id == null) return null;
    var c = EPG[ch.id];
    if (c && c.list && Date.now() - c.at < EPG_TTL) return c.list;
    if (c && c.loading) return c.list || null;
    EPG[ch.id] = { list: c ? c.list : null, at: 0, loading: true };
    Api.epg(ch.id).then(function (list) {
      EPG[ch.id] = { list: list || [], at: Date.now(), loading: false };
      if (cb) cb();
    });
    return c ? c.list : null;
  }
  function progAt(list, t) {
    if (!list) return null;
    for (var i = 0; i < list.length; i++) if (list[i].start <= t && t < list[i].stop) return list[i];
    return null;
  }
  function progAfter(list, p) {
    if (!list || !p) return null;
    for (var i = 0; i < list.length; i++) if (list[i].start >= p.stop) return list[i];
    return null;
  }
  function chNum(ch, i) { return Number(ch && ch.num) || i + 1; }
  function quality(name) {
    var m = /(^|[^a-z0-9])(uhd|4k|fhd|hd|sd)([^a-z0-9]|$)/i.exec(name || '');
    return m ? m[2].toUpperCase() : '';
  }
  function pct(p) { return p ? Math.max(0, Math.min(100, (Date.now() - p.start) / (p.stop - p.start) * 100)) : 0; }
  function setLogo(el, ch) {
    el.style.backgroundImage = '';
    el.textContent = Titles.clean(ch.name).replace(/[^A-Za-z0-9ÁÉÍÓÚÑ]/g, '').substring(0, 3).toUpperCase();
    if (!ch.icon) return;
    var img = new Image();
    img.onload = function () { el.textContent = ''; el.style.backgroundImage = 'url("' + (window.Api && Api.webUrl ? Api.webUrl(ch.icon) : ch.icon) + '")'; };
    img.src = (window.Api && Api.webUrl ? Api.webUrl(ch.icon) : ch.icon);
  }

  // ---------------------------------------------------------------- directo: controles

  var lv = null, cutsAt = [];
  function lvBuild() {
    if (lv) return lv;
    var osd = $('osd'), bottom = osd.querySelector('.osd-bottom');
    var head = UI.h('<div class="lv-head"><div class="lv-logo"></div><div class="lv-chan"><div class="lv-l1"><span class="lv-num"></span>' +
      '<span class="lv-name"></span><span class="lv-q hidden"></span></div><div class="lv-cat"></div></div>' +
      '<div class="lv-right"><span class="lv-signal"><i></i><span></span></span><span class="lv-clock"></span></div></div>');
    var prog = UI.h('<div class="lv-prog"><div class="lv-main"><div class="lv-when"><span class="lv-live hidden"><i></i>EN VIVO</span><span class="lv-time"></span></div>' +
      '<div class="lv-title"></div><div class="lv-line hidden"><span class="lv-s"></span><div class="lv-bar"><div class="lv-fill"></div><div class="lv-knob"></div></div><span class="lv-e"></span></div></div>' +
      '<div class="lv-next hidden"><small></small><b></b><span></span></div></div>');
    var help = UI.h('<div class="lv-help"><span><b>▲ ▼</b>Cambiar canal</span><span><b>0–9</b>Ir al número</span>' +
      '<span><b>OK</b>Elegir</span><span><b>◀</b>Último canal (sin controles)</span><span><b>Atrás</b>Ocultar</span></div>');
    osd.appendChild(head);
    bottom.insertBefore(prog, $('osd-buttons'));
    bottom.appendChild(help);
    var ui = $('player-ui');
    var banner = UI.h('<div id="lv-banner" class="hidden"><div class="bn-num"><svg viewBox="0 0 24 24">' + ICONS.up + '</svg><b></b><svg viewBox="0 0 24 24">' + ICONS.down + '</svg></div>' +
      '<div class="bn-logo"></div><div class="bn-info"><div class="bn-l1"><span class="bn-name"></span><span class="lv-q hidden"></span><span class="bn-cat"></span></div>' +
      '<div class="bn-l2"><span class="lv-live hidden"><i></i>EN VIVO</span><span class="bn-title"></span></div>' +
      '<div class="lv-line hidden"><span class="lv-s"></span><div class="lv-bar"><div class="lv-fill"></div></div><span class="lv-e"></span></div></div>' +
      '<div class="bn-next hidden"><small></small><b></b></div></div>');
    var num = UI.h('<div id="lv-num" class="hidden"><small>IR AL CANAL</small><div class="nb-digits"><b></b><i></i></div><div class="nb-list"></div>' +
      '<span class="nb-hint">Salta solo al dejar de teclear · OK para ir ya</span></div>');
    var lastTip = UI.h('<div id="lv-last" class="hidden"></div>');
    ui.appendChild(banner); ui.appendChild(num); ui.appendChild(lastTip);
    lv = { head: head, prog: prog, banner: banner, num: num, lastTip: lastTip };
    return lv;
  }
  function q(el, sel) { return el.querySelector(sel); }

  /** Datos del canal que suena (cabecera de los controles). */
  function lvChannel(it) {
    lvBuild();
    var h = lv.head;
    setLogo(q(h, '.lv-logo'), it);
    q(h, '.lv-num').textContent = chNum(it, index);
    q(h, '.lv-name').textContent = Titles.clean(it.name);
    var ql = quality(it.name), qe = q(h, '.lv-q');
    qe.textContent = ql; qe.classList.toggle('hidden', !ql);
    q(h, '.lv-cat').textContent = [it._catName || '', queue.length > 1 ? (index + 1) + ' de ' + queue.length + ' canales' : ''].filter(Boolean).join('  ·  ');
    cutsAt = [];
    favIcon();
    versionsOf(it).then(function (v) {
      if (item() !== it || !btn.versions) return;
      var b = btn.versions.querySelector('.pb-badge');
      b.textContent = v.length; b.classList.toggle('hidden', v.length < 2);
      btn.versions.classList.toggle('hidden', v.length < 2);
    });
    btn.last && btn.last.classList.toggle('dim', !lastCh);
    epgFor(it, function () { if (item() === it) { lvUpdate(); bannerFill(); } });
    lvUpdate();
  }

  /** Programa en emisión, barra y "después" (cada medio segundo con los controles a la vista). */
  function lvUpdate() {
    if (!lv || !live) return;
    var it = item(), list = epgFor(it), now = Date.now(), p = progAt(list, now), n = progAfter(list, p);
    q(lv.head, '.lv-clock').textContent = Titles.hhmm(now);
    cutsAt = cutsAt.filter(function (t) { return now - t < 60000; });
    var sig = q(lv.head, '.lv-signal');
    sig.classList.toggle('bad', cutsAt.length >= 2);
    q(sig, 'span').textContent = cutsAt.length >= 2 ? 'Señal inestable' : 'Señal estable';
    var P = lv.prog;
    q(P, '.lv-live').classList.toggle('hidden', !p);
    q(P, '.lv-time').textContent = p ? Titles.hhmm(p.start) + ' – ' + Titles.hhmm(p.stop) + '  ·  quedan ' + Math.max(1, Math.round((p.stop - now) / 60000)) + ' min'
      : (list ? 'Sin información de programación' : 'Cargando programación…');
    q(P, '.lv-title').textContent = p ? p.title : Titles.clean(it.name);
    q(P, '.lv-line').classList.toggle('hidden', !p);
    if (p) {
      q(P, '.lv-s').textContent = Titles.hhmm(p.start); q(P, '.lv-e').textContent = Titles.hhmm(p.stop);
      q(P, '.lv-fill').style.width = pct(p) + '%'; q(P, '.lv-knob').style.left = pct(p) + '%';
    }
    q(P, '.lv-next').classList.toggle('hidden', !n);
    if (n) {
      var n2 = progAfter(list, n);
      q(P, '.lv-next small').textContent = 'DESPUÉS · ' + Titles.hhmm(n.start);
      q(P, '.lv-next b').textContent = n.title;
      q(P, '.lv-next span').textContent = n2 ? Titles.hhmm(n2.start) + '  ' + n2.title : '';
    }
  }

  // ---- cartel al cambiar de canal
  var bannerTimer = null;
  function showBanner() {
    lvBuild();
    bannerFill();
    lv.banner.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, 4000);
  }
  function hideBanner() { clearTimeout(bannerTimer); if (lv) lv.banner.classList.add('hidden'); }
  function bannerFill() {
    if (!lv || !live) return;
    var it = item(), B = lv.banner, list = epgFor(it), p = progAt(list, Date.now()), n = progAfter(list, p);
    q(B, '.bn-num b').textContent = chNum(it, index);
    setLogo(q(B, '.bn-logo'), it);
    q(B, '.bn-name').textContent = Titles.clean(it.name);
    var ql = quality(it.name), qe = q(B, '.lv-q'); qe.textContent = ql; qe.classList.toggle('hidden', !ql);
    q(B, '.bn-cat').textContent = it._catName || '';
    q(B, '.lv-live').classList.toggle('hidden', !p);
    q(B, '.bn-title').textContent = p ? p.title : (list ? 'Sin información de programación' : 'Cargando programación…');
    q(B, '.lv-line').classList.toggle('hidden', !p);
    if (p) { q(B, '.lv-s').textContent = Titles.hhmm(p.start); q(B, '.lv-e').textContent = Titles.hhmm(p.stop); q(B, '.lv-fill').style.width = pct(p) + '%'; }
    q(B, '.bn-next').classList.toggle('hidden', !n);
    if (n) { q(B, '.bn-next small').textContent = 'DESPUÉS · ' + Titles.hhmm(n.start); q(B, '.bn-next b').textContent = n.title; }
  }

  // ---- cambiar de canal recordando el anterior (◀ o el botón vuelven a él)
  var lastCh = null;   // { it, queue }
  function switchTo(list, i) {
    var cur = item();
    if (list === queue && i === index) { showOsd(btn.channels); return; }
    if (cur) lastCh = { it: cur, queue: queue };
    queue = list; index = i;
    load(true);
    if (lastCh) lastTip('Pulsa ◀ para volver a ' + chNum(lastCh.it, lastCh.queue.indexOf(lastCh.it)) + ' · ' + Titles.clean(lastCh.it.name));
  }
  function goLast() {
    if (!lastCh) { UI.toast('Aún no has cambiado de canal'); return; }
    var target = lastCh, i = -1;
    for (var k = 0; k < target.queue.length; k++) if (String(target.queue[k].id) === String(target.it.id)) { i = k; break; }
    if (i < 0) { target.queue = [target.it]; i = 0; }
    switchTo(target.queue, i);
  }
  var tipTimer = null;
  function lastTip(text) {
    if (!lv) return;
    lv.lastTip.textContent = text;
    lv.lastTip.classList.remove('hidden');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(function () { lv.lastTip.classList.add('hidden'); }, 4000);
  }

  // ---- favorito
  function favIcon() {
    if (!btn.fav) return;
    var on = Store.isFav('live', item().id);
    btn.fav.querySelector('svg').innerHTML = on ? ICONS.starOn : ICONS.star;
    btn.fav.classList.toggle('fav-on', on);
  }
  function toggleFav() {
    var ch = item();
    var on = Store.toggleFav('live', { type: 'live', id: ch.id, name: ch.name, icon: ch.icon, cat: ch.cat, num: ch.num, url: ch.url });
    UI.toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
    favIcon();
  }

  // ---- otras versiones del mismo canal (calidad, idioma, país)
  function baseName(name) {
    return Titles.clean(name).toLowerCase()
      .replace(/\b(uhd|4k|fhd|hd|sd|hevc|h265|1080p?|720p?|50fps|60fps|backup|alt|\+1)\b/g, '')
      .replace(/[^a-z0-9áéíóúñü]/g, '');
  }
  function versionsOf(ch) {
    var key = baseName(ch.name);
    if (!key) return Promise.resolve([ch]);
    return Api.liveStreams(null).then(function (all) {
      var v = (all || []).filter(function (c) { return baseName(c.name) === key; });
      return v.length ? v : [ch];
    }, function () { return [ch]; });
  }
  function pickVersion() {
    var ch = item();
    versionsOf(ch).then(function (v) {
      if (v.length < 2) { UI.toast('Este canal no tiene otras versiones'); return; }
      UI.choose('Versiones de ' + Titles.clean(ch.name), v.map(function (x) {
        var ql = quality(x.name);
        return { label: (String(x.id) === String(ch.id) ? '▶  ' : '') + Titles.clean(x.name) + (ql && Titles.clean(x.name).toUpperCase().indexOf(ql) < 0 ? '  ·  ' + ql : ''),
          action: function () { if (String(x.id) !== String(ch.id)) switchTo([x], 0); } };
      }), 'Mismo canal en otra calidad, idioma o país.');
    });
  }

  // ---- número de canal tecleado
  var digits = '', numTimer = null;
  function numPending() { return digits.length > 0; }
  function findNum(n, list) { for (var i = 0; i < list.length; i++) if (chNum(list[i], i) === n) return i; return -1; }
  function numKey(k) {
    var d = k >= 48 && k <= 57 ? k - 48 : k >= 96 && k <= 105 ? k - 96 : -1;
    if (d < 0 || panelOpen() || UI.modalOpen()) return false;
    lvBuild();
    if (digits.length >= 5) digits = '';
    digits += d;
    var N = lv.num, n = Number(digits);
    q(N, '.nb-digits b').textContent = digits;
    // Sugerencias: el número exacto y los que empiezan así.
    var list = q(N, '.nb-list'), found = [];
    list.innerHTML = '';
    for (var i = 0; i < queue.length && found.length < 3; i++) {
      var cn = chNum(queue[i], i);
      if (cn === n) found.unshift(i); else if (String(cn).indexOf(digits) === 0) found.push(i);
    }
    found.slice(0, 3).forEach(function (i, k) {
      list.appendChild(UI.h('<div class="nb-row' + (k === 0 && chNum(queue[i], i) === n ? ' on' : '') + '"><b>' + chNum(queue[i], i) + '</b>' +
        Titles.esc(Titles.clean(queue[i].name)) + '</div>'));
    });
    N.classList.remove('hidden');
    clearTimeout(numTimer);
    numTimer = setTimeout(numGo, 1300);
    return true;
  }
  function numGo() {
    clearTimeout(numTimer);
    var n = Number(digits);
    digits = '';
    if (lv) lv.num.classList.add('hidden');
    if (!n) return;
    var i = findNum(n, queue);
    if (i >= 0) { switchTo(queue, i); return; }
    Api.liveStreams(null).then(function (all) {
      if (!active) return;
      for (var k = 0; k < all.length; k++) if (Number(all[k].num) === n) { switchTo(all, k); return; }
      UI.toast('No hay ningún canal con el número ' + n);
    });
  }

  function lvHideAll() {
    hideBanner(); closeMini();
    digits = ''; clearTimeout(numTimer);
    if (lv) { lv.num.classList.add('hidden'); lv.lastTip.classList.add('hidden'); }
  }

  // ---------------------------------------------------------------- lista de canales (directo)

  var panel = { list: null, cat: '', built: false };
  function panelBuild() {
    if (panel.built) return;
    panel.built = true;
    var cp = $('channel-panel');
    cp.classList.add('v2');
    var chips = UI.h('<div class="cp-chips hscroll nav-block"></div>');
    cp.insertBefore(chips, $('cp-list'));
    cp.appendChild(UI.h('<div class="cp-help"><span><b>◀ ▶</b>Categoría</span><span><b>Mantener OK</b>Favorito</span><span><b>Atrás</b>Cerrar</span></div>'));
  }
  function panelChips() {
    var chips = q($('channel-panel'), '.cp-chips');
    chips.innerHTML = '';
    var add = function (label, id, load) {
      var c = UI.h('<div class="cp-chip focusable">' + Titles.esc(label) + '</div>');
      c._cat = id;
      if (id === panel.cat) c.classList.add('active');
      var t = null;
      c.addEventListener('navfocus', function () { clearTimeout(t); t = setTimeout(function () { if (Nav.current() === c) pick(); }, 450); });
      var pick = function () {
        if (panel.cat === id) return;
        Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('active', x === c); });
        panel.cat = id;
        load().then(function (list) { if (panel.cat === id) panelRows(list || [], label, false); });
      };
      UI.act(c, function () { pick(); var f = Nav.first($('cp-list')); if (f) Nav.focus(f); });
      chips.appendChild(c);
    };
    var curLabel = item()._catName || 'Esta lista';
    add(curLabel, 'cur', function () { return Promise.resolve(queue); });
    if (Store.favorites('live').length) add('★ Favoritos', 'fav', function () { return Promise.resolve(Store.favorites('live')); });
    add('Todos', 'all', function () { return Api.liveStreams(null); });
    Api.categories('live').then(function (cats) {
      if (!panelOpen()) return;
      cats.forEach(function (c) { if (c.name !== curLabel) add(c.name, c.id, function () { return Api.liveStreams(c.id); }); });
    });
  }
  function panelRows(list, label, focusCur) {
    panel.list = list;
    var listEl = $('cp-list'), cur = null, curId = String(item().id);
    listEl.innerHTML = '';
    q($('channel-panel'), 'h3').innerHTML = 'Canales <small>' + Titles.esc(label) + ' · ' + list.length + ' canales</small>';
    list.forEach(function (ch, i) {
      var playing = String(ch.id) === curId;
      var row = UI.h('<div class="cp-item focusable' + (playing ? ' playing' : '') + '"><div class="cp-num">' + chNum(ch, i) + '</div><div class="cp-logo"></div>' +
        '<div class="cp-info"><div class="cp-name">' + Titles.esc(Titles.clean(ch.name)) + (Store.isFav('live', ch.id) ? ' <i>★</i>' : '') + '</div>' +
        '<div class="cp-now"></div><div class="cp-bar"><div></div></div></div>' + (playing ? '<div class="cp-tag">VIENDO</div>' : '') + '</div>');
      row._ch = ch; row._i = i;
      setLogo(q(row, '.cp-logo'), ch);
      row.addEventListener('navfocus', function () { panelEpg(i); });
      UI.act(row, function () {
        closePanel();
        if (list === queue && i === index) { showOsd(btn.channels); return; }
        switchTo(list, i);
      }, function () {
        var on = Store.toggleFav('live', { type: 'live', id: ch.id, name: ch.name, icon: ch.icon, cat: ch.cat, num: ch.num, url: ch.url });
        UI.toast(on ? 'Añadido a favoritos' : 'Quitado de favoritos');
        q(row, '.cp-name').innerHTML = Titles.esc(Titles.clean(ch.name)) + (on ? ' <i>★</i>' : '');
      });
      if (playing) cur = row;
      listEl.appendChild(row);
    });
    if (focusCur) Nav.focus(cur || Nav.first(listEl));
    panelEpg(cur ? cur._i : 0);
  }
  /** Programa en emisión de las filas cercanas a [i]. */
  function panelEpg(i) {
    var rows = $('cp-list').children;
    for (var k = Math.max(0, i - 3); k < Math.min(rows.length, i + 7); k++) (function (row) {
      var fill = function () {
        var p = progAt(epgFor(row._ch), Date.now());
        q(row, '.cp-now').textContent = p ? p.title : '';
        q(row, '.cp-bar').classList.toggle('hidden', !p);
        if (p) q(row, '.cp-bar div').style.width = pct(p) + '%';
      };
      epgFor(row._ch, fill);
      fill();
    })(rows[k]);
  }

  function openPanel() {
    panelBuild();
    panel.cat = 'cur';
    hideOsd();
    hideBanner();
    $('channel-panel').classList.remove('hidden');
    setScope($('channel-panel'));
    panelChips();
    panelRows(queue, item()._catName || 'Esta lista', true);
  }

  function closePanel() {
    $('channel-panel').classList.add('hidden');
    setScope(null);
  }

  // ---------------------------------------------------------------- mini guía (sin salir del canal)

  var mini = null, MG_ROWS = 4, MG_SPAN = 2 * 3600000;
  function miniOpen() { return !!mini && !mini.el.classList.contains('hidden'); }
  function floor30(t) { return t - t % 1800000; }
  function openMini() {
    if (!mini) {
      var el = UI.h('<div id="lv-mini" class="focusable hidden"><div class="mg-top"><div class="mg-info"><small></small><b></b><span></span></div>' +
        '<div class="mg-act"></div></div><div class="mg-grid"><div class="mg-ruler"></div><div class="mg-rows"></div></div>' +
        '<div class="lv-help"><span><b>▲ ▼</b>Canales</span><span><b>◀ ▶</b>Horas</span><span><b>OK</b>Ir al canal</span><span><b>Atrás</b>Cerrar guía</span></div></div>');
      $('player-ui').appendChild(el);
      el._onPointer = function (e, kind) {
        if (kind !== 'click') return;
        var c = e.target.closest ? e.target.closest('.mg-cell') : null;
        if (!c) return;
        var r = Number(c.getAttribute('data-r')), t = Number(c.getAttribute('data-t'));
        if (r === mini.row && t === mini.focusT) { miniOk(); return; }
        mini.row = r; mini.focusT = t; miniDraw();
      };
      mini = { el: el, row: 0, top: 0, t0: 0, focusT: 0 };
    }
    hideOsd(); hideBanner();
    mini.row = index; mini.t0 = floor30(Date.now()); mini.focusT = Date.now();
    mini.top = Math.max(0, Math.min(index - 1, queue.length - MG_ROWS));
    mini.el.classList.remove('hidden');
    setScope(mini.el);
    Nav.focus(mini.el);
    miniDraw();
  }
  function closeMini() {
    if (!miniOpen()) return;
    mini.el.classList.add('hidden');
    setScope(null);
  }
  function miniFocused() {
    var ch = queue[mini.row], list = epgFor(ch);
    return { ch: ch, list: list, p: progAt(list, mini.focusT) };
  }
  function miniDraw() {
    if (!miniOpen()) return;
    var t0 = mini.t0, el = mini.el, now = Date.now();
    var ruler = q(el, '.mg-ruler');
    ruler.innerHTML = '<span class="mg-now">AHORA ' + Titles.hhmm(now) + '</span>';
    for (var k = 0; k < 4; k++) ruler.appendChild(UI.h('<span>' + Titles.hhmm(t0 + k * 1800000) + '</span>'));
    var rows = q(el, '.mg-rows');
    rows.innerHTML = '';
    for (var r = mini.top; r < Math.min(queue.length, mini.top + MG_ROWS); r++) {
      var ch = queue[r], list = epgFor(ch, function () { miniDraw(); });
      var row = UI.h('<div class="mg-row' + (r === mini.row ? ' cur' : '') + '"><div class="mg-ch"><b>' + chNum(ch, r) + '</b><span>' +
        Titles.esc(Titles.clean(ch.name)) + '</span>' + (r === index ? '<i>VIENDO</i>' : '') + '</div><div class="mg-cells"></div></div>');
      var cells = q(row, '.mg-cells');
      var shown = (list || []).filter(function (p) { return p.stop > t0 && p.start < t0 + MG_SPAN; });
      if (!shown.length) cells.appendChild(UI.h('<div class="mg-cell empty" data-r="' + r + '" data-t="' + now + '"><b>' + (list ? 'Sin información de programación' : 'Cargando…') + '</b></div>'));
      shown.forEach(function (p) {
        var a = Math.max(p.start, t0), b = Math.min(p.stop, t0 + MG_SPAN);
        var sel = r === mini.row && p.start <= mini.focusT && mini.focusT < p.stop;
        var c = UI.h('<div class="mg-cell' + (p.start <= now && now < p.stop ? ' live' : '') + (p.stop <= now ? ' past' : '') + (sel ? ' sel' : '') +
          '" data-r="' + r + '" data-t="' + (p.start <= now && now < p.stop ? now : p.start) + '"><b>' + Titles.esc(p.title) + '</b><span>' +
          Titles.hhmm(p.start) + ' – ' + Titles.hhmm(p.stop) + '</span></div>');
        c.style.left = ((a - t0) / MG_SPAN * 100) + '%';
        c.style.width = ((b - a) / MG_SPAN * 100) + '%';
        cells.appendChild(c);
      });
      rows.appendChild(row);
    }
    var f = miniFocused(), info = q(el, '.mg-info'), p = f.p;
    q(info, 'small').textContent = chNum(f.ch, mini.row) + ' · ' + Titles.clean(f.ch.name).toUpperCase() +
      (p ? ' · ' + (p.start <= now && now < p.stop ? 'AHORA' : 'HOY') + ' ' + Titles.hhmm(p.start) + ' – ' + Titles.hhmm(p.stop) : '');
    q(info, 'b').textContent = p ? p.title : Titles.clean(f.ch.name);
    q(info, 'span').textContent = p && p.desc ? p.desc : '';
    q(el, '.mg-act').textContent = mini.row === index ? 'Estás viendo este canal' : (p && p.start > now ? 'OK · Ir al canal (empieza a las ' + Titles.hhmm(p.start) + ')' : 'OK · Ir al canal');
  }
  function miniKey(k) {
    var P = Platform, f = miniFocused();
    if (P.is(k, 'BACK')) { closeMini(); showOsd(btn.guide); return; }
    if (P.is(k, 'UP') || P.is(k, 'DOWN')) {
      var to = mini.row + (P.is(k, 'UP') ? -1 : 1);
      if (to < 0 || to >= queue.length) return;
      mini.row = to;
      if (to < mini.top) mini.top = to;
      if (to >= mini.top + MG_ROWS) mini.top = to - MG_ROWS + 1;
    } else if (P.is(k, 'RIGHT')) {
      var n = f.p ? progAfter(f.list, f.p) : null;
      if (n && n.start < mini.t0 + 24 * 3600000) { mini.focusT = n.start; while (n.start >= mini.t0 + MG_SPAN - 1800000) mini.t0 += 1800000; }
    } else if (P.is(k, 'LEFT')) {
      var prev = null, list = f.list || [];
      for (var i = list.length - 1; i >= 0; i--) if (f.p ? list[i].stop <= f.p.start : list[i].stop <= mini.focusT) { prev = list[i]; break; }
      if (prev && prev.stop > Date.now()) { mini.focusT = prev.start; while (prev.start < mini.t0) mini.t0 -= 1800000; }
      else { mini.focusT = Date.now(); mini.t0 = floor30(Date.now()); }
    } else return;
    if (mini.focusT < Date.now()) mini.focusT = Date.now();
    miniDraw();
  }
  function miniOk() {
    var f = miniFocused();
    closeMini();
    if (mini.row === index) { showOsd(btn.guide); return; }
    if (f.p && f.p.start > Date.now()) UI.toast(f.p.title + ' empieza a las ' + Titles.hhmm(f.p.start), 3500);
    switchTo(queue, mini.row);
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
      // App de ordenador: se convierte el audio al momento, sin avisar.
      if (Player.canConvert) { if (!Player.converting()) Player.convert(); return; }
      // Si el archivo trae otra pista que sí suena, la tele la elegirá o se puede cambiar en Audio.
      setTimeout(function () {
        if (item() !== it || audioWarned) return;
        audioWarned = true;
        var others = Player.tracks('audio').length;
        if (others > 1) UI.toast('El audio principal no se oye aquí. Elige otra pista en Audio.', 7000);
        else UI.toast(noSoundText(), 8000);
      }, 2500);
    }, function () { /* sin información */ });
  }

  /**
   * El archivo trae audio (lo dice el proveedor) pero el sistema no ve ninguna pista: lo ha
   * descartado al abrirlo (pasa en Safari con algunos Dolby Digital Plus / Atmos).
   */
  function dropped(it) {
    var d = Player.audioState();
    // Si el navegador cuenta el audio que descodifica y está llegando audio, no se ha perdido.
    if (d.decoding === true) return false;
    return !Player.native && !!it.audioCodec && d.trackApi && d.tracks === 0 && Player.time() > 2000;
  }
  function checkDropped(it) {
    if (!active || item() !== it || audioWarned || !dropped(it)) return;
    if (Player.canConvert) { if (!Player.converting()) Player.convert(); return; }
    audioWarned = true;
    if (window.Report) Report.player('Audio descartado al abrir el archivo', it, { audio: it.audioCodec, container: it.ext || '' });
    // Navegador (iPad, iPhone…): se puede activar el descodificador propio de Dolby (en pruebas).
    // Solo se ofrece si el proveedor deja leer el archivo desde la web (si no, no puede funcionar).
    var canDolby = false;
    var dp = Platform.isBrowser && !window.IxDesktop && /^(eac3|ac3|e-ac-3|ac-3|ec-3)$/i.test(String(it.audioCodec || ''))
      ? loadDolby().then(function () { return Dolby.canRead(Player.url()); }).then(function (ok) { canDolby = ok; dolbyOk = ok; }, function () { })
      : Promise.resolve();
    var vs = [];
    var vp = window.Versions && !live ? Versions.find(it).then(function (v) { vs = v; }, function () { }) : Promise.resolve();
    Promise.all([dp, vp]).then(function () {
      if (!active || item() !== it || UI.modalOpen()) return;
      var opts = [];
      if (canDolby) opts.push({ label: 'Activar el sonido', action: function () { startDolby(it); } });
      // Si el proveedor tiene este título en otro idioma (otra versión, a menudo con audio normal).
      vs.forEach(function (v) { opts.push({ label: 'Ver en ' + v.lang, action: function () { switchVersion(v); } }); });
      if (!opts.length) {
        UI.toast(noSoundText(), 8000);
        return;
      }
      opts.push({ label: 'Seguir sin sonido', action: function () { } });
      UI.choose('Sin sonido', opts, noSoundText() + (vs.length ? '\nO prueba otro idioma: sigue en el mismo minuto.' : ''));
    });
  }

  /** Aviso corto y claro cuando un vídeo no tiene sonido en este aparato. */
  function noSoundText() {
    if (Platform.isBrowser && !window.IxDesktop) return 'Este vídeo no tiene sonido en el navegador. Para verlo con sonido, usa la app de IxTV en la tele, en Android o en el ordenador.';
    return 'Este vídeo no tiene sonido en este aparato. Prueba otro idioma o la app de IxTV en otro dispositivo.';
  }

  // ---- Sonido Dolby en el navegador (js/dolby.js, se carga solo cuando hace falta).
  var dolbyP = null, dolbyOk = false;   // dolbyOk: el proveedor deja leer el archivo (comprobado)
  function loadDolby() {
    if (window.Dolby) return Promise.resolve();
    if (dolbyP) return dolbyP;
    dolbyP = new Promise(function (resolve, reject) {
      var me = document.querySelector('script[src*="js/playback.js"]');
      var s = document.createElement('script');
      s.src = me ? me.src.replace(/js\/playback\.js/, 'js/dolby.js') : 'js/dolby.js';
      s.onload = function () { resolve(); };
      s.onerror = function () { dolbyP = null; reject(); };
      document.head.appendChild(s);
    });
    return dolbyP;
  }
  /** Se llama desde el toque en «Activar el sonido Dolby» (el iPad solo deja sonar así). */
  function startDolby(it) {
    if (!window.Dolby) { UI.toast('Preparando el sonido… vuelve a pulsar en un momento (botón Audio)'); loadDolby(); return; }
    var url = Player.url();
    UI.toast('Preparando el sonido Dolby…', 4000);
    Dolby.start(document.getElementById('video'), url).then(function () {
      if (item() === it) UI.toast('Sonido Dolby activado (en pruebas)');
    }, function (why) {
      UI.toast('No se pudo activar el sonido Dolby: ' + why, 8000);
      if (window.Report) Report.player('Sonido Dolby web: ' + why, it, { audio: it.audioCodec, container: it.ext || '' });
    });
  }

  Player.on('buffering', function (on) { UI.spinner(on && active); if (on && active && live) cutsAt.push(Date.now()); });
  Player.on('playing', function () { retries = 0; UI.spinner(false); updatePlayIcon(); awake(true); });

  // ---- Pantalla encendida mientras se ve algo (iPad, iPhone, navegador): sin esto el iPad se
  // apagaba a los pocos minutos sin tocarlo, aunque se estuviera reproduciendo.
  var wake = null, wantWake = false;
  function awake(on) {
    wantWake = on;
    if (!Platform.isBrowser || !navigator.wakeLock || !navigator.wakeLock.request) return;
    if (on && !wake && !document.hidden) {
      navigator.wakeLock.request('screen').then(function (l) {
        if (!wantWake) { l.release(); return; }
        wake = l;
        l.addEventListener('release', function () { if (wake === l) wake = null; });
      }, function () { /* no lo deja (batería baja…) */ });
    } else if (!on && wake) { var l = wake; wake = null; try { l.release(); } catch (e) { /* nada */ } }
  }
  // Al volver a la app, el sistema ha soltado el bloqueo: se vuelve a pedir si se sigue viendo algo.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && wantWake && active) awake(true); });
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
    if (window.Report) Report.player(msg, item(), { codec: (item() && item().audioCodec) || '', container: (item() && item().ext) || '' });
    UI.toast(msg + '. Prueba otra versión o idioma si la hay.', 5000);
    setTimeout(stop, 2500);
  });

  function reconnect(msg) {
    retries++;
    if (retries > 4) {
      if (window.Report) Report.player('El canal no se pudo reproducir tras 5 intentos: ' + msg, item());
      UI.toast('El canal ha dejado de emitir. Prueba con otro canal.', 5000); UI.spinner(false); return;
    }
    UI.toast(msg);
    setTimeout(function () { if (active) { hls = true; Player.open(Api.streamUrl(item(), true), 0); } }, 1000 * retries);
  }

  function zap(delta) {
    if (!live || queue.length < 2) { showOsd(); return; }
    switchTo(queue, (index + delta + queue.length) % queue.length);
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
    if (live && miniOpen()) { if (!P.is(k, 'ENTER')) miniKey(k); else enterPending = true; return true; }
    if (live && numKey(k)) return true;
    if (P.is(k, 'ENTER')) {
      // Mantener OK en la lista de canales = favorito.
      if (enterPending && panelOpen() && Date.now() - enterAt > 700 && !longDone) {
        var lc = Nav.current(); longDone = true;
        if (lc && lc._long) lc._long();
        return true;
      }
      if (!enterPending) { enterAt = Date.now(); longDone = false; }
      enterPending = true; return true;   // se actúa al soltar (keyUp)
    }
    // En el navegador, la barra espaciadora es Play/Pausa (y Retroceso, Atrás).
    if (media(k)) return true;

    // Lista de canales abierta
    if (panelOpen()) {
      var inChips = Nav.current() && Nav.current().classList.contains('cp-chip');
      if (P.is(k, 'BACK') || (P.is(k, 'LEFT') && !inChips)) { closePanel(); showOsd(btn.channels); return true; }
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
      if (P.is(k, 'LEFT')) { goLast(); return true; }   // ◀ = último canal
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
    if (longDone) { longDone = false; return; }
    if (live && miniOpen()) { miniOk(); return; }
    if (live && numPending()) { numGo(); return; }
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
    if (miniOpen()) { closeMini(); return; }
    if (nextVisible()) { playNext(); return; }
    if (live) { if (osdVisible()) hideOsd(); else showOsd(); return; }
    togglePause();
  }
  /** Toque con el dedo en el vídeo (iPad): enseña u oculta los controles; pausar, con su botón. */
  function pointerTap() {
    if (!active) return;
    if (panelOpen() || miniOpen() || nextVisible()) { pointerClick(); return; }
    if (osdVisible()) hideOsd(); else showOsd();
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
  function wheel(dir) { if (active && live && !panelOpen() && !miniOpen()) zap(dir); }

  return { start: start, playItem: playItem, stop: stop, key: key, keyUp: keyUp, active: function () { return active; },
    pointerMove: pointerMove, pointerClick: pointerClick, pointerTap: pointerTap, seekAt: seekAt, poke: poke, wheel: wheel, isLive: function () { return live; } };
})();
