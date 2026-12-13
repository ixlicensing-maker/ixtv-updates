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
    var rating = Number(item.rating) || 0, uhd = /(^|[^a-z0-9])(4k|uhd)([^a-z0-9]|$)/i.test(item.name || '');
    var langs = item._langs && item._versions && item._versions.length > 1 && item._langs.length ? item._langs : null;
    var el = h('<div class="poster focusable" data-key="' + item.type + ':' + item.id + '">' +
      '<div class="img"><div class="initials">' + esc(Titles.initials(item.name)) + '</div>' +
      (fav ? '<div class="fav-badge">★</div>' : '') +
      (rating > 0 && item.type !== 'episode' ? '<div class="pbadge rate">★ ' + rating.toFixed(1) + '</div>' : '') +
      (uhd && !langs ? '<div class="pbadge q">4K</div>' : '') +
      (langs ? '<div class="plangs">' + langs.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div>' : '') + '</div>' +
      '<div class="name">' + esc(title) + '</div></div>');
    el._item = item;
    if (item.icon) lazyBg(el.querySelector('.img'), item.icon);
    return act(el, onClick, onLong);
  }

  /**
   * Tarjeta horizontal (Estrenos, Continuar viendo): imagen 16:9 con el título encima.
   * opts: { badge, foot, left, progress (0–1), image }
   */
  function wide(item, opts, onClick, onLong) {
    opts = opts || {};
    // Varias versiones (idiomas, 4K): todas en la etiqueta.
    if (opts.badge && item._langs && item._versions && item._versions.length > 1 && item._langs.length) opts.tag = item._langs.join(' · ');
    var title = Titles.clean(item.seriesName ? item.seriesName + ' · ' + item.name : item.name);
    var el = h('<div class="wtile focusable" data-key="' + item.type + ':' + item.id + '"><div class="wimg"><div class="wshade"></div>' +
      (opts.badge ? '<div class="wbadges"><span class="new">' + esc(opts.badge) + '</span>' +
        (opts.tag ? '<span>' + esc(opts.tag) + '</span>' : '') + '</div>' : '') +
      (opts.foot ? '' : '<div class="wtitle">' + esc(title) + '</div>') +
      (opts.progress ? '<div class="wprog"><div data-style="width:' + Math.round(opts.progress * 100) + '%"></div></div>' : '') +
      '</div>' + (opts.foot ? '<div class="wfoot"><span class="t">' + esc(title) + '</span>' +
        (opts.left ? '<span class="l">' + esc(opts.left) + '</span>' : '') + '</div>' : '') + '</div>');
    el._item = item;
    var img = opts.image || item.tmdbBackdrop || item.backdrop || item.icon;
    if (img) lazyBg(el.querySelector('.wimg'), img);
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
  function lazyBg(el, url) { el.setAttribute('data-bg', window.Api && Api.webUrl ? Api.webUrl(url) : url); }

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
      imgs[j].src = (window.Api && Api.webUrl ? Api.webUrl(imgs[j].getAttribute('data-src')) : imgs[j].getAttribute('data-src'));
      imgs[j].removeAttribute('data-src');
    }
  }

  function nearViewport(el) {
    var r = el.getBoundingClientRect(), root = document.getElementById('root').getBoundingClientRect();
    var scale = root.width / 1920 || 1;
    var top = (r.top - root.top) / scale, left = (r.left - root.left) / scale;
    return top < (window.ixtvH || 1080) + 600 && top + r.height / scale > -600 && left < 1920 + 900 && left + r.width / scale > -400;
  }

  // ---------------------------------------------------------------- filas

  /**
   * Fila con título y elementos que se cargan cuando la fila se acerca a la pantalla.
   * [load] devuelve una promesa con la lista; [make] crea la tarjeta de cada elemento.
   */
  function row(title, count, load, make, wide, onAll) {
    var el = h('<section class="row nav-block"><div class="row-title">' + esc(title) +
      '<span>' + (count || '') + '</span></div>' +
      '<div class="row-items hscroll' + (wide ? ' wide' : '') + '"><div class="placeholder"></div><div class="placeholder"></div><div class="placeholder"></div><div class="placeholder"></div></div></section>');
    var items = el.querySelector('.row-items');
    var data = null, shown = 0, PAGE = 40, allTile = null;
    el._load = function () {
      if (el._loading) return;
      el._loading = true;
      load().then(function (list) {
        data = list || [];
        items.innerHTML = '';
        if (!data.length) { el.parentNode && el.parentNode.removeChild(el); return; }
        var t = el.querySelector('.row-title span'); if (t && !count) t.textContent = data.length + ' ' + (el._unit ? el._unit[data.length === 1 ? 0 : 1] : (data.length === 1 ? 'título' : 'títulos'));
        // "Ver todo" al final: abre la categoría entera en cuadrícula.
        if (onAll && data.length > 6) {
          allTile = act(h('<div class="all-tile focusable' + (wide ? ' wide' : '') + '"><svg viewBox="0 0 24 24"><path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"/></svg>' +
            '<b>Ver todo</b><small>' + data.length + ' títulos</small></div>'), function () { onAll(data); });
          items.appendChild(allTile);
        }
        more();
        loadImages(items);
      }, function () {
        items.innerHTML = '<div class="row-title" data-style="font-size:24px;color:#95A3B5;margin:0">No se pudo cargar esta fila</div>';
      });
    };
    function more() {
      var end = Math.min(data.length, shown + PAGE);
      for (var i = shown; i < end; i++) items.insertBefore(make(data[i], i, data), allTile);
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

  /**
   * Círculo de carga. El reproductor lo enciende y apaga muchas veces seguidas mientras carga
   * (esperando / reproduciendo): cada vez que se ocultaba, la animación volvía a empezar y parecía
   * parada. Ahora se oculta con un pequeño retraso y, si vuelve a pedirse, sigue girando.
   */
  var spinHide = null;
  function spinner(on) {
    var el = document.getElementById('spinner');
    if (!el) return;
    clearTimeout(spinHide);
    if (on) el.classList.remove('hidden');
    else spinHide = setTimeout(function () { el.classList.add('hidden'); }, 400);
  }

  /** Diálogo con opciones. options: [{label, action}] */
  function choose(title, options, note, extra) {
    var m = document.getElementById('modal');
    var before = Nav.current();
    m.innerHTML = '';
    var box = h('<div class="box vscroll"><h3>' + esc(title) + '</h3>' + (note ? '<p class="note">' + esc(note) + '</p>' : '') + '</div>');
    if (extra) box.appendChild(extra);  // p. ej. un QR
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
  /**
   * PIN de 4 cifras: teclado en pantalla (mando, ratón o dedo) y también los números del mando
   * o del teclado. done(pin) se llama al escribir la cuarta cifra.
   */
  function pin(title, note, done, onCancel) {
    var m = document.getElementById('modal');
    var before = Nav.current();
    m.innerHTML = '';
    var box = h('<div class="box pinbox"><h3>' + esc(title) + '</h3>' + (note ? '<p class="note">' + esc(note) + '</p>' : '') +
      '<div class="pin-dots"><i></i><i></i><i></i><i></i></div><div class="pin-pad"></div></div>');
    var pad = box.querySelector('.pin-pad'), dots = box.querySelectorAll('.pin-dots i'), val = '';
    function draw() { for (var i = 0; i < 4; i++) dots[i].className = i < val.length ? 'on' : ''; }
    function close() { window.removeEventListener('keydown', onKey, true); m.classList.add('hidden'); m.innerHTML = ''; Nav.popScope(before); }
    function cancel() { close(); if (onCancel) onCancel(); }
    function type(d) {
      if (val.length >= 4) return;
      val += d; draw();
      if (val.length === 4) { var v = val; setTimeout(function () { close(); done(v); }, 120); }
    }
    function del() { val = val.slice(0, -1); draw(); }
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'x'].forEach(function (k) {
      var label = k === 'del' ? '⌫' : k === 'x' ? 'Cancelar' : k;
      var b = h('<div class="pin-key focusable' + (k === 'x' ? ' small' : '') + '">' + label + '</div>');
      act(b, function () { if (k === 'del') del(); else if (k === 'x') cancel(); else type(k); });
      pad.appendChild(b);
    });
    function onKey(e) {
      var c = e.keyCode;
      if (c >= 48 && c <= 57) { type(String(c - 48)); e.preventDefault(); e.stopPropagation(); }
      else if (c >= 96 && c <= 105) { type(String(c - 96)); e.preventDefault(); e.stopPropagation(); }
      else if ((c === 8 || c === 46) && val) { del(); e.preventDefault(); e.stopPropagation(); } // sin cifras: atrás cierra
    }
    window.addEventListener('keydown', onKey, true); // antes que las teclas de la app
    m.appendChild(box);
    m.classList.remove('hidden');
    m._close = cancel;
    Nav.pushScope(box);
    draw();
  }

  /**
   * Pantalla de perfiles de sincronización (Sync.choose): avatares grandes, «Nuevo perfil» y
   * «No sincronizar este aparato». m = { first, current, items:[{name, existing, current, look}],
   * icons, look(name), canCreate, onPick(name), onOff() }
   */
  function profiles(m0) {
    var m = document.getElementById('modal');
    var before = Nav.current();
    function svg(path, cls) {
      return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
    }
    function avatar(lk) {
      return '<div class="pf-av" style="background:linear-gradient(140deg,' + lk.c[0] + ',' + lk.c[1] + ')">' +
        (lk.icon ? svg(m0.icons[lk.icon]) : '<span>' + esc(lk.initial) + '</span>') + '</div>';
    }
    m.innerHTML = '';
    var off = m0.current === '';
    var box = h('<div class="pf">' +
      '<div class="pf-chip">' + svg(m0.icons.cloud) + 'Sincronizar entre aparatos' +
      (m0.devices ? '<span class="pf-dev">' + svg(m0.icons.devices) + esc(m0.devices) + '</span>' : '') + '</div>' +
      '<h2>' + (m0.first ? '¿Quién usa este aparato?' : 'Perfil de este aparato') + '</h2>' +
      '<p class="pf-sub">Tus favoritos y «Continuar viendo» te siguen en la tele, el móvil y el ordenador que tengan tu mismo perfil.</p>' +
      '<div class="pf-grid"></div>' +
      '<div class="pf-new hidden"><input class="focusable" type="text" maxlength="24" placeholder="Nombre del perfil (por ejemplo, Ana)" autocomplete="off" spellcheck="false">' +
      '<div class="pf-btn primary focusable" data-k="create">Crear</div></div>' +
      '<div class="pf-foot">' +
      (m0.edit ? '<div class="pf-btn focusable" data-k="edit">' + svg(m0.icons.edit) + 'Editar perfil</div>' : '') +
      (m0.lock ? '<div class="pf-btn focusable" data-k="lock">' + svg(m0.icons.lock) + (m0.lock.locked ? 'Cambiar o quitar PIN' : 'Proteger con PIN') + '</div>' : '') +
      '<div class="pf-btn focusable' + (off ? ' on' : '') + '" data-k="off">' + svg(m0.icons.off) + (off ? 'No se sincroniza (actual)' : 'No sincronizar este aparato') + '</div>' +
      '<div class="pf-btn ghost focusable" data-k="later">' + (m0.first ? 'Decidir más tarde' : 'Cancelar') + '</div></div>' +
      '<p class="pf-hint">¿Compartís la cuenta en familia? Que cada persona elija su perfil y así no se mezcla lo que veis. Se puede cambiar en Ajustes.</p>' +
      '</div>');
    var grid = box.querySelector('.pf-grid');
    var count = m0.items.length + (m0.canCreate ? 1 : 0);
    if (count >= 8) box.classList.add('pf-small'); else if (count >= 6) box.classList.add('pf-mid');
    function close() { m.classList.add('hidden'); m.classList.remove('pf-on'); m.innerHTML = ''; Nav.popScope(before); }
    var focusFirst = null;
    m0.items.forEach(function (it) {
      var c = h('<div class="pf-card focusable' + (it.current ? ' current' : '') + '">' + avatar(it.look) +
        (it.current ? '<i class="pf-check">' + svg('M5 12.5l4.5 4.5L19 7.5') + '</i>' : '') +
        (it.locked ? '<i class="pf-lock">' + svg(m0.icons.lock) + '</i>' : '') +
        '<b>' + esc(it.name) + '</b><small>' + (it.current ? 'Este aparato' : it.existing ? 'En tu cuenta' : 'Nuevo') + '</small></div>');
      act(c, function () { close(); m0.onPick(it.name); });
      grid.appendChild(c);
      if (it.current) focusFirst = c;
    });
    var newBox = box.querySelector('.pf-new'), input = newBox.querySelector('input');
    if (m0.canCreate) {
      var add = h('<div class="pf-card add focusable"><div class="pf-av">' + svg(m0.icons.plus) + '</div><b>Otro nombre</b><small>Crear perfil</small></div>');
      act(add, function () { newBox.classList.remove('hidden'); Nav.focus(input); try { input.focus(); } catch (e) { /* nada */ } });
      grid.appendChild(add);
    }
    function create() {
      var n = String(input.value || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (!n) { toast('Escribe un nombre para el perfil'); return; }
      close(); m0.onPick(n);
    }
    act(newBox.querySelector('[data-k=create]'), create);
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13 && input.value) { e.preventDefault(); create(); } });
    act(box.querySelector('[data-k=off]'), function () { close(); m0.onOff(); });
    act(box.querySelector('[data-k=later]'), close);
    if (m0.lock) act(box.querySelector('[data-k=lock]'), function () { close(); m0.lock.action(); });
    if (m0.edit) act(box.querySelector('[data-k=edit]'), function () { close(); m0.edit(); });
    m.appendChild(box);
    m.classList.remove('hidden');
    m.classList.add('pf-on');
    m._close = close;
    Nav.pushScope(box);
    if (focusFirst) Nav.focus(focusFirst);
  }

  /**
   * Editar el perfil de este aparato: nombre y avatar. m = { name, avatar, avatars:[{key, look}],
   * icons, look(name, avatar), onSave(name, avatar), onCancel() }
   */
  function profileEdit(m0) {
    var m = document.getElementById('modal');
    var before = Nav.current();
    var chosen = m0.avatar;
    function svg(path) {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
    }
    function avatar(lk, cls) {
      return '<div class="pf-av' + (cls ? ' ' + cls : '') + '" style="background:linear-gradient(140deg,' + lk.c[0] + ',' + lk.c[1] + ')">' +
        (lk.icon ? svg(m0.icons[lk.icon]) : '<span>' + esc(lk.initial) + '</span>') + '</div>';
    }
    m.innerHTML = '';
    var box = h('<div class="pf pf-edit"><h2>Editar perfil</h2><div class="pfe-preview"></div>' +
      '<div class="pfe-row"><input class="focusable" type="text" maxlength="24" autocomplete="off" spellcheck="false" placeholder="Nombre del perfil"></div>' +
      '<p class="pf-sub">Elige un avatar</p><div class="pfe-grid"></div><p class="pf-kids hidden">Perfil infantil: solo categorías para niños, sin deportes ni eventos.</p>' +
      '<div class="pf-foot"><div class="pf-btn primary focusable" data-k="save">Guardar</div><div class="pf-btn ghost focusable" data-k="cancel">Cancelar</div></div></div>');
    var input = box.querySelector('input'), preview = box.querySelector('.pfe-preview'), grid = box.querySelector('.pfe-grid');
    input.value = m0.name || '';
    function draw() {
      preview.innerHTML = avatar(m0.look(input.value || m0.name, chosen));
      box.querySelector('.pf-kids').classList.toggle('hidden', !Api.isKidsProfile(input.value || m0.name, chosen));
    }
    var opts = [{ key: null, look: m0.look(m0.name, null) }].concat(m0.avatars);
    opts.forEach(function (o) {
      var lk = o.key ? o.look : m0.look(input.value || m0.name, null);
      var c = h('<div class="pfe-opt focusable' + (o.key === chosen ? ' on' : '') + '">' + avatar(lk) + '</div>');
      act(c, function () {
        chosen = o.key;
        Array.prototype.forEach.call(grid.children, function (x) { x.classList.remove('on'); });
        c.classList.add('on'); draw();
      });
      grid.appendChild(c);
    });
    input.addEventListener('input', draw);
    input.addEventListener('change', draw);
    function close() { m.classList.add('hidden'); m.classList.remove('pf-on'); m.innerHTML = ''; Nav.popScope(before); }
    function cancel() { close(); if (m0.onCancel) m0.onCancel(); }
    act(box.querySelector('[data-k=save]'), function () { var n = input.value; close(); m0.onSave(n, chosen); });
    act(box.querySelector('[data-k=cancel]'), cancel);
    m.appendChild(box);
    m.classList.remove('hidden');
    m.classList.add('pf-on');
    m._close = cancel;
    Nav.pushScope(box);
    draw();
  }

  function modalOpen() { return !document.getElementById('modal').classList.contains('hidden'); }
  function closeModal() { var m = document.getElementById('modal'); if (m._close) m._close(); }

  return { h: h, act: act, poster: poster, wide: wide, channel: channel, row: row, watchRows: watchRows, loadImages: loadImages,
    lazyBg: lazyBg, toast: toast, spinner: spinner, choose: choose, pin: pin, profiles: profiles, profileEdit: profileEdit, modalOpen: modalOpen, closeModal: closeModal };
})();
/*
 * Generador de códigos QR (para "Entrar con QR").
 * QRCode for JavaScript — Copyright (c) 2009 Kazuhiko Arase — licencia MIT (vía qrcode-terminal, Apache-2.0).
 */
