/*
 * Plataforma: Samsung (Tizen), LG (webOS) o navegador (para probar en el Mac).
 * Código en ES2015 sin async/await: funciona en teles desde 2018 (Tizen 4 / webOS 4).
 */
/*
 * Samsung aplica a las apps una política de seguridad (CSP) que ignora los style="…" escritos en
 * el HTML y los onerror="…". La app escribe data-style="…" y aquí se aplica con JavaScript (eso sí
 * está permitido); las imágenes con data-hide-err se quitan si no cargan.
 */
(function () {
  'use strict';
  function apply(el) { el.style.cssText = el.getAttribute('data-style'); el.removeAttribute('data-style'); }
  function fix(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.hasAttribute('data-style')) apply(node);
    var list = node.querySelectorAll('[data-style]');
    for (var i = 0; i < list.length; i++) apply(list[i]);
  }
  window.IxStyles = fix;
  if (window.MutationObserver) {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) fix(added[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG' && t.hasAttribute('data-hide-err') && t.parentNode) t.parentNode.removeChild(t);
  }, true);
})();

var Platform = (function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var isTizen = typeof window.tizen !== 'undefined' || /Tizen/i.test(ua);
  var isWebOS = typeof window.webOS !== 'undefined' || typeof window.PalmSystem !== 'undefined' || /Web0S|webOS/i.test(ua);
  var isBrowser = !isTizen && !isWebOS;

  // Códigos de tecla del mando. Atrás: Samsung 10009, LG 461; en el navegador, Escape o Retroceso.
  var KEYS = {
    LEFT: [37], UP: [38], RIGHT: [39], DOWN: [40], ENTER: [13],
    BACK: [10009, 461, 27, 8],
    PLAYPAUSE: [10252, 179, 32],
    PLAY: [415, 250], PAUSE: [19],
    STOP: [413, 178],
    FF: [417, 228], RW: [412, 227],
    CHUP: [427, 33], CHDOWN: [428, 34],
    INFO: [457, 73]
  };

  function is(code, name) { return KEYS[name].indexOf(code) >= 0; }

  function init() {
    if (isTizen && window.tizen && tizen.tvinputdevice) {
      // Samsung solo envía a la app las teclas multimedia que se registran.
      var keys = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind',
        'ChannelUp', 'ChannelDown', 'Info', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      keys.forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* no existe en este modelo */ } });
    }
    if (isBrowser) document.body.classList.add('browser');
  }

  function exit() {
    try {
      if (isTizen) { tizen.application.getCurrentApplication().exit(); return; }
      if (isWebOS && window.webOS && webOS.platformBack) { webOS.platformBack(); return; }
    } catch (e) { /* sigue */ }
    window.close();
  }

  return { isTizen: isTizen, isWebOS: isWebOS, isBrowser: isBrowser, is: is, init: init, exit: exit, name: isTizen ? 'Samsung' : isWebOS ? 'LG' : 'Navegador' };
})();
