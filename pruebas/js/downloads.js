/*
 * Descargar películas y episodios, con progreso y una zona «Descargas» para verlos sin internet.
 *   · Ordenador (Mac / Windows): a la carpeta Descargas/IxTV (lo hace la app de escritorio).
 *   · Navegador (web, iPad, iPhone): dentro del navegador (almacenamiento privado de la web, OPFS),
 *     por el proxy de vídeo y en un hilo aparte; se puede reanudar y «Guardar en el equipo».
 *     Si el navegador no tiene ese almacenamiento, el archivo lo baja el navegador como siempre.
 *   · Teles Samsung / LG: no dejan guardar archivos; el botón no aparece.
 * Común a la app de las teles/web/ordenador y a la del iPhone.
 */
var Downloads = (function () {
  'use strict';
  var D = window.IxDesktop && window.IxDesktop.dl ? window.IxDesktop : null;
  var W = !D && window.Platform && Platform.isBrowser !== false ? webEngine() : null;
  if (W) D = W;
  var list = [], listeners = [], loaded = null;

  function mode() {
    if (W) return 'web';
    if (D) return 'desktop';
    if (window.Platform && !Platform.isBrowser) return '';
    return 'browser';
  }
  function available() { return !!mode(); }
  /** Con lista de descargas y progreso dentro de la app (ordenador y navegadores modernos). */
  function managed() { return !!D; }

  function ext(item) {
    var e = String(item.ext || item.container_extension || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    return e || 'mp4';
  }
  function two(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }
  /** Nombre del archivo: «Película (2024).mp4» o «Serie T01E02 Título.mkv». */
  function fileName(item) {
    var t = Titles.clean(item.name || '');
    if (item.type === 'episode') {
      var s = item.season || item._season || '', n = item.num || item.episode_num || '';
      t = Titles.clean(item.seriesName || '') + (s || n ? ' T' + two(s) + 'E' + two(n) : '') + (t && t !== Titles.clean(item.seriesName || '') ? ' ' + t : '');
    }
    return t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.' + ext(item);
  }
  function key(item) { return item.type + ':' + item.id; }

  function emit(d) {
    var i = -1;
    for (var k = 0; k < list.length; k++) if (list[k].id === d.id) { i = k; break; }
    var gone = d.state === 'cancelled';
    if (i >= 0) { if (gone) list.splice(i, 1); else list[i] = d; } else if (!gone) list.unshift(d);
    listeners.forEach(function (f) { try { f(d, list); } catch (e) { /* nada */ } });
  }
  if (D) D.dl.onUpdate(emit);

  /** Lista de descargas (solo ordenador). */
  function all() {
    if (!D) return Promise.resolve([]);
    if (!loaded) loaded = D.dl.list().then(function (l) { list = l || []; return list; }, function () { return []; });
    return loaded.then(function () { return list; });
  }
  function onChange(f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; }
  function find(item) {
    var k = key(item);
    for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i];
    return null;
  }

  /** Descarga [item] (película o episodio). Devuelve una promesa con un texto para avisar. */
  function start(item) {
    var url = Api.streamUrl(item, false);
    if (!url) return Promise.reject(new Error('Sin dirección'));
    var name = fileName(item);
    if (D) {
      return all().then(function () {
        return D.dl.start({
          url: W ? Api.downloadUrl(item, '').replace(/&dl=[^&]*$/, '') : url, name: name, key: key(item),
          meta: { type: item.type, itemId: item.id, title: Titles.clean(item.name), seriesName: item.seriesName || '', seriesId: item.seriesId || '',
            season: item.season || '', num: item.num || '', icon: item.icon || '', backdrop: item.tmdbBackdrop || item.backdrop || '', ext: ext(item) }
        });
      }).then(function (d) {
        if (d) emit(d);
        return d && d.state === 'completed' ? 'Ya estaba descargado' : 'Descargando «' + name + '»: síguelo en Descargas';
      });
    }
    // Navegador: se abre el vídeo y el navegador lo guarda (o lo enseña, y se guarda desde su menú).
    // Por el proxy con ?dl=: responde «adjunto», así el navegador lo guarda sin abrir otra pestaña.
    var a = document.createElement('a');
    a.href = Api.downloadUrl(item, name) || url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
    return Promise.resolve(ios ? 'Descargando «' + name + '»: lo encontrarás en la app Archivos → Descargas'
      : 'Descargando «' + name + '»: síguelo en las descargas del navegador');
  }
  /** Varias (una temporada). Solo en el ordenador: el navegador bloquea abrir muchas a la vez. */
  function startMany(items) {
    if (!D) return Promise.reject(new Error('Este navegador no permite descargar varias a la vez'));
    var n = 0;
    return items.reduce(function (p, it) { return p.then(function () { return start(it).then(function () { n++; }, function () { /* sigue */ }); }); }, Promise.resolve())
      .then(function () { return n + (n === 1 ? ' episodio' : ' episodios') + ' a descargar: síguelos en Descargas'; });
  }

  /** Para ver una descarga (ordenador): el mismo título con la dirección del archivo guardado. */
  function playable(d) {
    var m = d.meta || {};
    return { type: m.type === 'episode' ? 'episode' : 'movie', id: m.itemId || d.id, name: m.title || d.name, seriesName: m.seriesName || '',
      seriesId: m.seriesId || '', season: m.season, num: m.num, icon: m.icon, backdrop: m.backdrop, ext: m.ext,
      url: W ? W.fileUrl(d.id) : 'http://127.0.0.1:' + (D.filePort || D.port) + '/f?k=' + encodeURIComponent(D.key) + '&id=' + encodeURIComponent(d.id), _download: d.id };
  }
  function cancel(d) { return D ? D.dl.cancel(d.id).then(function () { emit({ id: d.id, state: 'cancelled' }); }) : Promise.resolve(); }
  function remove(d) { return D ? D.dl.remove(d.id).then(function () { emit({ id: d.id, state: 'cancelled' }); }) : Promise.resolve(); }
  function showFile(d) { if (D) D.dl.show(d.id); }
  function pause(d) { if (W) W.dl.pause(d.id); }
  function resume(d) { if (W) W.dl.resume(d.id); }
  function folder() { if (D) D.dl.folder(); }
  function sizeText(b) {
    b = Number(b) || 0;
    if (b >= 1073741824) return (b / 1073741824).toFixed(1).replace('.', ',') + ' GB';
    return Math.max(1, Math.round(b / 1048576)) + ' MB';
  }
  function stateText(d) {
    var pct = d.total ? Math.floor(d.received / d.total * 100) : 0;
    switch (d.state) {
      case 'completed': return 'Descargada · ' + sizeText(d.total || d.received);
      case 'progressing': return 'Descargando · ' + (d.total ? pct + ' % de ' + sizeText(d.total) : sizeText(d.received));
      case 'queued': return 'Empezando…';
      case 'paused': return 'En pausa · ' + pct + ' %';
      case 'missing': return W ? 'El navegador borró el archivo (poco espacio)' : 'El archivo ya no está en la carpeta';
      default: return 'Interrumpida · ' + pct + ' % (pulsa para reintentar)';
    }
  }


  // ================================================================ motor del navegador (OPFS)

  /** Hilo aparte que baja por trozos y escribe en el almacenamiento privado (se puede reanudar). */
  var WORKER = [
    "var jobs={};",
    "function dir(){return navigator.storage.getDirectory().then(function(r){return r.getDirectoryHandle('ixtv-dl',{create:true});});}",
    "onmessage=function(e){var m=e.data;",
    " if(m.cmd==='start')run(m);",
    " else if(m.cmd==='cancel'){var j=jobs[m.id];if(j)j.ctl.abort();}",
    " else if(m.cmd==='remove'){var j2=jobs[m.id];if(j2)j2.ctl.abort();setTimeout(function(){dir().then(function(d){return d.removeEntry(m.id);}).catch(function(){}).then(function(){postMessage({id:m.id,type:'removed'});});},300);}",
    "};",
    "async function run(m){var ctl=new AbortController(),h=null;jobs[m.id]={ctl:ctl};",
    " try{var d=await dir();var fh=await d.getFileHandle(m.id,{create:true});h=await fh.createSyncAccessHandle();",
    "  var pos=m.resume?h.getSize():0;if(!pos)h.truncate(0);",
    "  var r=await fetch(m.url,{headers:pos?{Range:'bytes='+pos+'-'}:{},signal:ctl.signal});",
    "  if(!r.ok)throw new Error('El proveedor respondió '+r.status);",
    "  if(pos&&r.status!==206){h.truncate(0);pos=0;}",
    "  var total=0,cr=r.headers.get('content-range'),cl=Number(r.headers.get('content-length'))||0,mm=cr&&/\\/(\\d+)/.exec(cr);",
    "  total=mm?Number(mm[1]):(cl?pos+cl:0);",
    "  var rd=r.body.getReader(),last=0;postMessage({id:m.id,type:'progress',received:pos,total:total});",
    "  for(;;){var x=await rd.read();if(x.done)break;h.write(x.value,{at:pos});pos+=x.value.byteLength;",
    "   var now=Date.now();if(now-last>700){last=now;h.flush();postMessage({id:m.id,type:'progress',received:pos,total:total});}}",
    "  h.flush();h.close();h=null;",
    "  if(total&&pos<total)throw new Error('Se cortó la conexión');",
    "  postMessage({id:m.id,type:'done',received:pos,total:total||pos});",
    " }catch(err){if(h){try{h.flush();h.close();}catch(x){}}",
    "  postMessage({id:m.id,type:ctl.signal.aborted?'aborted':'error',error:String(err&&err.message||err)});}",
    " delete jobs[m.id];}"
  ].join('\n');

  function webEngine() {
    try {
      // Almacenamiento privado (OPFS): Chrome/Edge 102+, Safari 15.2+ (iPhone/iPad), Firefox 111+.
      if (!(navigator.storage && navigator.storage.getDirectory && window.Worker && window.Blob && window.isSecureContext !== false)) return null;
    } catch (e) { return null; }
    var KEY = 'webdl', MAX = 2;
    var recs = null, worker = null, cbs = [], urls = {}, booted = null;
    function save() { Store.set(KEY, recs); }
    function tell(d) { cbs.forEach(function (f) { try { f(d); } catch (e) { /* nada */ } }); }
    function get(id) { for (var i = 0; i < recs.length; i++) if (recs[i].id === id) return recs[i]; return null; }
    function dirH() { return navigator.storage.getDirectory().then(function (r) { return r.getDirectoryHandle('ixtv-dl', { create: true }); }); }
    function fileOf(id) { return dirH().then(function (d) { return d.getFileHandle(id); }).then(function (fh) { return fh.getFile(); }); }
    function prepare(d) {
      if (d.state !== 'completed' || urls[d.id]) return Promise.resolve();
      return fileOf(d.id).then(function (f) { urls[d.id] = URL.createObjectURL(f); }, function () { d.state = 'missing'; save(); tell(d); });
    }
    function w() {
      if (worker) return worker;
      worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
      worker.onmessage = function (e) {
        var m = e.data, d = get(m.id);
        if (m.type === 'removed') return;
        if (!d) return;
        if (m.type === 'progress') { d.state = 'progressing'; d.received = m.received; if (m.total) d.total = m.total; }
        else if (m.type === 'done') { d.state = 'completed'; d.received = m.received; d.total = m.total; prepare(d).then(function () { tell(d); }); }
        else if (m.type === 'aborted') { if (d.state !== 'cancelled') d.state = 'paused'; }
        else if (m.type === 'error') { d.state = 'interrupted'; d.error = m.error; }
        // Cada medio segundo se guarda (para reanudar si se cierra la pestaña).
        if (m.type !== 'progress' || !d._saved || Date.now() - d._saved > 3000) { d._saved = Date.now(); save(); }
        if (m.type !== 'done') tell(d);
        if (m.type !== 'progress') pump();
      };
      return worker;
    }
    function running() { return recs.filter(function (d) { return d.state === 'progressing'; }).length; }
    /** Arranca las que esperan (como mucho 2 a la vez). */
    function pump() {
      recs.filter(function (d) { return d.state === 'queued'; }).forEach(function (d) {
        if (running() >= MAX) return;
        d.state = 'progressing'; save(); tell(d);
        w().postMessage({ cmd: 'start', id: d.id, url: d.url, resume: d.received > 0 });
      });
    }
    function boot() {
      if (booted) return booted;
      recs = (Store.get(KEY, []) || []).map(function (d) { delete d._saved; return d; });
      // Lo que se estaba bajando al cerrar la pestaña sigue solo (desde donde se quedó).
      recs.forEach(function (d) { if (d.state === 'progressing') d.state = 'queued'; });
      save();
      booted = Promise.all(recs.map(prepare)).then(function () {
        try { if (navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* nada */ }
        pump();
        return recs.slice();
      });
      return booted;
    }
    return {
      fileUrl: function (id) { return urls[id] || ''; },
      dl: {
        list: function () { return boot().then(function () { return recs.slice(); }); },
        onUpdate: function (f) { cbs.push(f); },
        start: function (o) {
          return boot().then(function () {
            var d = null;
            recs.forEach(function (x) { if (x.key === o.key) d = x; });
            if (d && (d.state === 'completed' || d.state === 'progressing' || d.state === 'queued')) return d;
            var need = 0;
            return (navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve(null)).then(function (est) {
              if (est && est.quota && est.quota - est.usage < 300 * 1048576) throw new Error('No queda espacio para descargas en este navegador');
              if (!d) { d = { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), key: o.key, name: o.name, url: o.url, meta: o.meta, at: Date.now(), received: 0, total: 0 }; recs.unshift(d); }
              d.url = o.url; d.state = 'queued'; delete d.error;
              save(); tell(d); pump();
              return d;
            });
          });
        },
        cancel: function (id) {
          var d = get(id);
          if (d) { d.state = 'cancelled'; recs = recs.filter(function (x) { return x.id !== id; }); save(); }
          w().postMessage({ cmd: 'remove', id: id });
          setTimeout(pump, 400);
          return Promise.resolve();
        },
        remove: function (id) {
          if (urls[id]) { try { URL.revokeObjectURL(urls[id]); } catch (e) { /* nada */ } delete urls[id]; }
          return this.cancel(id);
        },
        pause: function (id) { var d = get(id); if (d && d.state === 'progressing') { d.state = 'paused'; save(); tell(d); w().postMessage({ cmd: 'cancel', id: id }); } else if (d && d.state === 'queued') { d.state = 'paused'; save(); tell(d); } },
        resume: function (id) { var d = get(id); if (d && d.state !== 'completed') { d.state = 'queued'; save(); tell(d); pump(); } },
        /** «Guardar en el equipo»: el archivo sale del navegador a la carpeta de descargas (iPhone: Archivos). */
        show: function (id) {
          var d = get(id);
          if (!d) return;
          fileOf(id).then(function (f) {
            var a = document.createElement('a');
            a.href = urls[id] || URL.createObjectURL(f); a.download = d.name;
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
          });
        },
        folder: function () { /* el navegador no tiene carpeta propia */ }
      }
    };
  }

  /** Cuántas se están bajando ahora. */
  function active() { return list.filter(function (d) { return d.state === 'progressing' || d.state === 'queued' || d.state === 'paused'; }).length; }
  /** Porcentaje de lo que se está bajando (todas juntas), o -1 si no hay nada. */
  function percent() {
    var a = list.filter(function (d) { return d.state === 'progressing' || d.state === 'queued'; });
    if (!a.length) return -1;
    var got = 0, tot = 0;
    a.forEach(function (d) { got += Number(d.received) || 0; tot += Number(d.total) || 0; });
    return tot ? Math.min(99, Math.floor(got / tot * 100)) : 0;
  }
  /** Texto del aviso arriba: «37 %» (una o varias bajando). */
  function badgeText() { var p = percent(); return p < 0 ? '' : p + '%'; }

  return { count: function () { return list.length; }, active: active, percent: percent, badgeText: badgeText, managed: managed, isWeb: function () { return !!W; },
    mode: mode, available: available, start: start, startMany: startMany, all: all, onChange: onChange, find: find,
    playable: playable, cancel: cancel, pause: pause, resume: resume, remove: remove, showFile: showFile, folder: folder, stateText: stateText, fileName: fileName };
})();