var QRGen = (function () {
  var mods = {};
  function req(n) { n = n.replace(/^\.\//, '').replace(/\.js$/, ''); var m = mods[n]; if (!m.done) { m.done = true; m.fn(m.module, m.module.exports, req); } return m.module.exports; }
  mods['QRMode'] = { module: { exports: {} }, fn: function (module, exports, require) {
module.exports = {
    MODE_NUMBER :       1 << 0,
    MODE_ALPHA_NUM :    1 << 1,
    MODE_8BIT_BYTE :    1 << 2,
    MODE_KANJI :        1 << 3
};

} };
  mods['QRMath'] = { module: { exports: {} }, fn: function (module, exports, require) {
var QRMath = {

	glog : function(n) {
	
		if (n < 1) {
			throw new Error("glog(" + n + ")");
		}
		
		return QRMath.LOG_TABLE[n];
	},
	
	gexp : function(n) {
	
		while (n < 0) {
			n += 255;
		}
	
		while (n >= 256) {
			n -= 255;
		}
	
		return QRMath.EXP_TABLE[n];
	},
	
	EXP_TABLE : new Array(256),
	
	LOG_TABLE : new Array(256)

};
	
for (var i = 0; i < 8; i++) {
	QRMath.EXP_TABLE[i] = 1 << i;
}
for (var i = 8; i < 256; i++) {
	QRMath.EXP_TABLE[i] = QRMath.EXP_TABLE[i - 4]
		^ QRMath.EXP_TABLE[i - 5]
		^ QRMath.EXP_TABLE[i - 6]
		^ QRMath.EXP_TABLE[i - 8];
}
for (var i = 0; i < 255; i++) {
	QRMath.LOG_TABLE[QRMath.EXP_TABLE[i] ] = i;
}

module.exports = QRMath;

} };
  mods['QRPolynomial'] = { module: { exports: {} }, fn: function (module, exports, require) {
var QRMath = require('./QRMath');

function QRPolynomial(num, shift) {
	if (num.length === undefined) {
		throw new Error(num.length + "/" + shift);
	}

	var offset = 0;

	while (offset < num.length && num[offset] === 0) {
		offset++;
	}

	this.num = new Array(num.length - offset + shift);
	for (var i = 0; i < num.length - offset; i++) {
		this.num[i] = num[i + offset];
	}
}

QRPolynomial.prototype = {

	get : function(index) {
		return this.num[index];
	},
	
	getLength : function() {
		return this.num.length;
	},
	
	multiply : function(e) {
	
		var num = new Array(this.getLength() + e.getLength() - 1);
	
		for (var i = 0; i < this.getLength(); i++) {
			for (var j = 0; j < e.getLength(); j++) {
				num[i + j] ^= QRMath.gexp(QRMath.glog(this.get(i) ) + QRMath.glog(e.get(j) ) );
			}
		}
	
		return new QRPolynomial(num, 0);
	},
	
	mod : function(e) {
	
		if (this.getLength() - e.getLength() < 0) {
			return this;
		}
	
		var ratio = QRMath.glog(this.get(0) ) - QRMath.glog(e.get(0) );
	
		var num = new Array(this.getLength() );
		
		for (var i = 0; i < this.getLength(); i++) {
			num[i] = this.get(i);
		}
		
		for (var x = 0; x < e.getLength(); x++) {
			num[x] ^= QRMath.gexp(QRMath.glog(e.get(x) ) + ratio);
		}
	
		// recursive call
		return new QRPolynomial(num, 0).mod(e);
	}
};

module.exports = QRPolynomial;

} };
  mods['QRErrorCorrectLevel'] = { module: { exports: {} }, fn: function (module, exports, require) {
module.exports = {
	L : 1,
	M : 0,
	Q : 3,
	H : 2
};


} };
  mods['QRRSBlock'] = { module: { exports: {} }, fn: function (module, exports, require) {
var QRErrorCorrectLevel = require('./QRErrorCorrectLevel');

function QRRSBlock(totalCount, dataCount) {
	this.totalCount = totalCount;
	this.dataCount  = dataCount;
}

QRRSBlock.RS_BLOCK_TABLE = [

	// L
	// M
	// Q
	// H

	// 1
	[1, 26, 19],
	[1, 26, 16],
	[1, 26, 13],
	[1, 26, 9],
	
	// 2
	[1, 44, 34],
	[1, 44, 28],
	[1, 44, 22],
	[1, 44, 16],

	// 3
	[1, 70, 55],
	[1, 70, 44],
	[2, 35, 17],
	[2, 35, 13],

	// 4		
	[1, 100, 80],
	[2, 50, 32],
	[2, 50, 24],
	[4, 25, 9],
	
	// 5
	[1, 134, 108],
	[2, 67, 43],
	[2, 33, 15, 2, 34, 16],
	[2, 33, 11, 2, 34, 12],
	
	// 6
	[2, 86, 68],
	[4, 43, 27],
	[4, 43, 19],
	[4, 43, 15],
	
	// 7		
	[2, 98, 78],
	[4, 49, 31],
	[2, 32, 14, 4, 33, 15],
	[4, 39, 13, 1, 40, 14],
	
	// 8
	[2, 121, 97],
	[2, 60, 38, 2, 61, 39],
	[4, 40, 18, 2, 41, 19],
	[4, 40, 14, 2, 41, 15],
	
	// 9
	[2, 146, 116],
	[3, 58, 36, 2, 59, 37],
	[4, 36, 16, 4, 37, 17],
	[4, 36, 12, 4, 37, 13],
	
	// 10		
	[2, 86, 68, 2, 87, 69],
	[4, 69, 43, 1, 70, 44],
	[6, 43, 19, 2, 44, 20],
	[6, 43, 15, 2, 44, 16],

	// 11
	[4, 101, 81],
	[1, 80, 50, 4, 81, 51],
	[4, 50, 22, 4, 51, 23],
	[3, 36, 12, 8, 37, 13],

	// 12
	[2, 116, 92, 2, 117, 93],
	[6, 58, 36, 2, 59, 37],
	[4, 46, 20, 6, 47, 21],
	[7, 42, 14, 4, 43, 15],

	// 13
	[4, 133, 107],
	[8, 59, 37, 1, 60, 38],
	[8, 44, 20, 4, 45, 21],
	[12, 33, 11, 4, 34, 12],

	// 14
	[3, 145, 115, 1, 146, 116],
	[4, 64, 40, 5, 65, 41],
	[11, 36, 16, 5, 37, 17],
	[11, 36, 12, 5, 37, 13],

	// 15
	[5, 109, 87, 1, 110, 88],
	[5, 65, 41, 5, 66, 42],
	[5, 54, 24, 7, 55, 25],
	[11, 36, 12],

	// 16
	[5, 122, 98, 1, 123, 99],
	[7, 73, 45, 3, 74, 46],
	[15, 43, 19, 2, 44, 20],
	[3, 45, 15, 13, 46, 16],

	// 17
	[1, 135, 107, 5, 136, 108],
	[10, 74, 46, 1, 75, 47],
	[1, 50, 22, 15, 51, 23],
	[2, 42, 14, 17, 43, 15],

	// 18
	[5, 150, 120, 1, 151, 121],
	[9, 69, 43, 4, 70, 44],
	[17, 50, 22, 1, 51, 23],
	[2, 42, 14, 19, 43, 15],

	// 19
	[3, 141, 113, 4, 142, 114],
	[3, 70, 44, 11, 71, 45],
	[17, 47, 21, 4, 48, 22],
	[9, 39, 13, 16, 40, 14],

	// 20
	[3, 135, 107, 5, 136, 108],
	[3, 67, 41, 13, 68, 42],
	[15, 54, 24, 5, 55, 25],
	[15, 43, 15, 10, 44, 16],

	// 21
	[4, 144, 116, 4, 145, 117],
	[17, 68, 42],
	[17, 50, 22, 6, 51, 23],
	[19, 46, 16, 6, 47, 17],

	// 22
	[2, 139, 111, 7, 140, 112],
	[17, 74, 46],
	[7, 54, 24, 16, 55, 25],
	[34, 37, 13],

	// 23
	[4, 151, 121, 5, 152, 122],
	[4, 75, 47, 14, 76, 48],
	[11, 54, 24, 14, 55, 25],
	[16, 45, 15, 14, 46, 16],

	// 24
	[6, 147, 117, 4, 148, 118],
	[6, 73, 45, 14, 74, 46],
	[11, 54, 24, 16, 55, 25],
	[30, 46, 16, 2, 47, 17],

	// 25
	[8, 132, 106, 4, 133, 107],
	[8, 75, 47, 13, 76, 48],
	[7, 54, 24, 22, 55, 25],
	[22, 45, 15, 13, 46, 16],

	// 26
	[10, 142, 114, 2, 143, 115],
	[19, 74, 46, 4, 75, 47],
	[28, 50, 22, 6, 51, 23],
	[33, 46, 16, 4, 47, 17],

	// 27
	[8, 152, 122, 4, 153, 123],
	[22, 73, 45, 3, 74, 46],
	[8, 53, 23, 26, 54, 24],
	[12, 45, 15, 28, 46, 16],

	// 28
	[3, 147, 117, 10, 148, 118],
	[3, 73, 45, 23, 74, 46],
	[4, 54, 24, 31, 55, 25],
	[11, 45, 15, 31, 46, 16],

	// 29
	[7, 146, 116, 7, 147, 117],
	[21, 73, 45, 7, 74, 46],
	[1, 53, 23, 37, 54, 24],
	[19, 45, 15, 26, 46, 16],

	// 30
	[5, 145, 115, 10, 146, 116],
	[19, 75, 47, 10, 76, 48],
	[15, 54, 24, 25, 55, 25],
	[23, 45, 15, 25, 46, 16],

	// 31
	[13, 145, 115, 3, 146, 116],
	[2, 74, 46, 29, 75, 47],
	[42, 54, 24, 1, 55, 25],
	[23, 45, 15, 28, 46, 16],

	// 32
	[17, 145, 115],
	[10, 74, 46, 23, 75, 47],
	[10, 54, 24, 35, 55, 25],
	[19, 45, 15, 35, 46, 16],

	// 33
	[17, 145, 115, 1, 146, 116],
	[14, 74, 46, 21, 75, 47],
	[29, 54, 24, 19, 55, 25],
	[11, 45, 15, 46, 46, 16],

	// 34
	[13, 145, 115, 6, 146, 116],
	[14, 74, 46, 23, 75, 47],
	[44, 54, 24, 7, 55, 25],
	[59, 46, 16, 1, 47, 17],

	// 35
	[12, 151, 121, 7, 152, 122],
	[12, 75, 47, 26, 76, 48],
	[39, 54, 24, 14, 55, 25],
	[22, 45, 15, 41, 46, 16],

	// 36
	[6, 151, 121, 14, 152, 122],
	[6, 75, 47, 34, 76, 48],
	[46, 54, 24, 10, 55, 25],
	[2, 45, 15, 64, 46, 16],

	// 37
	[17, 152, 122, 4, 153, 123],
	[29, 74, 46, 14, 75, 47],
	[49, 54, 24, 10, 55, 25],
	[24, 45, 15, 46, 46, 16],

	// 38
	[4, 152, 122, 18, 153, 123],
	[13, 74, 46, 32, 75, 47],
	[48, 54, 24, 14, 55, 25],
	[42, 45, 15, 32, 46, 16],

	// 39
	[20, 147, 117, 4, 148, 118],
	[40, 75, 47, 7, 76, 48],
	[43, 54, 24, 22, 55, 25],
	[10, 45, 15, 67, 46, 16],

	// 40
	[19, 148, 118, 6, 149, 119],
	[18, 75, 47, 31, 76, 48],
	[34, 54, 24, 34, 55, 25],
	[20, 45, 15, 61, 46, 16]
];

QRRSBlock.getRSBlocks = function(typeNumber, errorCorrectLevel) {
	
	var rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectLevel);
	
	if (rsBlock === undefined) {
		throw new Error("bad rs block @ typeNumber:" + typeNumber + "/errorCorrectLevel:" + errorCorrectLevel);
	}

	var length = rsBlock.length / 3;
	
	var list = [];
	
	for (var i = 0; i < length; i++) {

		var count = rsBlock[i * 3 + 0];
		var totalCount = rsBlock[i * 3 + 1];
		var dataCount  = rsBlock[i * 3 + 2];

		for (var j = 0; j < count; j++) {
			list.push(new QRRSBlock(totalCount, dataCount) );	
		}
	}
	
	return list;
};

QRRSBlock.getRsBlockTable = function(typeNumber, errorCorrectLevel) {

	switch(errorCorrectLevel) {
	case QRErrorCorrectLevel.L :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
	case QRErrorCorrectLevel.M :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
	case QRErrorCorrectLevel.Q :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
	case QRErrorCorrectLevel.H :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
	default :
		return undefined;
	}
};

module.exports = QRRSBlock;

} };
  mods['QRBitBuffer'] = { module: { exports: {} }, fn: function (module, exports, require) {
function QRBitBuffer() {
	this.buffer = [];
	this.length = 0;
}

QRBitBuffer.prototype = {

	get : function(index) {
		var bufIndex = Math.floor(index / 8);
		return ( (this.buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
	},
	
	put : function(num, length) {
		for (var i = 0; i < length; i++) {
			this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
		}
	},
	
	getLengthInBits : function() {
		return this.length;
	},
	
	putBit : function(bit) {
	
		var bufIndex = Math.floor(this.length / 8);
		if (this.buffer.length <= bufIndex) {
			this.buffer.push(0);
		}
	
		if (bit) {
			this.buffer[bufIndex] |= (0x80 >>> (this.length % 8) );
		}
	
		this.length++;
	}
};

module.exports = QRBitBuffer;

} };
  mods['QR8bitByte'] = { module: { exports: {} }, fn: function (module, exports, require) {
var QRMode = require('./QRMode');

function QR8bitByte(data) {
	this.mode = QRMode.MODE_8BIT_BYTE;
	this.data = data;
}

QR8bitByte.prototype = {

	getLength : function() {
		return this.data.length;
	},
	
	write : function(buffer) {
		for (var i = 0; i < this.data.length; i++) {
			// not JIS ...
			buffer.put(this.data.charCodeAt(i), 8);
		}
	}
};

module.exports = QR8bitByte;

} };
  mods['QRMaskPattern'] = { module: { exports: {} }, fn: function (module, exports, require) {
module.exports = {
	PATTERN000 : 0,
	PATTERN001 : 1,
	PATTERN010 : 2,
	PATTERN011 : 3,
	PATTERN100 : 4,
	PATTERN101 : 5,
	PATTERN110 : 6,
	PATTERN111 : 7
};

} };
  mods['QRUtil'] = { module: { exports: {} }, fn: function (module, exports, require) {
var QRMode = require('./QRMode');
var QRPolynomial = require('./QRPolynomial');
var QRMath = require('./QRMath');
var QRMaskPattern = require('./QRMaskPattern');

var QRUtil = {

    PATTERN_POSITION_TABLE : [
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
        [6, 30, 54],        
        [6, 32, 58],
        [6, 34, 62],
        [6, 26, 46, 66],
        [6, 26, 48, 70],
        [6, 26, 50, 74],
        [6, 30, 54, 78],
        [6, 30, 56, 82],
        [6, 30, 58, 86],
        [6, 34, 62, 90],
        [6, 28, 50, 72, 94],
        [6, 26, 50, 74, 98],
        [6, 30, 54, 78, 102],
        [6, 28, 54, 80, 106],
        [6, 32, 58, 84, 110],
        [6, 30, 58, 86, 114],
        [6, 34, 62, 90, 118],
        [6, 26, 50, 74, 98, 122],
        [6, 30, 54, 78, 102, 126],
        [6, 26, 52, 78, 104, 130],
        [6, 30, 56, 82, 108, 134],
        [6, 34, 60, 86, 112, 138],
        [6, 30, 58, 86, 114, 142],
        [6, 34, 62, 90, 118, 146],
        [6, 30, 54, 78, 102, 126, 150],
        [6, 24, 50, 76, 102, 128, 154],
        [6, 28, 54, 80, 106, 132, 158],
        [6, 32, 58, 84, 110, 136, 162],
        [6, 26, 54, 82, 110, 138, 166],
        [6, 30, 58, 86, 114, 142, 170]
    ],

    G15 : (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
    G18 : (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
    G15_MASK : (1 << 14) | (1 << 12) | (1 << 10)    | (1 << 4) | (1 << 1),

    getBCHTypeInfo : function(data) {
        var d = data << 10;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) {
            d ^= (QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) ) );    
        }
        return ( (data << 10) | d) ^ QRUtil.G15_MASK;
    },

    getBCHTypeNumber : function(data) {
        var d = data << 12;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) {
            d ^= (QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) ) );    
        }
        return (data << 12) | d;
    },

    getBCHDigit : function(data) {

        var digit = 0;

        while (data !== 0) {
            digit++;
            data >>>= 1;
        }

        return digit;
    },

    getPatternPosition : function(typeNumber) {
        return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
    },

    getMask : function(maskPattern, i, j) {
        
        switch (maskPattern) {
            
        case QRMaskPattern.PATTERN000 : return (i + j) % 2 === 0;
        case QRMaskPattern.PATTERN001 : return i % 2 === 0;
        case QRMaskPattern.PATTERN010 : return j % 3 === 0;
        case QRMaskPattern.PATTERN011 : return (i + j) % 3 === 0;
        case QRMaskPattern.PATTERN100 : return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 === 0;
        case QRMaskPattern.PATTERN101 : return (i * j) % 2 + (i * j) % 3 === 0;
        case QRMaskPattern.PATTERN110 : return ( (i * j) % 2 + (i * j) % 3) % 2 === 0;
        case QRMaskPattern.PATTERN111 : return ( (i * j) % 3 + (i + j) % 2) % 2 === 0;

        default :
            throw new Error("bad maskPattern:" + maskPattern);
        }
    },

    getErrorCorrectPolynomial : function(errorCorrectLength) {

        var a = new QRPolynomial([1], 0);

        for (var i = 0; i < errorCorrectLength; i++) {
            a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0) );
        }

        return a;
    },

    getLengthInBits : function(mode, type) {

        if (1 <= type && type < 10) {

            // 1 - 9

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 10;
            case QRMode.MODE_ALPHA_NUM  : return 9;
            case QRMode.MODE_8BIT_BYTE  : return 8;
            case QRMode.MODE_KANJI      : return 8;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 27) {

            // 10 - 26

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 12;
            case QRMode.MODE_ALPHA_NUM  : return 11;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 10;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 41) {

            // 27 - 40

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 14;
            case QRMode.MODE_ALPHA_NUM  : return 13;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 12;
            default :
                throw new Error("mode:" + mode);
            }

        } else {
            throw new Error("type:" + type);
        }
    },

    getLostPoint : function(qrCode) {
        
        var moduleCount = qrCode.getModuleCount();
        var lostPoint = 0;
        var row = 0; 
        var col = 0;

        
        // LEVEL1
        
        for (row = 0; row < moduleCount; row++) {

            for (col = 0; col < moduleCount; col++) {

                var sameCount = 0;
                var dark = qrCode.isDark(row, col);

                for (var r = -1; r <= 1; r++) {

                    if (row + r < 0 || moduleCount <= row + r) {
                        continue;
                    }

                    for (var c = -1; c <= 1; c++) {

                        if (col + c < 0 || moduleCount <= col + c) {
                            continue;
                        }

                        if (r === 0 && c === 0) {
                            continue;
                        }

                        if (dark === qrCode.isDark(row + r, col + c) ) {
                            sameCount++;
                        }
                    }
                }

                if (sameCount > 5) {
                    lostPoint += (3 + sameCount - 5);
                }
            }
        }

        // LEVEL2

        for (row = 0; row < moduleCount - 1; row++) {
            for (col = 0; col < moduleCount - 1; col++) {
                var count = 0;
                if (qrCode.isDark(row,     col    ) ) count++;
                if (qrCode.isDark(row + 1, col    ) ) count++;
                if (qrCode.isDark(row,     col + 1) ) count++;
                if (qrCode.isDark(row + 1, col + 1) ) count++;
                if (count === 0 || count === 4) {
                    lostPoint += 3;
                }
            }
        }

        // LEVEL3

        for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount - 6; col++) {
                if (qrCode.isDark(row, col) && 
                        !qrCode.isDark(row, col + 1) && 
                         qrCode.isDark(row, col + 2) && 
                         qrCode.isDark(row, col + 3) && 
                         qrCode.isDark(row, col + 4) && 
                        !qrCode.isDark(row, col + 5) && 
                         qrCode.isDark(row, col + 6) ) {
                    lostPoint += 40;
                }
            }
        }

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount - 6; row++) {
                if (qrCode.isDark(row, col) &&
                        !qrCode.isDark(row + 1, col) &&
                         qrCode.isDark(row + 2, col) &&
                         qrCode.isDark(row + 3, col) &&
                         qrCode.isDark(row + 4, col) &&
                        !qrCode.isDark(row + 5, col) &&
                         qrCode.isDark(row + 6, col) ) {
                    lostPoint += 40;
                }
            }
        }

        // LEVEL4
        
        var darkCount = 0;

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount; row++) {
                if (qrCode.isDark(row, col) ) {
                    darkCount++;
                }
            }
        }
        
        var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
        lostPoint += ratio * 10;

        return lostPoint;       
    }

};

