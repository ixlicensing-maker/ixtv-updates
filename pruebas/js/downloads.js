/*
 * Descargar películas y episodios.
 *   · Ordenador (Mac / Windows): a la carpeta Descargas/IxTV, con progreso, y se ven desde la app
 *     sin internet (sección «Descargas»).
 *   · Navegador (web, iPad, iPhone): el navegador descarga el archivo (en iPhone/iPad va a la app
 *     Archivos). No se ven dentro de IxTV.
 *   · Teles Samsung / LG: no dejan guardar archivos; el botón no aparece.
 * Común a la app de las teles/web/ordenador y a la del iPhone.
 */
var Downloads = (function () {
  'use strict';
  var D = window.IxDesktop && window.IxDesktop.dl ? window.IxDesktop : null;
  var list = [], listeners = [], loaded = null;

  function mode() {
    if (D) return 'desktop';
    if (window.Platform && !Platform.isBrowser) return '';
    return 'browser';
  }
  function available() { return !!mode(); }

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
        return d && d.state === 'completed' ? 'Ya estaba descargado' : 'Descargando «' + name + '»: síguelo con el botón de descargas de arriba';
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
    if (!D) return Promise.reject(new Error('Solo en la app de ordenador'));
    var n = 0;
    return items.reduce(function (p, it) { return p.then(function () { return start(it).then(function () { n++; }, function () { /* sigue */ }); }); }, Promise.resolve())
      .then(function () { return n + (n === 1 ? ' episodio' : ' episodios') + ' a descargar: síguelos con el botón de descargas de arriba'; });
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

  return { count: function () { return list.length; }, active: active, mode: mode, available: available, start: start, startMany: startMany, all: all, onChange: onChange, find: find,
    playable: playable, cancel: cancel, remove: remove, showFile: showFile, folder: folder, stateText: stateText, fileName: fileName };
})();
