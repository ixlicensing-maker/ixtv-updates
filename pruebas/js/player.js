/*
 * Reproductor: en Samsung usa AVPlay (el del sistema: TS, HLS, MKV, AC3…); en LG y en el
 * navegador, el <video> del sistema. Misma interfaz para los dos.
 */
var Player = (function () {
  'use strict';
  var av = (Platform.isTizen && window.webapis && webapis.avplay) ? webapis.avplay : null;
  var video = null;
  var handlers = {};
  var active = false;
  var pendingSeek = 0;

  // ---------------------------------------------------------------- navegador del PC
  // Chrome, Edge y Firefox no reproducen HLS (.m3u8) ni MPEG-TS (.ts) con <video>: se usan
  // hls.js y mpegts.js (gratis, se cargan solo la primera vez que hacen falta). Safari tiene HLS
  // propio, pero también usa mpegts.js para los .ts. En la tele no se usan.
  var LIBS = { Hls: 'hls.js@1/dist/hls.min.js', mpegts: 'mpegts.js@1/dist/mpegts.js' };
  var libLoading = {};
  var engine = null, engineKind = '', openSeq = 0;
  function libBase() { return (window.Config && Config.lib) || 'https://cdn.jsdelivr.net/npm/'; }
  function lib(name) {
    if (window[name]) return Promise.resolve(window[name]);
    if (!libLoading[name]) {
      libLoading[name] = new Promise(function (resolve, reject) {
        var tryLoad = function (base, fallback) {
          var sc = document.createElement('script');
          sc.src = base + LIBS[name];
          sc.onload = function () { if (window[name]) resolve(window[name]); else reject(new Error(name)); };
          sc.onerror = function () { sc.remove(); if (fallback) tryLoad(fallback, null); else { libLoading[name] = null; reject(new Error(name)); } };
          document.head.appendChild(sc);
        };
        var base = libBase(), cdn = 'https://cdn.jsdelivr.net/npm/';
        tryLoad(base, base !== cdn ? cdn : null);
      });
    }
    return libLoading[name];
  }
  // Directos en el ordenador (mpegts.js): sin "perseguir" el directo y rellenando los huecos de
  // tiempo del audio (algunos canales los traen y se oyen como cortes).
  var LIVE_OPTS = { enableStashBuffer: true, stashInitialSize: 512 * 1024, liveBufferLatencyChasing: false,
    autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 60, autoCleanupMinBackwardDuration: 30,
    lazyLoad: false, fixAudioTimestampGap: true };

  // Colchón de los directos (mpegts.js). Los microcortes salen cuando se reproduce justo en el borde
  // de lo descargado: cualquier retraso del servidor deja el vídeo sin datos un instante, una y otra
  // vez. Se arranca con unos segundos guardados y, si se vacía, se para una sola vez hasta volver a
  // llenarlo (cada vez un poco más grande, hasta 8 s), en vez de dar tirones seguidos.
  var cushion = { timer: null, target: 2.5, building: false, since: 0, cuts: 0 };
  function ahead() {
    var b = video.buffered, t = video.currentTime;
    for (var i = 0; i < b.length; i++) if (b.start(i) <= t + 0.3 && b.end(i) > t) return b.end(i) - t;
    return b.length ? Math.max(0, b.end(b.length - 1) - t) : 0;
  }
  function cushionStop() { clearInterval(cushion.timer); cushion.timer = null; cushion.building = false; }
  function cushionStart(seq) {
    cushionStop();
    cushion.target = win ? 1 : 2.5; cushion.cuts = 0;   // vista previa de la guía: arranca antes cushion.building = true; cushion.since = Date.now();
    cushion.timer = setInterval(function () {
      if (seq !== openSeq || !active || !engine) { cushionStop(); return; }
      var a = ahead();
      if (cushion.building) {
        // Lleno (o tras 6 s esperando, para no quedarse parado si el canal va justo): a reproducir.
        if (a >= cushion.target || Date.now() - cushion.since > 6000) {
          cushion.building = false;
          startVideo();
          emit('buffering', false);
        }
        return;
      }
      if (video.paused) return;                       // pausado por el usuario
      if (a < 0.25 && video.readyState < 4) {
        cushion.cuts++;
        cushion.target = Math.min(8, 2.5 + cushion.cuts * 1.5);
        cushion.building = true; cushion.since = Date.now();
        video.pause();
        emit('buffering', true);
      } else if (a > cushion.target + 25) {
        // Muy por detrás del directo (tras una pausa larga): se acerca, dejando el colchón.
        try { video.currentTime = video.currentTime + a - cushion.target; } catch (e) { /* nada */ }
      }
    }, 250);
  }

  function destroyEngine() {
    cushionStop();
    if (!engine) return;
    try { if (engineKind === 'hls') engine.destroy(); else { engine.pause(); engine.unload(); engine.detachMediaElement(); engine.destroy(); } } catch (e) { /* nada */ }
    engine = null; engineKind = '';
  }
  // iPad/iPhone (y algunos navegadores): no dejan empezar un vídeo con sonido si no viene justo de
  // un toque (la vista previa de la guía, o abrir algo tras cargar la lista). Antes el vídeo se
  // quedaba en negro; ahora empieza sin sonido y el sonido vuelve con el siguiente toque.
  var autoMuted = false;
  function startVideo() {
    var p = video.play();
    if (p && p.catch) p.catch(function (e) {
      if (!e || e.name !== 'NotAllowedError' || video.muted) return;   // el resto: evento error
      autoMuted = true;
      video.muted = true;
      var q = video.play();
      if (q && q.catch) q.catch(function () { /* nada */ });
      if (!win && window.UI) UI.toast('Toca la pantalla para activar el sonido', 4000);
    });
  }
  function unmuteOnTouch() {
    if (!autoMuted || !video) return;
    autoMuted = false;
    // En la vista previa de la guía se queda sin sonido (como en la tele, es solo para mirar).
    if (win) { autoMuted = true; return; }
    video.muted = false;
  }
  /** Abre [url] en <video> eligiendo el motor: nativo, hls.js o mpegts.js. */
  function browserOpen(url) {
    var seq = ++openSeq;
    var m3u8 = /\.m3u8(\?|$)/i.test(url), ts = /\.ts(\?|$)/i.test(url);
    var nativeHls = !!video.canPlayType('application/vnd.apple.mpegurl');
    var fail = function () { if (seq === openSeq && active) emit('error', 'No se pudo cargar el reproductor (revisa tu conexión)'); };
    if (m3u8 && !nativeHls) {
      lib('Hls').then(function (Hls) {
        if (seq !== openSeq || !active) return;
        if (!Hls.isSupported()) { emit('error', 'Este navegador no puede reproducir directos'); return; }
        engine = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, liveSyncDurationCount: 4, maxBufferLength: 30 });
        engineKind = 'hls';
        engine.on(Hls.Events.ERROR, function (ev, d) {
          if (!d || !d.fatal || seq !== openSeq) return;
          if (d.type !== 'networkError' && txStart(video.currentTime || pendingSeek / 1000)) return;
          emit('error', d.type === 'networkError' ? 'No se pudo conectar con la emisión' : 'Formato no compatible con este navegador');
        });
        engine.on(Hls.Events.AUDIO_TRACKS_UPDATED, function () { emit('tracks'); });
        engine.loadSource(url);
        engine.attachMedia(video);
        startVideo();
      }, fail);
      return;
    }
    if (ts && window.MediaSource) {
      lib('mpegts').then(function (mpegts) {
        if (seq !== openSeq || !active) return;
        if (!mpegts.isSupported()) { video.src = url; startVideo(); return; }
        engine = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: url },
          LIVE_OPTS);
        engineKind = 'mpegts';
        engine.on(mpegts.Events.ERROR, function (type) {
          if (seq !== openSeq) return;
          if (type !== mpegts.ErrorTypes.NETWORK_ERROR && txStart(0)) return;
          emit('error', type === mpegts.ErrorTypes.NETWORK_ERROR ? 'No se pudo conectar con la emisión' : 'Formato no compatible con este navegador');
        });
        engine.attachMediaElement(video);
        engine.load();
        cushionStart(seq);
      }, fail);
      return;
    }
    video.src = url;
    startVideo();
  }

  // ---------------------------------------------------------------- app de Windows / Mac: conversor
  // Chromium no descodifica audio Dolby (AC3/E-AC3/DTS) ni abre MKV. En la app de ordenador hay un
  // conversor local con FFmpeg (desktop/main.js): si el vídeo falla o no se oye, se reabre a través
  // de él. En películas y series se puede adelantar (se vuelve a pedir desde ese punto).
  var DESK = window.IxDesktop && window.IxDesktop.port ? window.IxDesktop : null;
  var tx = null; // { src, offset (s), dur (ms), audio: [...], a, live, vcopy }

  function isLiveUrl(u) { return !/\/(movie|series)\//i.test(u) && !/\.(mp4|mkv|avi|mov|m4v|webm|wmv|flv)(\?|$)/i.test(u); }
  function txSrc() {
    return 'http://127.0.0.1:' + DESK.port + '/t?k=' + DESK.key + '&live=' + (tx.live ? 1 : 0) + '&ss=' + Math.floor(tx.offset) +
      '&a=' + tx.a + '&vc=' + (tx.vcopy ? 1 : 0) + (tx.vcodec ? '&vt=' + tx.vcodec : '') + '&u=' + encodeURIComponent(tx.src);
  }
  /** ¿Este reproductor puede mostrar el vídeo tal cual (sin convertirlo)? HEVC depende del equipo. */
  function videoPlayable(codec) {
    if (!codec || codec === 'h264') return true;
    var t = { hevc: 'video/mp4; codecs="hvc1.1.6.L93.B0"', av1: 'video/mp4; codecs="av01.0.08M.08"', vp9: 'video/mp4; codecs="vp09.00.10.08"' }[codec];
    if (!t) return false;
    try { return video.canPlayType(t) !== '' || !!(window.MediaSource && MediaSource.isTypeSupported(t)); } catch (e) { return false; }
  }
  function txLoad() {
    var seq = ++openSeq;
    destroyEngine();
    emit('buffering', true);
    if (tx.live) {
      lib('mpegts').then(function (mpegts) {
        if (seq !== openSeq || !active || !tx) return;
        engine = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: txSrc() }, LIVE_OPTS);
        engineKind = 'mpegts';
        engine.on(mpegts.Events.ERROR, function () { if (seq === openSeq) emit('error', 'No se pudo reproducir este canal'); });
        engine.attachMediaElement(video);
        engine.load();
        cushionStart(seq);
      }, function () { emit('error', 'No se pudo cargar el reproductor'); });
    } else {
      video.src = txSrc();
      startVideo();
    }
  }
  /** Reabre lo que se está viendo a través del conversor, desde [startSec]. */
  function txStart(startSec, track) {
    if (!DESK || tx || !active || !curUrl) return false;
    clearInterval(silent.timer);
    pendingSeek = 0;
    var src = curUrl, chosen = typeof track === 'number' && track >= 0;
    tx = { src: src, offset: Math.max(0, startSec || 0), dur: 0, audio: [], a: chosen ? track : 0, live: isLiveUrl(src), vcopy: true, vcodec: '' };
    destroyEngine();
    emit('buffering', true);
    var mine = tx, started = false;
    function go() { if (started || tx !== mine || !active) return; started = true; txLoad(); }
    // Primero se lee la información del archivo (pistas, códec de vídeo) y después se abre, de una
    // vez y con una sola conexión: muchos proveedores solo dejan una a la vez y, abriendo dos, el
    // segundo intento fallaba. Si tarda más de 8 s, se abre igualmente.
    // El reproductor normal todavía tiene abierta su conexión con el proveedor: se suelta y se da
    // un momento para que el proveedor la libere antes de abrir la del conversor.
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) { /* nada */ }
    setTimeout(function () {
      if (tx !== mine) return;
      setTimeout(go, 8000);
      probe();
    }, 1200);
    function probe() { DESK.probe(src).then(function (info) {
      if (tx !== mine) return;
      if (info) {
        tx.dur = info.duration || 0;
        tx.audio = info.audio || [];
        if (!chosen) for (var i = 0; i < tx.audio.length; i++) if (/^(spa|es|esp|lat)$/i.test(tx.audio[i].lang)) { tx.a = i; break; }
        // El vídeo se copia si este equipo lo puede mostrar (HEVC no siempre); si no, se convierte.
        tx.vcopy = info.videoOk !== false && videoPlayable(info.video);
        tx.vcodec = info.video || '';
        emit('tracks');
      }
      if (started) {
        // Ya se había abierto (la lectura tardó): se vuelve a abrir solo si hace falta.
        if (!tx.live) tx.offset = time() / 1000;
        txLoad();
      } else go();
    }, go); }
    return true;
  }

  /** Por qué no arrancó el conversor, en palabras sencillas (lo que dijo FFmpeg). */
  function txReason() {
    if (!DESK || !DESK.txError) return Promise.resolve('');
    return DESK.txError().then(function (e) {
      if (!e || !e.text || Date.now() - e.at > 60000) return '';
      var t = String(e.text);
      if (/40[13]|Forbidden|Unauthorized/i.test(t)) return 'el proveedor no deja abrir este título (error 403). Si otros títulos funcionan, es un fallo del proveedor con este en concreto: avísale. Si no funciona ninguno, puede que tu línea esté en uso en otro dispositivo';
      if (/404|Not Found/i.test(t)) return 'el proveedor dice que el archivo no existe';
      if (/5\d\d|Server Error/i.test(t)) return 'el servidor del proveedor está fallando';
      if (/Invalid data|moov atom|could not find codec|Invalid argument/i.test(t)) return 'el archivo del proveedor está dañado o no es un vídeo';
      if (/timed out|Connection refused|resolve/i.test(t)) return 'no se pudo conectar con el proveedor';
      return t.split('\n').filter(Boolean).slice(-1)[0].slice(0, 140);
    }, function () { return ''; });
  }

  // Varios oyentes por evento (el reproductor a pantalla completa y la vista previa de la guía).
  function on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); }
  function emit(ev, arg) {
    (handlers[ev] || []).forEach(function (fn) { try { fn(arg); } catch (e) { /* nada */ } });
  }

  // ---------------------------------------------------------------- ventana (vista previa)
  var win = null, curUrl = '';
  /** rect = { x, y, w, h } en coordenadas del lienzo 1920×1080, o null para pantalla completa. */
  function setWindow(rect) {
    win = rect || null;
    var el = av ? document.getElementById('av') : video;
    if (win) {
      el.style.left = win.x + 'px'; el.style.top = win.y + 'px';
      el.style.width = win.w + 'px'; el.style.height = win.h + 'px';
    } else {
      el.style.left = el.style.top = '0px'; el.style.width = '1920px'; el.style.height = (window.ixtvH || 1080) + 'px';
    }
    if (av && active) applyAvRect();
    if (!av) applyFormat();
  }
  function applyAvRect() {
    try { if (win) av.setDisplayRect(win.x, win.y, win.w, win.h); else av.setDisplayRect(0, 0, 1920, 1080); } catch (e) { /* nada */ }
  }
  function url() { return active ? curUrl : ''; }
  /** El lienzo cambió de alto (iPad al girar): el vídeo a pantalla completa se ajusta. */
  function refit() { if (!win && (av || video)) setWindow(null); }

  function init() {
    video = document.getElementById('video');
    document.getElementById(av ? 'video' : 'av').classList.add('hidden');
    if (!av && Platform.isBrowser) {
      watchCues();
      document.addEventListener('touchend', unmuteOnTouch, true);
      document.addEventListener('click', unmuteOnTouch, true);
    }
    if (!av) {
      // La ruedita solo si la espera dura de verdad (las pausas de un instante no se enseñan).
      var waitTimer = null;
      var stopWait = function () { clearTimeout(waitTimer); waitTimer = null; emit('buffering', false); };
      video.addEventListener('waiting', function () {
        clearTimeout(waitTimer);
        waitTimer = setTimeout(function () { if (active && video.readyState < 3) emit('buffering', true); }, 700);
      });
      video.addEventListener('playing', function () { stopWait(); emit('playing'); });
      video.addEventListener('canplay', stopWait);
      video.addEventListener('timeupdate', function () { if (waitTimer && video.readyState >= 3) stopWait(); });
      video.addEventListener('ended', function () { emit('ended'); });
      video.addEventListener('error', function () {
        var c = video.error ? video.error.code : 0;
        if (engine && c !== 4) return; // hls.js / mpegts.js avisan ellos de sus errores
        // App de ordenador: formato no admitido (MKV, AC3…) → por el conversor.
        if ((c === 3 || c === 4) && txStart(video.currentTime || pendingSeek / 1000)) return;
        // Ya por el conversor y aun así no se ve: se convierte también el vídeo (una vez).
        if ((c === 3 || c === 4) && tx && tx.vcopy && !tx.live) {
          tx.offset = Math.max(tx.offset, time() / 1000);
          tx.vcopy = false;
          txLoad();
          return;
        }
        if (tx) {
          // El conversor tampoco pudo: se dice por qué (y queda en "Errores de las apps").
          txReason().then(function (why) {
            emit('error', why ? 'No se pudo convertir este vídeo: ' + why : 'No se pudo reproducir este vídeo ni convirtiéndolo');
          });
          return;
        }
        emit('error', c === 4 ? 'Formato no compatible con ' + (Platform.isBrowser ? 'este navegador' : 'esta TV') : 'No se pudo reproducir (' + c + ')');
      });
      video.addEventListener('loadedmetadata', function () {
        if (pendingSeek > 0) { try { video.currentTime = pendingSeek / 1000; } catch (e) { /* nada */ } pendingSeek = 0; }
      });
    }
  }

  // ---------------------------------------------------------------- subtítulos de AVPlay
  // AVPlay no pinta los subtítulos: los entrega como texto y se muestran en #subs.
  var subsOn = false, subTimer = null;
  function showSub(text, duration) {
    if (!subsOn) return;
    var el = document.getElementById('subs');
    el.textContent = String(text || '').replace(/<[^>]+>/g, '');
    el.classList.toggle('hidden', !el.textContent);
    clearTimeout(subTimer);
    subTimer = setTimeout(function () { el.classList.add('hidden'); }, Number(duration) || 3000);
  }
  function clearSub() { clearTimeout(subTimer); document.getElementById('subs').classList.add('hidden'); }

  function open(url, startMs) {
    stop();
    curUrl = url;
    // Lo silenciado solo para poder arrancar (vista previa…) no pasa al siguiente vídeo.
    if (autoMuted && video) { video.muted = false; autoMuted = false; }
    subsOn = false; clearSub();
    if (cueTrack) { cueTrack.removeEventListener('cuechange', onCue); cueTrack = null; }
    cueSel = -1;
    active = true;
    emit('buffering', true);
    if (av) {
      try {
        av.open(url);
        if (win) av.setDisplayRect(win.x, win.y, win.w, win.h); else av.setDisplayRect(0, 0, 1920, 1080);
        applyFormat();
        av.setListener({
          onbufferingstart: function () { emit('buffering', true); },
          onbufferingcomplete: function () { emit('buffering', false); },
          onstreamcompleted: function () { emit('ended'); },
          onerror: function (e) { emit('error', 'No se pudo reproducir (' + e + ')'); },
          onevent: function () { /* nada */ },
          onsubtitlechange: function (duration, text) { showSub(text, duration); },
          oncurrentplaytime: function () { /* se consulta con time() */ }
        });
        av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', 4);
        av.prepareAsync(function () {
          if (startMs > 0) { try { av.seekTo(startMs); } catch (e) { /* nada */ } }
          checkAvAudio();
          av.play();
          emit('buffering', false);
          emit('playing');
        }, function (e) { emit('error', 'No se pudo abrir (' + e + ')'); });
      } catch (e) {
        emit('error', 'No se pudo abrir (' + (e && e.message ? e.message : e) + ')');
      }
    } else {
      pendingSeek = startMs || 0;
      if (Platform.isBrowser) browserOpen(url);
      else { video.src = url; startVideo(); }
      watchSilence(true);
    }
  }

  function stop() {
    curUrl = '';
    tx = null;
    if (!active) return;
    active = false;
    if (av) { try { av.stop(); } catch (e) { /* nada */ } try { av.close(); } catch (e2) { /* nada */ } }
    else {
      openSeq++;
      destroyEngine();
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) { /* nada */ }
    }
    subsOn = false; clearSub();
    clearInterval(silent.timer);
  }

  function isPlaying() {
    if (!active) return false;
    if (av) { try { return av.getState() === 'PLAYING'; } catch (e) { return false; } }
    return !video.paused;
  }

  function toggle() {
    if (!active) return;
    if (av) { try { if (av.getState() === 'PLAYING') av.pause(); else av.play(); } catch (e) { /* nada */ } }
    else if (video.paused) video.play(); else video.pause();
  }
  function play() { if (av) { try { av.play(); } catch (e) { /* nada */ } } else video.play(); }
  function pause() { if (av) { try { av.pause(); } catch (e) { /* nada */ } } else video.pause(); }

  function time() {
    if (!active) return 0;
    if (av) { try { return av.getCurrentTime(); } catch (e) { return 0; } }
    if (tx && !tx.live) return Math.floor((tx.offset + (video.currentTime || 0)) * 1000);
    return Math.floor((video.currentTime || 0) * 1000);
  }
  function duration() {
    if (!active) return 0;
    if (av) { try { return av.getDuration() || 0; } catch (e) { return 0; } }
    if (tx && !tx.live) return tx.dur;
    var d = video.duration;
    return isFinite(d) ? Math.floor(d * 1000) : 0;
  }
  function seekBy(ms) {
    if (!active) return;
    if (av) {
      try { if (ms > 0) av.jumpForward(ms); else av.jumpBackward(-ms); } catch (e) { /* fuera de rango */ }
    } else if (tx && !tx.live) {
      seekTo(time() + ms);
    } else {
      video.currentTime = Math.max(0, video.currentTime + ms / 1000);
    }
  }

  // ---------------------------------------------------------------- códecs de audio

  /** Nombre legible de un códec ("dts", "DTS", "eac3", "E-AC3", "ac-3"…). */
  function codecName(c) {
    var n = String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!n) return '';
    if (n.indexOf('truehd') >= 0 || n === 'mlp') return 'Dolby TrueHD';
    if (n.indexOf('eac3') >= 0 || n === 'ec3') return 'Dolby Digital Plus';
    if (n.indexOf('ac3') >= 0) return 'Dolby Digital AC3';
    if (n.indexOf('ac4') >= 0) return 'Dolby AC-4';
    if (n.indexOf('dts') >= 0 || n === 'dca') return 'DTS';
    if (n === 'mp2' || n === 'mpeg' || n === 'mpega' || n === 'mpegaudio' || n === 'mp2a') return 'MPEG audio MP2';
    if (n === 'mp3') return 'MP3';
    if (n.indexOf('aac') >= 0 || n === 'mp4a') return 'AAC';
    return String(c).toUpperCase();
  }

  var CANPLAY = {
    'AAC': 'audio/mp4; codecs="mp4a.40.2"', 'Dolby Digital AC3': 'audio/mp4; codecs="ac-3"',
    'Dolby Digital Plus': 'audio/mp4; codecs="ec-3"', 'DTS': 'audio/mp4; codecs="dtsc"',
    'Dolby TrueHD': 'audio/mp4; codecs="mlpa"', 'Dolby AC-4': 'audio/mp4; codecs="ac-4"', 'MP3': 'audio/mpeg'
  };

  /** ¿Este aparato puede reproducir el códec? true / false / null (no se sabe). */
  function codecOk(c) {
    var n = codecName(c);
    if (!n) return null;
    if (av) {
      // Samsung (desde 2018): sin DTS ni TrueHD; el resto, sí.
      if (n === 'DTS' || n === 'Dolby TrueHD') return false;
      return true;
    }
    var type = CANPLAY[n];
    if (!type) return null;
    try { return video.canPlayType(type) !== ''; } catch (e) { return null; }
  }

  /**
   * Samsung: si la pista de audio elegida no se puede reproducir y hay otra que sí, se cambia sola
   * (como hace la app de Android). Avisa con el evento 'audio'.
   */
  function checkAvAudio() {
    try {
      var cur = -1, all = [];
      (av.getCurrentStreamInfo() || []).forEach(function (t) { if (t.type === 'AUDIO') cur = Number(t.index); });
      (av.getTotalTrackInfo() || []).forEach(function (t) { if (t.type === 'AUDIO') all.push({ index: Number(t.index), x: parse(t.extra_info) }); });
      if (!all.length) return;
      var now = all.filter(function (t) { return t.index === cur; })[0] || all[0];
      var fourcc = now.x.fourCC || now.x.codec || '';
      if (codecOk(fourcc) !== false) return;
      var lang = langName(now.x.language);
      var alt = all.filter(function (t) { return t.index !== now.index && codecOk(t.x.fourCC || t.x.codec) !== false; });
      var sameLang = alt.filter(function (t) { return langName(t.x.language) === lang; });
      var pick = sameLang[0] || alt[0];
      if (pick) {
        av.setSelectTrack('AUDIO', pick.index);
        emit('audio', { switched: true, from: codecName(fourcc), to: trackLabel(pick.x, 'audio', 1) });
      } else {
        emit('audio', { switched: false, codec: codecName(fourcc) });
      }
    } catch (e) { /* sin información de pistas */ }
  }

  // Resto (LG y navegador): no se sabe el códec de cada pista, así que se mira si el sistema
  // descodifica audio. Solo se usa si el aparato informa de ello (se aprende la primera vez que lo hace).
  var silent = { timer: null, since: 0, tried: [] };
  function decodedBytes() { return typeof video.webkitAudioDecodedByteCount === 'number' ? video.webkitAudioDecodedByteCount : null; }
  function watchSilence(reset) {
    clearInterval(silent.timer);
    if (av || decodedBytes() === null) return;
    if (reset) silent.tried = [];
    silent.since = 0;
    var startPos = -1, bytes0 = decodedBytes();
    silent.timer = setInterval(function () {
      if (!active || video.paused || video.readyState < 3) return;
      var b = decodedBytes();
      if (b > bytes0) {
        try { localStorage.setItem('ixtv.decodeCount', '1'); } catch (e) { /* nada */ }
        clearInterval(silent.timer);
        return;
      }
      if (startPos < 0) { startPos = video.currentTime; return; }
      if (video.currentTime - startPos < 5) return;
      clearInterval(silent.timer);
      var trusted = false;
      try { trusted = localStorage.getItem('ixtv.decodeCount') === '1'; } catch (e) { /* nada */ }
      // App de ordenador: 5 s sin audio descodificado → por el conversor (no depende de audioTracks).
      if (DESK && !video.muted && txStart(video.currentTime)) return;
      // Solo si el archivo dice que trae audio (sin pista de audio no hay nada que avisar).
      if (!trusted || video.muted || !video.audioTracks || !video.audioTracks.length) return;
      // 5 s de vídeo sin un solo byte de audio descodificado: la pista no se puede reproducir aquí.
      var at = video.audioTracks, cur = -1, i;
      if (at && at.length > 1) {
        for (i = 0; i < at.length; i++) if (at[i].enabled) cur = i;
        if (silent.tried.indexOf(cur) < 0) silent.tried.push(cur);
        var next = -1;
        for (i = 0; i < at.length; i++) if (silent.tried.indexOf(i) < 0) { next = i; break; }
        if (next >= 0) {
          for (i = 0; i < at.length; i++) at[i].enabled = (i === next);
          emit('audio', { switched: true, to: at[next].label || langName(at[next].language) || 'Pista ' + (next + 1) });
          watchSilence(false);
          return;
        }
      }
      // App de ordenador: sin audio que se pueda oír (Dolby) → por el conversor, desde el mismo punto.
      if (txStart(video.currentTime)) return;
      emit('audio', { switched: false });
    }, 1000);
  }

  // ---------------------------------------------------------------- pistas de audio y subtítulos

  var LANGS = { spa: 'Español', es: 'Español', esp: 'Español', eng: 'Inglés', en: 'Inglés', fre: 'Francés', fra: 'Francés',
    fr: 'Francés', ger: 'Alemán', deu: 'Alemán', de: 'Alemán', ita: 'Italiano', it: 'Italiano', por: 'Portugués', pt: 'Portugués',
    cat: 'Catalán', ca: 'Catalán', jpn: 'Japonés', ja: 'Japonés', kor: 'Coreano', ko: 'Coreano', chi: 'Chino', zho: 'Chino',
    rus: 'Ruso', ru: 'Ruso', ara: 'Árabe', ar: 'Árabe', tur: 'Turco', pol: 'Polaco', dut: 'Neerlandés', nld: 'Neerlandés',
    lat: 'Español (Latinoamérica)', 'es-419': 'Español (Latinoamérica)', 'es-mx': 'Español (México)', 'es-es': 'Español (España)',
    'pt-br': 'Portugués (Brasil)', und: '' };
  function langName(code) {
    var c = String(code || '').toLowerCase().trim();
    if (LANGS[c] !== undefined) return LANGS[c];
    var base = c.split(/[-_]/)[0];
    return LANGS[base] !== undefined ? LANGS[base] : (code || '');
  }
  function parse(s) { if (!s) return {}; if (typeof s === 'object') return s; try { return JSON.parse(s); } catch (e) { return {}; } }

  /**
   * Pistas disponibles: kind = 'audio' | 'text'. Devuelve [{ id, label, selected }].
   * En subtítulos, "selected" es false en todas si están desactivados.
   */
  function tracks(kind) {
    var out = [], n = 0;
    if (!active) return out;
    if (av) {
      var T = kind === 'audio' ? 'AUDIO' : 'TEXT', cur = -1;
      try {
        (av.getCurrentStreamInfo() || []).forEach(function (t) { if (t.type === T) cur = Number(t.index); });
        (av.getTotalTrackInfo() || []).forEach(function (t) {
          if (t.type !== T) return;
          var x = parse(t.extra_info);
          n++;
          out.push({ id: Number(t.index), label: trackLabel(x, kind, n), selected: kind === 'audio' ? Number(t.index) === cur : (subsOn && Number(t.index) === cur),
            unsupported: kind === 'audio' && codecOk(x.fourCC || x.codec) === false });
        });
      } catch (e) { /* sin información de pistas */ }
      return out;
    }
    if (kind === 'audio' && tx) {
      tx.audio.forEach(function (t, k) {
        var parts = [langName(t.lang) || 'Pista ' + (k + 1)];
        var cn = codecName(t.codec); if (cn) parts.push(cn);
        if (t.channels) parts.push(t.channels === 'stereo' ? 'estéreo' : t.channels);
        out.push({ id: k, label: parts.join(' · '), selected: tx.a === k });
      });
      return out;
    }
    if (kind === 'audio' && engineKind === 'hls' && engine.audioTracks && engine.audioTracks.length) {
      engine.audioTracks.forEach(function (t, k) {
        var parts = [langName(t.lang) || t.name || 'Pista ' + (k + 1)];
        var cn = codecName(String(t.audioCodec || '').split('.')[0]); if (cn) parts.push(cn);
        var chn = channelsName(String(t.channels || '').split('/')[0]); if (chn) parts.push(chn);
        out.push({ id: k, label: parts.join(' · '), selected: engine.audioTrack === k });
      });
      return out;
    }
    if (kind === 'audio') {
      var at = video.audioTracks;
      if (at) for (var i = 0; i < at.length; i++) {
        out.push({ id: i, label: at[i].label || langName(at[i].language) || 'Pista ' + (i + 1), selected: !!at[i].enabled });
      }
    } else {
      var tt = video.textTracks;
      if (tt) for (var j = 0; j < tt.length; j++) {
        if (tt[j].kind !== 'subtitles' && tt[j].kind !== 'captions') continue;
        out.push({ id: j, label: tt[j].label || langName(tt[j].language) || 'Subtítulos ' + (j + 1), selected: tt[j].mode === 'showing' || j === cueSel });
      }
    }
    return out;
  }

  /** Diagnóstico: { tracks, decoding: true/false/null, muted }. */
  function audioState() {
    if (!active) return { tracks: 0, decoding: null, muted: false };
    if (av) {
      var n = 0;
      try { (av.getTotalTrackInfo() || []).forEach(function (t) { if (t.type === 'AUDIO') n++; }); } catch (e) { /* nada */ }
      return { tracks: n, decoding: null, muted: false };
    }
    var b = decodedBytes();
    return { tracks: video.audioTracks ? video.audioTracks.length : 0, trackApi: !!video.audioTracks,
      decoding: b === null || video.currentTime < 3 ? null : b > 0, muted: video.muted || video.volume === 0 };
  }

  /** 1 → mono, 2 → estéreo, 6 → 5.1, 8 → 7.1. */
  function channelsName(n) {
    n = Number(n) || 0;
    return n === 1 ? 'mono' : n === 2 ? 'estéreo' : n === 6 ? '5.1' : n === 8 ? '7.1' : n > 2 ? n + ' canales' : '';
  }

  function trackLabel(x, kind, n) {
    var parts = [];
    var lang = langName(x.language || x.track_lang || x.lang);
    parts.push(lang || (kind === 'audio' ? 'Pista ' : 'Subtítulos ') + n);
    if (kind === 'audio') {
      var c = codecName(x.fourCC || x.codec);
      if (c) parts.push(c);
      var ch = channelsName(x.channels);
      if (ch) parts.push(ch);
    }
    return parts.join(' · ');
  }

  /** Elige una pista. En subtítulos, id = null los desactiva. */
  function selectTrack(kind, id) {
    if (!active) return;
    if (av) {
      try {
        if (kind === 'audio') { av.setSelectTrack('AUDIO', id); return; }
        if (id == null) { subsOn = false; clearSub(); try { av.setSilentSubtitle(true); } catch (e1) { /* nada */ } return; }
        av.setSelectTrack('TEXT', id);
        av.setSilentSubtitle(false);
        subsOn = true;
      } catch (e) { /* la tele no lo permite con este archivo */ }
      return;
    }
    if (kind === 'audio' && tx) {
      if (id === tx.a) return;
      if (!tx.live) tx.offset = time() / 1000;
      tx.a = id;
      txLoad();
      return;
    }
    if (kind === 'audio' && engineKind === 'hls') { engine.audioTrack = id; return; }
    if (kind === 'audio') {
      // App de ordenador: cambiar de pista en el reproductor de Chromium congela la imagen; se hace
      // con el conversor, que abre la pista elegida desde el mismo minuto.
      if (DESK && !engine && txStart(video.currentTime || 0, id)) return;
      var at = video.audioTracks;
      if (at) for (var i = 0; i < at.length; i++) at[i].enabled = (i === id);
      // En los navegadores el vídeo se queda parado al cambiar de pista hasta que se mueve: un
      // salto en el mismo punto lo vuelve a sincronizar.
      try { var now = video.currentTime; if (!video.paused) { video.currentTime = now; video.play(); } } catch (e) { /* nada */ }
      silent.tried = [];
      watchSilence(false);
    } else {
      useCues(id);
    }
  }

  // ---------------------------------------------------------------- subtítulos del archivo (navegador)
  // El navegador los pinta él mismo encima del vídeo, pero el vídeo está dentro del lienzo escalado
  // (iPad, Mac…) y Safari los colocaba en una esquina y cortados. Se piden «ocultos» y la app los
  // pinta en #subs, como en la tele.
  var cueSel = -1, cueTrack = null, cueBusy = false;
  function onCue() {
    var el = document.getElementById('subs');
    if (!el || !cueTrack) return;
    var cues = cueTrack.activeCues, txt = [];
    if (cues) for (var i = 0; i < cues.length; i++) txt.push(String(cues[i].text || '').replace(/<[^>]+>/g, ''));
    el.textContent = txt.join('\n');
    el.classList.toggle('hidden', !el.textContent);
  }
  function useCues(id) {
    var tt = video && video.textTracks;
    // En la tele (LG) se quedan como siempre: el vídeo no está escalado y los pinta bien.
    if (!Platform.isBrowser) { if (tt) for (var k = 0; k < tt.length; k++) tt[k].mode = (k === id) ? 'showing' : 'disabled'; return; }
    if (cueTrack) { cueTrack.removeEventListener('cuechange', onCue); cueTrack = null; }
    cueSel = -1;
    cueBusy = true;
    if (tt) for (var j = 0; j < tt.length; j++) tt[j].mode = (j === id) ? 'hidden' : 'disabled';
    cueBusy = false;
    if (tt && id >= 0 && tt[id]) { cueSel = id; cueTrack = tt[id]; cueTrack.addEventListener('cuechange', onCue); onCue(); }
    else { var el = document.getElementById('subs'); if (el && !subsOn) el.classList.add('hidden'); }
  }
  /** Si el navegador activa solo unos subtítulos (preferencias del sistema), se pasan a #subs. */
  function watchCues() {
    var tt = video && video.textTracks;
    if (!tt || !tt.addEventListener) return;
    tt.addEventListener('change', function () {
      if (cueBusy || av) return;
      for (var j = 0; j < tt.length; j++) if (tt[j].mode === 'showing') { useCues(j); return; }
    });
  }

  function seekTo(ms) {
    if (!active) return;
    if (av) { try { av.seekTo(Math.max(0, ms)); } catch (e) { /* fuera de rango */ } }
    else if (tx && !tx.live) {
      tx.offset = Math.max(0, Math.min(ms, tx.dur ? tx.dur - 3000 : ms) / 1000);
      txLoad();
    }
    else video.currentTime = Math.max(0, ms / 1000);
  }

  // Samsung: pausar al salir de la app y seguir al volver.
  document.addEventListener('visibilitychange', function () {
    if (!active || Platform.isBrowser) return; // en el PC sigue sonando al cambiar de pestaña
    if (document.hidden) pause(); else play();
  });

  // ---------------------------------------------------------------- formato de imagen
  // Ajustar (barras negras si hace falta), Rellenar (recorta los bordes) o Estirar.
  // Samsung (AVPlay) solo sabe ajustar o estirar.
  var format = null;
  function formats() { return av ? ['contain', 'fill'] : ['contain', 'cover', 'fill']; }
  function applyFormat() {
    if (format === null) { try { format = Store.get('vformat', 'contain') || 'contain'; } catch (e) { format = 'contain'; } }
    if (formats().indexOf(format) < 0) format = 'contain';
    if (av) {
      try { av.setDisplayMethod(format === 'fill' ? 'PLAYER_DISPLAY_MODE_FULL_SCREEN' : 'PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) { /* nada */ }
    } else if (video) {
      // En la vista previa de la guía siempre ajustado.
      video.style.objectFit = win ? 'contain' : format;
    }
  }
  /** Pasa al siguiente formato y devuelve su nombre. */
  function nextFormat() {
    applyFormat();
    var list = formats();
    format = list[(list.indexOf(format) + 1) % list.length];
    try { Store.set('vformat', format); } catch (e) { /* nada */ }
    applyFormat();
    return { contain: 'Ajustar', cover: 'Rellenar (recorta los bordes)', fill: 'Estirar' }[format];
  }

  return { refit: refit, nextFormat: nextFormat, applyFormat: applyFormat, init: init, open: open, stop: stop, toggle: toggle, play: play, pause: pause, isPlaying: isPlaying,
    time: time, duration: duration, seekBy: seekBy, seekTo: seekTo, setWindow: setWindow, url: url, tracks: tracks, selectTrack: selectTrack,
    langName: langName, codecName: codecName, audioState: audioState, codecOk: codecOk, on: on, native: !!av,
    // App de ordenador: reabrir lo que suena por el conversor (audio Dolby, MKV).
    canConvert: !!DESK, converting: function () { return !!tx; },
    convert: function () { return txStart(active ? (video.currentTime || pendingSeek / 1000) : 0); } };
})();