module.exports = QRUtil;

} };
  mods['index'] = { module: { exports: {} }, fn: function (module, exports, require) {
//---------------------------------------------------------------------
// QRCode for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//   http://www.opensource.org/licenses/mit-license.php
//
// The word "QR Code" is registered trademark of 
// DENSO WAVE INCORPORATED
//   http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------
// Modified to work in node for this project (and some refactoring)
//---------------------------------------------------------------------

var QR8bitByte = require('./QR8bitByte');
var QRUtil = require('./QRUtil');
var QRPolynomial = require('./QRPolynomial');
var QRRSBlock = require('./QRRSBlock');
var QRBitBuffer = require('./QRBitBuffer');

function QRCode(typeNumber, errorCorrectLevel) {
	this.typeNumber = typeNumber;
	this.errorCorrectLevel = errorCorrectLevel;
	this.modules = null;
	this.moduleCount = 0;
	this.dataCache = null;
	this.dataList = [];
}

QRCode.prototype = {
	
	addData : function(data) {
		var newData = new QR8bitByte(data);
		this.dataList.push(newData);
		this.dataCache = null;
	},
	
	isDark : function(row, col) {
		if (row < 0 || this.moduleCount <= row || col < 0 || this.moduleCount <= col) {
			throw new Error(row + "," + col);
		}
		return this.modules[row][col];
	},

	getModuleCount : function() {
		return this.moduleCount;
	},
	
	make : function() {
		// Calculate automatically typeNumber if provided is < 1
		if (this.typeNumber < 1 ){
			var typeNumber = 1;
			for (typeNumber = 1; typeNumber < 40; typeNumber++) {
				var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, this.errorCorrectLevel);

				var buffer = new QRBitBuffer();
				var totalDataCount = 0;
				for (var i = 0; i < rsBlocks.length; i++) {
					totalDataCount += rsBlocks[i].dataCount;
				}

				for (var x = 0; x < this.dataList.length; x++) {
					var data = this.dataList[x];
					buffer.put(data.mode, 4);
					buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
					data.write(buffer);
				}
				if (buffer.getLengthInBits() <= totalDataCount * 8)
					break;
			}
			this.typeNumber = typeNumber;
		}
		this.makeImpl(false, this.getBestMaskPattern() );
	},
	
	makeImpl : function(test, maskPattern) {
		
		this.moduleCount = this.typeNumber * 4 + 17;
		this.modules = new Array(this.moduleCount);
		
		for (var row = 0; row < this.moduleCount; row++) {
			
			this.modules[row] = new Array(this.moduleCount);
			
			for (var col = 0; col < this.moduleCount; col++) {
				this.modules[row][col] = null;//(col + row) % 3;
			}
		}
	
		this.setupPositionProbePattern(0, 0);
		this.setupPositionProbePattern(this.moduleCount - 7, 0);
		this.setupPositionProbePattern(0, this.moduleCount - 7);
		this.setupPositionAdjustPattern();
		this.setupTimingPattern();
		this.setupTypeInfo(test, maskPattern);
		
		if (this.typeNumber >= 7) {
			this.setupTypeNumber(test);
		}
	
		if (this.dataCache === null) {
			this.dataCache = QRCode.createData(this.typeNumber, this.errorCorrectLevel, this.dataList);
		}
	
		this.mapData(this.dataCache, maskPattern);
	},

	setupPositionProbePattern : function(row, col)  {
		
		for (var r = -1; r <= 7; r++) {
			
			if (row + r <= -1 || this.moduleCount <= row + r) continue;
			
			for (var c = -1; c <= 7; c++) {
				
				if (col + c <= -1 || this.moduleCount <= col + c) continue;
				
				if ( (0 <= r && r <= 6 && (c === 0 || c === 6) ) || 
                     (0 <= c && c <= 6 && (r === 0 || r === 6) ) || 
                     (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
					this.modules[row + r][col + c] = true;
				} else {
					this.modules[row + r][col + c] = false;
				}
			}		
		}		
	},
	
	getBestMaskPattern : function() {
	
		var minLostPoint = 0;
		var pattern = 0;
	
		for (var i = 0; i < 8; i++) {
			
			this.makeImpl(true, i);
	
			var lostPoint = QRUtil.getLostPoint(this);
	
			if (i === 0 || minLostPoint >  lostPoint) {
				minLostPoint = lostPoint;
				pattern = i;
			}
		}
	
		return pattern;
	},
	
	createMovieClip : function(target_mc, instance_name, depth) {
	
		var qr_mc = target_mc.createEmptyMovieClip(instance_name, depth);
		var cs = 1;
	
		this.make();

		for (var row = 0; row < this.modules.length; row++) {
			
			var y = row * cs;
			
			for (var col = 0; col < this.modules[row].length; col++) {
	
				var x = col * cs;
				var dark = this.modules[row][col];
			
				if (dark) {
					qr_mc.beginFill(0, 100);
					qr_mc.moveTo(x, y);
					qr_mc.lineTo(x + cs, y);
					qr_mc.lineTo(x + cs, y + cs);
					qr_mc.lineTo(x, y + cs);
					qr_mc.endFill();
				}
			}
		}
		
		return qr_mc;
	},

	setupTimingPattern : function() {
		
		for (var r = 8; r < this.moduleCount - 8; r++) {
			if (this.modules[r][6] !== null) {
				continue;
			}
			this.modules[r][6] = (r % 2 === 0);
		}
	
		for (var c = 8; c < this.moduleCount - 8; c++) {
			if (this.modules[6][c] !== null) {
				continue;
			}
			this.modules[6][c] = (c % 2 === 0);
		}
	},
	
	setupPositionAdjustPattern : function() {
	
		var pos = QRUtil.getPatternPosition(this.typeNumber);
		
		for (var i = 0; i < pos.length; i++) {
		
			for (var j = 0; j < pos.length; j++) {
			
				var row = pos[i];
				var col = pos[j];
				
				if (this.modules[row][col] !== null) {
					continue;
				}
				
				for (var r = -2; r <= 2; r++) {
				
					for (var c = -2; c <= 2; c++) {
					
						if (Math.abs(r) === 2 || 
                            Math.abs(c) === 2 ||
                            (r === 0 && c === 0) ) {
							this.modules[row + r][col + c] = true;
						} else {
							this.modules[row + r][col + c] = false;
						}
					}
				}
			}
		}
	},
	
	setupTypeNumber : function(test) {
	
		var bits = QRUtil.getBCHTypeNumber(this.typeNumber);
        var mod;
	
		for (var i = 0; i < 18; i++) {
			mod = (!test && ( (bits >> i) & 1) === 1);
			this.modules[Math.floor(i / 3)][i % 3 + this.moduleCount - 8 - 3] = mod;
		}
	
		for (var x = 0; x < 18; x++) {
			mod = (!test && ( (bits >> x) & 1) === 1);
			this.modules[x % 3 + this.moduleCount - 8 - 3][Math.floor(x / 3)] = mod;
		}
	},
	
	setupTypeInfo : function(test, maskPattern) {
	
		var data = (this.errorCorrectLevel << 3) | maskPattern;
		var bits = QRUtil.getBCHTypeInfo(data);
        var mod;
	
		// vertical		
		for (var v = 0; v < 15; v++) {
	
			mod = (!test && ( (bits >> v) & 1) === 1);
	
			if (v < 6) {
				this.modules[v][8] = mod;
			} else if (v < 8) {
				this.modules[v + 1][8] = mod;
			} else {
				this.modules[this.moduleCount - 15 + v][8] = mod;
			}
		}
	
		// horizontal
		for (var h = 0; h < 15; h++) {
	
			mod = (!test && ( (bits >> h) & 1) === 1);
			
			if (h < 8) {
				this.modules[8][this.moduleCount - h - 1] = mod;
			} else if (h < 9) {
				this.modules[8][15 - h - 1 + 1] = mod;
			} else {
				this.modules[8][15 - h - 1] = mod;
			}
		}
	
		// fixed module
		this.modules[this.moduleCount - 8][8] = (!test);
	
	},
	
	mapData : function(data, maskPattern) {
		
		var inc = -1;
		var row = this.moduleCount - 1;
		var bitIndex = 7;
		var byteIndex = 0;
		
		for (var col = this.moduleCount - 1; col > 0; col -= 2) {
	
			if (col === 6) col--;
	
			while (true) {
	
				for (var c = 0; c < 2; c++) {
					
					if (this.modules[row][col - c] === null) {
						
						var dark = false;
	
						if (byteIndex < data.length) {
							dark = ( ( (data[byteIndex] >>> bitIndex) & 1) === 1);
						}
	
						var mask = QRUtil.getMask(maskPattern, row, col - c);
	
						if (mask) {
							dark = !dark;
						}
						
						this.modules[row][col - c] = dark;
						bitIndex--;
	
						if (bitIndex === -1) {
							byteIndex++;
							bitIndex = 7;
						}
					}
				}
								
				row += inc;
	
				if (row < 0 || this.moduleCount <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}
		
	}

};

QRCode.PAD0 = 0xEC;
QRCode.PAD1 = 0x11;

QRCode.createData = function(typeNumber, errorCorrectLevel, dataList) {
	
	var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectLevel);
	
	var buffer = new QRBitBuffer();
	
	for (var i = 0; i < dataList.length; i++) {
		var data = dataList[i];
		buffer.put(data.mode, 4);
		buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
		data.write(buffer);
	}

	// calc num max data.
	var totalDataCount = 0;
	for (var x = 0; x < rsBlocks.length; x++) {
		totalDataCount += rsBlocks[x].dataCount;
	}

	if (buffer.getLengthInBits() > totalDataCount * 8) {
		throw new Error("code length overflow. (" + 
            buffer.getLengthInBits() + 
            ">" +  
            totalDataCount * 8 + 
            ")");
	}

	// end code
	if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
		buffer.put(0, 4);
	}

	// padding
	while (buffer.getLengthInBits() % 8 !== 0) {
		buffer.putBit(false);
	}

	// padding
	while (true) {
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD0, 8);
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD1, 8);
	}

	return QRCode.createBytes(buffer, rsBlocks);
};

