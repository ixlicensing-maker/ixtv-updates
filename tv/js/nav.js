/*
 * Navegación con las flechas del mando: busca el elemento ".focusable" más cercano en la
 * dirección pulsada. Las filas horizontales recuerdan su último elemento, y la página se
 * desplaza sola para que lo enfocado quede a la vista (la fila enfocada a ~1/4 de altura).
 */
var Nav = (function () {
  'use strict';
  var current = null;
  var scopes = [];      // diálogos abiertos: la navegación se limita al último

  function scope() { return scopes.length ? scopes[scopes.length - 1] : document.getElementById('app'); }
  function visible(el) { return el.offsetParent !== null || el === document.activeElement; }
  function list() {
    return Array.prototype.filter.call(scope().querySelectorAll('.focusable'), function (el) {
      return visible(el) && !el.classList.contains('disabled');
    });
  }
  function closest(el, cls) {
    while (el && el !== document) { if (el.classList && el.classList.contains(cls)) return el; el = el.parentNode; }
    return null;
  }

  function focus(el) {
    if (!el) return;
    if (current && current !== el) {
      current.classList.remove('focused');
      var bl; try { bl = new CustomEvent('navblur', { bubbles: false }); } catch (e0) { bl = document.createEvent('Event'); bl.initEvent('navblur', false, true); }
      current.dispatchEvent(bl);
      if (current.tagName === 'INPUT') current.blur();
    }
    current = el;
    el.classList.add('focused');
    var row = closest(el, 'hscroll');
    if (row) row._last = el;
    ensureVisible(el);
    var ev; try { ev = new CustomEvent('navfocus', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('navfocus', true, true); }
    el.dispatchEvent(ev);
  }

  function first(container) {
    var items = container ? Array.prototype.filter.call(container.querySelectorAll('.focusable'), visible) : list();
    return items[0] || null;
  }

  function overlap(a1, a2, b1, b2) {
    if (b2 < a1) return a1 - b2;
    if (b1 > a2) return b1 - a2;
    return 0;
  }

  function move(dir) {
    if (!current || !document.body.contains(current) || !visible(current)) { focus(first()); return !!current; }
    var r = current.getBoundingClientRect(), best = null, bestScore = Infinity;
    list().forEach(function (el) {
      if (el === current) return;
      var c = el.getBoundingClientRect(), primary, secondary;
      if (dir === 'left') { if (c.right > r.left + 2) return; primary = r.left - c.right; secondary = overlap(r.top, r.bottom, c.top, c.bottom); }
      else if (dir === 'right') { if (c.left < r.right - 2) return; primary = c.left - r.right; secondary = overlap(r.top, r.bottom, c.top, c.bottom); }
      else if (dir === 'up') { if (c.bottom > r.top + 2) return; primary = r.top - c.bottom; secondary = overlap(r.left, r.right, c.left, c.right); }
      else { if (c.top < r.bottom - 2) return; primary = c.top - r.bottom; secondary = overlap(r.left, r.right, c.left, c.right); }
      // A los lados, solo lo que está a la misma altura (si no, desde el final de una fila se
      // saltaba a la barra superior).
      if ((dir === 'left' || dir === 'right') && secondary > 0) return;
      var score = (dir === 'left' || dir === 'right') ? primary : primary * 1.5 + secondary;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    if (best && (dir === 'up' || dir === 'down')) {
      // Al entrar en otra fila, volver al elemento en el que se estaba en ella.
      var row = closest(best, 'hscroll'), curRow = closest(current, 'hscroll');
      if (row && row !== curRow && row._last && row.contains(row._last) && visible(row._last)) best = row._last;
      // Temporadas: la primera vez se entra por la primera.
      else if (row && row !== curRow && row.classList.contains('chips') && row.firstElementChild) best = row.firstElementChild;
    }
    // Subir a la barra superior: a la pestaña abierta, no a la que quede más cerca.
    if (best && dir === 'up' && closest(best, 'topbar-zone') && !closest(current, 'topbar-zone')) {
      var activeTab = document.querySelector('#topbar .tab.active');
      if (activeTab) best = activeTab;
    }
    if (best) { focus(best); return true; }
    // Sin nada a ese lado: el elemento puede reaccionar (p. ej. pasar de destacado).
    if ((dir === 'left' || dir === 'right') && current._side) { current._side(dir); return true; }
    return false;
  }

  /** Desplaza las filas y la página para que [el] se vea entero. */
  function ensureVisible(el) {
    var row = closest(el, 'hscroll');
    if (row) {
      var left = offsetIn(el, row).left, pad = 80;
      if (left - row.scrollLeft < pad) row.scrollLeft = Math.max(0, left - pad);
      else if (left + el.offsetWidth - row.scrollLeft > row.clientWidth - pad) row.scrollLeft = left + el.offsetWidth - row.clientWidth + pad;
    }
    var page = closest(el, 'vscroll');
    if (page) {
      var block = closest(el, 'nav-block') || el;
      var top = offsetIn(block, page).top;
      var target;
      if (block.getAttribute('data-top') === '1') target = 0;
      // Pantallas con panel de información arriba: la fila enfocada siempre a la misma altura.
      else if (page._focusTop) target = Math.max(0, top - page._focusTop);
      else if (top - page.scrollTop < 20 || top + block.offsetHeight - page.scrollTop > page.clientHeight - 20) {
        target = Math.max(0, top - page.clientHeight * 0.22);
      }
      if (target !== undefined) { page.scrollTop = target; if (page._onscroll) page._onscroll(); }
    }
  }

  function offsetIn(el, container) {
    var a = el.getBoundingClientRect(), b = container.getBoundingClientRect();
    var scale = (b.width / container.offsetWidth) || 1;  // en el navegador, #root está escalado
    return { left: (a.left - b.left) / scale + container.scrollLeft, top: (a.top - b.top) / scale + container.scrollTop };
  }

  function pushScope(el) { scopes.push(el); focus(first(el)); }
  function popScope(restore) { scopes.pop(); if (restore) focus(restore); }
  function inScope() { return scopes.length > 0; }

  return {
    focus: focus, move: move, first: first, current: function () { return current; }, ensureVisible: ensureVisible,
    pushScope: pushScope, popScope: popScope, inScope: inScope,
    reset: function () { current = null; }
  };
})();
