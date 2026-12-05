/*
 * Sonido Dolby en el navegador (EN PRUEBAS) · iPad, iPhone y navegadores que se quedan sin audio.
 *
 * Algunos archivos traen el audio en Dolby Digital Plus (E-AC-3) y el navegador muestra la imagen
 * pero quita el sonido. Aquí se lee solo la pista de audio del mismo archivo, se descodifica con
 * un descodificador propio (Mediabunny + @mediabunny/ac3, FFmpeg compilado a WebAssembly) y se
 * reproduce con Web Audio, siguiendo el reloj del vídeo (que se sigue viendo con el reproductor
 * normal, sin sonido).
 *
 * Las librerías se descargan solo la primera vez que hace falta (desde cdn.jsdelivr.net).
 * Requisito: el servidor del proveedor tiene que dejar leer el archivo desde la web (CORS); si no
 * lo deja, se avisa con un mensaje claro.
 *
 *   Dolby.start(video, url)  → Promise (rechaza con un texto para el usuario)
 *   Dolby.stop()
 *   Dolby.active()
 */
var Dolby = (function () {
  'use strict';
  // Primero la copia de la propia web (lib/dolby, ./descargar_dolby.sh); si no está, la del CDN.
  var me = document.currentScript || document.querySelector('script[src*="js/dolby.js"]');
  var LOCAL = me && me.src ? me.src.replace(/js\/dolby\.js.*$/, 'lib/dolby/') : 'lib/dolby/';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var LIBS = [
    ['Mediabunny', [LOCAL + 'mediabunny.min.js', LOCAL + 'mediabunny.min.cjs', CDN + 'mediabunny@1/dist/bundles/mediabunny.min.cjs']],
    ['MediabunnyAc3', [LOCAL + 'mediabunny-ac3.min.js', CDN + '@mediabunny/ac3@1/dist/bundles/mediabunny-ac3.min.js']]
  ];
  var libsP = null, registered = false;
  var S = null;                        // sesión actual
  var AHEAD = 4;                       // segundos de audio preparados por delante del vídeo

  function script(urls) {
    return new Promise(function (resolve, reject) {
      var i = 0;
      (function next() {
        if (i >= urls.length) { reject(new Error('lib')); return; }
        var s = document.createElement('script');
        s.src = urls[i++];
        s.onload = function () { resolve(); };
        s.onerror = function () { if (s.parentNode) s.parentNode.removeChild(s); next(); };
        document.head.appendChild(s);
      })();
    });
  }
  function libs() {
    if (libsP) return libsP;
    libsP = LIBS.reduce(function (p, l) {
      return p.then(function () { return window[l[0]] ? null : script(l[1]); });
    }, Promise.resolve()).then(function () {
      if (!window.Mediabunny || !window.MediabunnyAc3) throw new Error('lib');
      if (!registered) { window.MediabunnyAc3.registerAc3Decoder(); registered = true; }
      return window.Mediabunny;
    });
    libsP.catch(function () { libsP = null; });
    return libsP;
  }

  function reason(e) {
    var m = String((e && (e.message || e)) || '');
    if (m === 'lib') return 'no se pudo descargar el descodificador (¿sin internet?)';
    if (m === 'notrack') return 'no se encontró la pista de audio en el archivo';
    if (m === 'nodecode') return 'este formato de audio no se puede descodificar aquí';
    if (/load failed|failed to fetch|networkerror|cors|access control|type ?error/i.test(m))
      return 'el servidor del proveedor no deja leer el audio desde la web';
    return m.slice(0, 120) || 'error desconocido';
  }

  /** Empieza a sonar. Hay que llamarlo desde un toque/clic (el iPad solo deja sonar así). */
  function start(video, url) {
    stop();
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return Promise.reject('este navegador no tiene Web Audio');
    // El contexto se crea y se activa ya, dentro del toque (si no, el iPad lo deja mudo).
    var ctx = new Ctx();
    try { ctx.resume(); } catch (e) { /* nada */ }
    var gain = ctx.createGain();
    gain.connect(ctx.destination);
    var s = S = { video: video, url: url, ctx: ctx, gain: gain, nodes: [], gen: 0, offset: 0, it: null, timer: null, off: [] };
    return libs().then(function (MB) {
      if (S !== s) return;
      s.input = new MB.Input({ source: new MB.UrlSource(url), formats: MB.ALL_FORMATS });
      return s.input.getPrimaryAudioTrack().then(function (track) {
        if (!track) throw new Error('notrack');
        return track.canDecode().then(function (ok) {
          if (!ok) throw new Error('nodecode');
          if (S !== s) return;
          s.sink = new MB.AudioBufferSink(track);
          listen(s);
          if (!video.paused) restart(s);
        });
      });
    }).then(null, function (e) {
      if (S === s) stop();
      throw reason(e);
    });
  }

  function listen(s) {
    var v = s.video;
    var on = function (ev, fn) { v.addEventListener(ev, fn); s.off.push(function () { v.removeEventListener(ev, fn); }); };
    on('playing', function () { restart(s); });
    on('seeked', function () { if (!v.paused) restart(s); });
    on('pause', function () { halt(s); });
    on('waiting', function () { halt(s); });
    on('seeking', function () { halt(s); });
    on('volumechange', function () { s.gain.gain.value = v.muted ? 0 : 1; });
    // Comprobación del reloj: si el audio se separa del vídeo más de 0,2 s, se vuelve a encajar.
    s.timer = setInterval(function () {
      if (S !== s || v.paused || !s.it) return;
      var lat = Number(s.ctx.outputLatency || s.ctx.baseLatency || 0) || 0;
      var drift = (s.ctx.currentTime - s.offset - lat) - v.currentTime;
      if (Math.abs(drift) > 0.2) restart(s);
    }, 1000);
  }

  /** Corta lo programado (pausa, salto, espera de red). */
  function halt(s) {
    s.gen++;
    if (s.it && s.it.return) { try { s.it.return(); } catch (e) { /* nada */ } }
    s.it = null;
    s.nodes.forEach(function (n) { try { n.stop(); } catch (e) { /* ya terminó */ } });
    s.nodes = [];
    s.lastEnd = 0;
  }

  /** Vuelve a empezar el audio en el punto exacto del vídeo. */
  function restart(s) {
    if (S !== s || !s.sink) return;
    halt(s);
    s.restarts = (s.restarts || 0) + 1;
    var gen = s.gen, v = s.video, ctx = s.ctx;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { /* nada */ } }
    var at = v.currentTime;
    // Reloj: momento del audio = momento del vídeo + offset. Se adelanta lo que tarda el altavoz
    // (latencia de salida) para que el sonido llegue a la vez que la imagen. Lo que se descodifica
    // tarde se empieza por la mitad (no se retrasa).
    var lat = Number(ctx.outputLatency || ctx.baseLatency || 0) || 0;
    s.offset = ctx.currentTime - at - lat;
    var it = s.it = s.sink.buffers(Math.max(0, at - 0.1))[Symbol.asyncIterator]();
    (function pull() {
      if (S !== s || gen !== s.gen) return;
      // Ya hay bastante preparado: se espera un poco.
      if (s.lastEnd && s.lastEnd - (ctx.currentTime - s.offset) > AHEAD) { setTimeout(pull, 300); return; }
      it.next().then(function (r) {
        if (S !== s || gen !== s.gen || r.done) return;
        var b = r.value, when = s.offset + b.timestamp, now = ctx.currentTime, skip = 0;
        if (when + b.buffer.duration <= now) { pull(); return; }    // ya pasó
        if (when < now) { skip = now - when; when = now; }
        var n = ctx.createBufferSource();
        n.buffer = b.buffer;
        n.connect(s.gain);
        n.start(when, skip);
        s.nodes.push(n);
        n.onended = function () { var i = s.nodes.indexOf(n); if (i >= 0) s.nodes.splice(i, 1); };
        s.lastEnd = b.timestamp + b.buffer.duration;
        pull();
      }, function (e) {
        if (S === s && gen === s.gen && window.UI) UI.toast('Sonido Dolby: ' + reason(e), 6000);
      });
    })();
  }

  function stop() {
    var s = S;
    S = null;
    if (!s) return;
    halt(s);
    clearInterval(s.timer);
    s.off.forEach(function (f) { f(); });
    try { s.input && s.input.dispose && s.input.dispose(); } catch (e) { /* nada */ }
    try { s.ctx.close(); } catch (e) { /* nada */ }
  }

  /** ¿Deja el proveedor leer el archivo desde la web (CORS)? Pide 1 byte y corta. Promise<bool>. */
  function canRead(url) {
    if (!window.fetch) return Promise.resolve(false);
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return fetch(url, { headers: { Range: 'bytes=0-0' }, mode: 'cors', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(t);
      try { if (r.body && r.body.cancel) r.body.cancel(); } catch (e) { /* nada */ }
      return r.ok || r.status === 206;
    }, function () { clearTimeout(t); return false; });
  }

  /** Estado para pruebas y para el informe de errores. */
  function debug() {
    var s = S;
    if (!s) return null;
    return { state: s.ctx.state, nodes: s.nodes.length, video: s.video.currentTime, audio: s.ctx.currentTime - s.offset - (Number(s.ctx.outputLatency || s.ctx.baseLatency || 0) || 0), restarts: s.restarts || 0, ahead: s.lastEnd || 0 };
  }

  return { start: start, stop: stop, canRead: canRead, active: function () { return !!S; }, debug: debug };
})();
