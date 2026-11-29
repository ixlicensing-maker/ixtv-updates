/*
 * Plataforma: Samsung (Tizen), LG (webOS) o navegador (para probar en el Mac).
 * Código en ES2015 sin async/await: funciona en teles desde 2018 (Tizen 4 / webOS 4).
 */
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
        'ChannelUp', 'ChannelDown', 'Info'];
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