QRCode.createBytes = function(buffer, rsBlocks) {

	var offset = 0;
	
	var maxDcCount = 0;
	var maxEcCount = 0;
	
	var dcdata = new Array(rsBlocks.length);
	var ecdata = new Array(rsBlocks.length);
	
	for (var r = 0; r < rsBlocks.length; r++) {

		var dcCount = rsBlocks[r].dataCount;
		var ecCount = rsBlocks[r].totalCount - dcCount;

		maxDcCount = Math.max(maxDcCount, dcCount);
		maxEcCount = Math.max(maxEcCount, ecCount);
		
		dcdata[r] = new Array(dcCount);
		
		for (var i = 0; i < dcdata[r].length; i++) {
			dcdata[r][i] = 0xff & buffer.buffer[i + offset];
		}
		offset += dcCount;
		
		var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
		var rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);

		var modPoly = rawPoly.mod(rsPoly);
		ecdata[r] = new Array(rsPoly.getLength() - 1);
		for (var x = 0; x < ecdata[r].length; x++) {
            var modIndex = x + modPoly.getLength() - ecdata[r].length;
			ecdata[r][x] = (modIndex >= 0)? modPoly.get(modIndex) : 0;
		}

	}
	
	var totalCodeCount = 0;
	for (var y = 0; y < rsBlocks.length; y++) {
		totalCodeCount += rsBlocks[y].totalCount;
	}

	var data = new Array(totalCodeCount);
	var index = 0;

	for (var z = 0; z < maxDcCount; z++) {
		for (var s = 0; s < rsBlocks.length; s++) {
			if (z < dcdata[s].length) {
				data[index++] = dcdata[s][z];
			}
		}
	}

	for (var xx = 0; xx < maxEcCount; xx++) {
		for (var t = 0; t < rsBlocks.length; t++) {
			if (xx < ecdata[t].length) {
				data[index++] = ecdata[t][xx];
			}
		}
	}

	return data;

};

module.exports = QRCode;

} };
  function matrix(text) {
    var QRCode = req('index'), L = req('QRErrorCorrectLevel');
    var qr = new QRCode(-1, L.M); qr.addData(String(text)); qr.make();
    var n = qr.getModuleCount(), rows = [];
    for (var r = 0; r < n; r++) { var row = []; for (var c = 0; c < n; c++) row.push(qr.isDark(r, c)); rows.push(row); }
    return rows;
  }
  /** Pinta el QR en un <canvas> de [size] px (blanco con módulos negros y margen). */
  function canvas(text, size) {
    var m = matrix(text), n = m.length, quiet = 4, cell = Math.floor(size / (n + quiet * 2)), px = cell * (n + quiet * 2);
    var cv = document.createElement('canvas'); cv.width = px; cv.height = px;
    var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, px, px); g.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (m[r][c]) g.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    return cv;
  }
  return { matrix: matrix, canvas: canvas };
})();
