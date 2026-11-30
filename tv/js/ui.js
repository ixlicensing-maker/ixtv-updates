/* Piezas de la interfaz: tarjetas, filas que se cargan al acercarse, avisos y diálogos. */
var UI = (function () {
  'use strict';
  var esc = Titles.esc;

  function h(html) {
    var d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstChild;
  }

  /** Acción al pulsar OK (y opcionalmente al mantenerlo pulsado). */
  function act(el, fn, longFn) { el._action = fn; if (longFn) el._long = longFn; return el; }

  // ---------------------------------------------------------------- tarjetas

  function poster(item, onClick, onLong) {
    var title = Titles.clean(item.name);
    var fav = Store.isFav(item.type, item.id);
    var el = h('<div class="poster focusable" data-key="' + item.type + ':' + item.id + '">' +
      '<div class="img"><div class="initials">' + esc(Titles.initials(item.name)) + '</div>' +
      (fav ? '<div class="fav-badge">★</div>' : '') + '</div>' +
      '<div class="name">' + esc(title) + '</div></div>');
    if (item.icon) lazyBg(el.querySelector('.img'), item.icon);
    return act(el, onClick, onLong);
  }

  function channel(item, onClick, onLong) {
    var name = Titles.clean(item.name);
    var color = Titles.accent(name);
    var el = h('<div class="channel focusable" data-key="live:' + item.id + '">' +
      '<div class="logo-box" data-style="background:linear-gradient(160deg,' + color + '55,#121A27 75%)">' +
      (item.icon ? '' : '<div class="txt">' + esc(name) + '</div>') + '</div>' +
      '<div class="name">' + esc(name) + '</div>' +
      '<div class="now">' + (Store.isFav('live', item.id) ? '★ Favorito' : '&nbsp;') + '</div></div>');
    if (item.icon) {
      var img = document.createElement('img');
      img.onerror = function () { img.remove(); el.querySelector('.logo-box').appendChild(h('<div class="txt">' + esc(name) + '</div>')); };
      img.setAttribute('data-src', item.icon);
      el.querySelector('.logo-box').appendChild(img);
    }
    return act(el, onClick, onLong);
  }

  /** Las imágenes se piden al hacerse visibles (menos memoria y menos peticiones). */
  function lazyBg(el, url) { el.setAttribute('data-bg', url); }

  function loadImages(container) {
    var list = container.querySelectorAll('[data-bg]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (!nearViewport(el)) continue;
      el.style.backgroundImage = 'url("' + el.getAttribute('data-bg').replace(/"/g, '%22') + '")';
      el.removeAttribute('data-bg');
      var ini = el.querySelector('.initials'); if (ini) ini.style.display = 'none';
    }
    var imgs = container.querySelectorAll('img[data-src]');
    for (var j = 0; j < imgs.length; j++) {
      if (!nearViewport(imgs[j])) continue;
      imgs[j].src = imgs[j].getAttribute('data-src');
      imgs[j].removeAttribute('data-src');
    }
  }

  function nearViewport(el) {
    var r = el.getBoundingClientRect(), root = document.getElementById('root').getBoundingClientRect();
    var scale = root.width / 1920 || 1;
    var top = (r.top - root.top) / scale, left = (r.left - root.left) / scale;
    return top < 1080 + 600 && top + r.height / scale > -600 && left < 1920 + 900 && left + r.width / scale > -400;
  }

  // ---------------------------------------------------------------- filas

  /**
   * Fila con título y elementos que se cargan cuando la fila se acerca a la pantalla.
   * [load] devuelve una promesa con la lista; [make] crea la tarjeta de cada elemento.
   */
  function row(title, count, load, make, wide) {
    var el = h('<section class="row nav-block"><div class="row-title">' + esc(title) +
      (count ? '<span>' + count + '</span>' : '') + '</div>' +
      '<div class="row-items hscroll' + (wide ? ' wide' : '') + '"><div class="placeholder"></div><div class="placeholder"></div><div class="placeholder"></div><div class="placeholder"></div></div></section>');
    var items = el.querySelector('.row-items');
    var data = null, shown = 0, PAGE = 40;
    el._load = function () {
      if (el._loading) return;
      el._loading = true;
      load().then(function (list) {
        data = list || [];
        items.innerHTML = '';
        if (!data.length) { el.parentNode && el.parentNode.removeChild(el); return; }
        var t = el.querySelector('.row-title span'); if (t && !count) t.textContent = data.length;
        more();
        loadImages(items);
      }, function () {
        items.innerHTML = '<div class="row-title" data-style="font-size:24px;color:#95A3B5;margin:0">No se pudo cargar esta fila</div>';
      });
    };
    function more() {
      var end = Math.min(data.length, shown + PAGE);
      for (var i = shown; i < end; i++) items.appendChild(make(data[i], i, data));
      shown = end;
    }
    // Al acercarse al final de la fila se añaden más tarjetas.
    items.addEventListener('navfocus', function (e) {
      var kids = items.children, idx = Array.prototype.indexOf.call(kids, e.target);
      if (data && idx > shown - 8 && shown < data.length) more();
      loadImages(items);
    });
    return el;
  }

  /** Carga las filas cercanas a la vista (al abrir la pantalla y al desplazarse). */
  function watchRows(page) {
    function check() {
      var rows = page.querySelectorAll('.row');
      var limit = page.scrollTop + page.clientHeight + 900;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!r._loading && r._load && r.offsetTop < limit) r._load();
      }
      loadImages(page);
    }
    page._onscroll = function () { setTimeout(check, 30); };
    setTimeout(check, 0);
  }

  // ---------------------------------------------------------------- avisos

  var toastTimer = null;
  function toast(text, ms) {
    var t = document.getElementById('toast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, ms || 3500);
  }

  function spinner(on) { document.getElementById('spinner').classList.toggle('hidden', !on); }

  /** Diálogo con opciones. options: [{label, action}] */
  function choose(title, options, note) {
    var m = document.getElementById('modal');
    var before = Nav.current();
    m.innerHTML = '';
    var box = h('<div class="box"><h3>' + esc(title) + '</h3>' + (note ? '<p class="note">' + esc(note) + '</p>' : '') + '</div>');
    function close() { m.classList.add('hidden'); m.innerHTML = ''; Nav.popScope(before); }
    options.concat([{ label: 'Cancelar', action: function () {} }]).forEach(function (o) {
      var opt = h('<div class="opt focusable">' + esc(o.label) + '</div>');
      act(opt, function () { close(); o.action(); });
      box.appendChild(opt);
    });
    m.appendChild(box);
    m.classList.remove('hidden');
    m._close = close;
    Nav.pushScope(box);
  }
  function modalOpen() { return !document.getElementById('modal').classList.contains('hidden'); }
  function closeModal() { var m = document.getElementById('modal'); if (m._close) m._close(); }

  return { h: h, act: act, poster: poster, channel: channel, row: row, watchRows: watchRows, loadImages: loadImages,
    lazyBg: lazyBg, toast: toast, spinner: spinner, choose: choose, modalOpen: modalOpen, closeModal: closeModal };
})();
