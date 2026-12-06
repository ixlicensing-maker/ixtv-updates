/*
 * Descargar películas y episodios, con progreso y una zona «Descargas» para verlos sin internet.
 * Solo en la app de ordenador (Mac / Windows): a la carpeta Descargas/IxTV, directo del proveedor.
 * En la web, el iPhone y las teles no hay descargas (en la web pasarían por nuestro proxy de vídeo).
 * Android tiene las suyas (DownloadManager).
 */
var Downloads = (function () {
  'use strict';
  var D = window.IxDesktop && window.IxDesktop.dl ? window.IxDesktop : null;
  var W = null;
  // Limpieza: descargas de la versión de pruebas que las guardaba en el navegador.
  try {
    if (!D && Store.get('webdl', null)) {
      Store.set('webdl', null);
      if (navigator.storage && navigator.storage.getDirectory) navigator.storage.getDirectory().then(function (r) { return r.removeEntry('ixtv-dl', { recursive: true }); }).catch(function () { /* nada */ });
    }
  } catch (e) { /* nada */ }
  var list = [], listeners = [], loaded = null;

  function mode() {
    return D ? 'desktop' : '';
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
          url: url, name: name, key: key(item),
          meta: { type: item.type, itemId: item.id, title: Titles.clean(item.name), seriesName: item.seriesName || '', seriesId: item.seriesId || '',
            season: item.season || '', num: item.num || '', icon: item.icon || '', backdrop: item.tmdbBackdrop || item.backdrop || '', ext: ext(item) }
        });
      }).then(function (d) {
        if (d) emit(d);
        return d && d.state === 'completed' ? 'Ya estaba descargado' : 'Descargando «' + name + '»: síguelo en Descargas';
      });
    }
    return Promise.reject(new Error('Las descargas están en la app de ordenador y en Android'));
  }
  /** Varias (una temporada). Solo en el ordenador: el navegador bloquea abrir muchas a la vez. */
  function startMany(items) {
    if (!D) return Promise.reject(new Error('Solo en la app de ordenador'));
    var n = 0;
    return items.reduce(function (p, it) { return p.then(function () { return start(it).then(function () { n++; }, function () { /* sigue */ }); }); }, Promise.resolve())
      .then(function () { return n + (n === 1 ? ' episodio' : ' episodios') + ' a descargar: síguelos en Descargas'; });
  }

  /** Para ver una descarga (ordenador): el mismo título con la dirección del archivo guardado. */
  function playable(d) {
    var m = d.meta || {};
    return { type: m.type === 'episode' ? 'episode' : 'movie', id: m.itemId || d.id, name: m.title || d.name, seriesName: m.seriesName || '',
      seriesId: m.seriesId || '', season: m.season, num: m.num, icon: m.icon, backdrop: m.backdrop, ext: m.ext,
      url: 'http://127.0.0.1:' + (D.filePort || D.port) + '/f?k=' + encodeURIComponent(D.key) + '&id=' + encodeURIComponent(d.id), _download: d.id };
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
      case 'missing': return 'El archivo ya no está en la carpeta';
      default: return 'Interrumpida · ' + pct + ' % (pulsa para reintentar)';
    }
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
