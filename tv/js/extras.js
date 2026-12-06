/*
 * Funciones de plataforma de streaming, con TMDB y lo que ya hay en la lista:
 *   · «Porque viste…»: recomendaciones de lo último que vio el perfil, solo con lo que hay en la lista.
 *   · Sagas: colecciones de TMDB (Harry Potter, Toy Story…) en orden, con lo que hay en la lista.
 *   · Próximamente: estrenos que llegan, con «Avísame cuando esté» (avisa al aparecer en la lista).
 *   · Nuevos episodios: categorías «en emisión» del proveedor y series de Continuar viendo con capítulos nuevos.
 *   · Recordatorios: «Avísame» en partidos y programas (solo los que pide el cliente).
 * Común a la app de las teles/web/ordenador y a la del iPhone (sin interfaz: la ponen ellas).
 */
var Extras = (function () {
  'use strict';
  var DAY = 24 * 3600000;

  function ok() { return !!(window.Popular && Popular.hasKey && Popular.hasKey()); }
  function lang() { return /^es/i.test(navigator.language || 'es') ? 'es-ES' : 'en-US'; }
  function region() { return /^es-ES/i.test(navigator.language || '') || /^es$/i.test(navigator.language || '') ? 'ES' : 'CO'; }

  /** Guarda en el aparato una consulta a TMDB [ttl] ms. */
  function cached(k, ttl, fn) {
    var c = Store.get(k, null);
    if (c && Date.now() - c.t < ttl && c.v) return Promise.resolve(c.v);
    if (!ok()) return Promise.resolve(c ? c.v : null);
    return fn().then(function (v) { if (v) Store.set(k, { t: Date.now(), v: v }); return v || (c ? c.v : null); }, function () { return c ? c.v : null; });
  }
  function trendOf(r) {
    var titles = [];
    [r.title, r.name, r.original_title, r.original_name].forEach(function (t) { var n = Popular.norm(t); if (n && titles.indexOf(n) < 0) titles.push(n); });
    var d = r.release_date || r.first_air_date || '';
    return { id: r.id, titles: titles, year: Number(String(d).substring(0, 4)) || 0 };
  }

  // ---------------------------------------------------------------- «Porque viste…»

  /** Lo último visto (películas y series), con su número de TMDB. */
  function seeds() {
    var pos = Store.get('pos', {}) || {}, out = [], seen = {};
    Object.keys(pos).map(function (k) { return pos[k]; }).filter(function (p) { return p && p.item; })
      .sort(function (a, b) { return (b.t || 0) - (a.t || 0); })
      .forEach(function (p) {
        var it = p.item, tv = it.type === 'episode', id = 0, name = '';
        if (tv) { id = Number(it.seriesTmdb) || 0; name = Titles.clean(it.seriesName || ''); }
        else if (it.type === 'movie') {
          id = Number(it.tmdb) || 0;
          if (!id && window.TmdbIds && Api.titleParse) { var tp = Api.titleParse(it); id = TmdbIds.peek('movie', tp.n, tp.y); }
          name = Titles.clean(it.name || '');
        }
        if (!id || !name || seen[(tv ? 't' : 'm') + id]) return;
        seen[(tv ? 't' : 'm') + id] = 1;
        out.push({ tv: tv, id: id, name: name.replace(/\s*[-–(]?\s*(?:19|20)\d{2}\)?\s*$/, '') });
      });
    return out;
  }

  /**
   * Filas «Porque viste X» ([max] filas; [kind] 'movie' | 'series' | null = las dos), cada una
   * { title, tv, items }. Solo títulos que hay en la lista y que el perfil no está viendo ya.
   */
  function because(kind, max) {
    var list = seeds().filter(function (s) { return !kind || (kind === 'series') === s.tv; });
    // Una de películas y una de series, alternadas.
    var m = list.filter(function (s) { return !s.tv; }), t = list.filter(function (s) { return s.tv; }), pick = [];
    for (var i = 0; pick.length < (max || 2) && (i < m.length || i < t.length); i++) { if (m[i]) pick.push(m[i]); if (t[i] && pick.length < (max || 2)) pick.push(t[i]); }
    var watching = {};
    Object.keys(Store.get('pos', {}) || {}).forEach(function (k) { watching[k] = 1; });
    return Promise.all(pick.map(function (s) {
      var path = '/' + (s.tv ? 'tv' : 'movie') + '/' + s.id + '/recommendations';
      return cached('recs:' + (s.tv ? 't' : 'm') + s.id, 3 * DAY, function () {
        return Promise.all([1, 2].map(function (pg) { return Popular.tmdb(path, { language: lang(), page: pg }); })).then(function (r) {
          var items = [];
          r.forEach(function (d) { ((d && d.results) || []).forEach(function (x) { items.push(trendOf(x)); }); });
          return items.length ? items : null;
        });
      }).then(function (trend) {
        if (!trend || !trend.length) return null;
        return Popular.match(trend, s.tv, 24, false).then(function (items) {
          items = items.filter(function (it) { return Number(it.tmdb) !== s.id && !watching[(it.type === 'series' ? 'series' : 'movie') + ':' + it.id]; });
          return items.length >= 4 ? { title: 'Porque viste «' + s.name + '»', tv: s.tv, items: items } : null;
        });
      }, function () { return null; });
    })).then(function (rows) { return rows.filter(Boolean); });
  }

  // ---------------------------------------------------------------- sagas

  var SAGAS = ['Harry Potter', 'Star Wars', 'Fast & Furious', 'Toy Story', 'Jurassic Park', 'Jurassic World', 'John Wick', 'The Avengers',
    'Spider-Man (MCU)', 'Spider-Man', 'The Amazing Spider-Man', 'Shrek', 'The Matrix', 'The Lord of the Rings', 'The Hobbit', 'Mission: Impossible',
    'Pirates of the Caribbean', 'The Hunger Games', 'The Twilight', 'Despicable Me', 'Minions', 'Ice Age', 'Indiana Jones', 'Back to the Future',
    'Rocky', 'Creed', 'The Dark Knight', 'Transformers', 'Kung Fu Panda', 'Frozen', 'Madagascar', 'The Bourne', 'The Terminator', 'Alien',
    'Planet of the Apes', 'The Conjuring', 'Annabelle', 'Insidious', 'Saw', 'Scream', 'Iron Man', 'Captain America', 'Thor', 'Guardians of the Galaxy',
    'Deadpool', 'X-Men', 'Jumanji', 'How to Train Your Dragon', 'Cars', 'The Incredibles', 'Finding Nemo', 'Mad Max', 'Kill Bill', "Ocean's",
    'The Hangover', 'Bad Boys', 'Men in Black', 'Die Hard', 'Rambo', 'Dune', 'Avatar', 'Godzilla', 'Venom', 'Final Destination', 'Paddington',
    'Inside Out', 'Monsters, Inc.', 'Hotel Transylvania', 'The Lion King', 'Kingsman', 'The Expendables', 'Taken', 'Now You See Me', 'The Equalizer',
    'Sherlock Holmes', 'Top Gun', 'Ghostbusters', 'Toy Story', 'Puss in Boots', 'Sing', 'The Secret Life of Pets', 'Coco'];

  /** Colecciones de TMDB (se buscan una vez por semana, poco a poco). */
  function sagaList() {
    return cached('sagas:v1', 7 * DAY, function () {
      var out = [], seen = {}, i = 0;
      function next() {
        if (i >= SAGAS.length) return Promise.resolve(out.length ? out : null);
        var q = SAGAS[i++];
        return Popular.tmdb('/search/collection', { query: q, language: lang() }).then(function (d) {
          var c = d && d.results && d.results[0];
          if (!c || seen[c.id]) return null;
          seen[c.id] = 1;
          return Popular.tmdb('/collection/' + c.id, { language: lang() }).then(function (col) {
            var parts = ((col && col.parts) || []).filter(function (p) { return p.release_date; })
              .sort(function (a, b) { return String(a.release_date).localeCompare(String(b.release_date)); });
            if (parts.length < 2) return;
            out.push({ id: c.id, name: String((col && col.name) || c.name || q).replace(/\s*[-–:]?\s*(Colecci[oó]n|Collection|Saga)\s*$/i, '').replace(/[\s:–-]+$/, '').replace(/^(Colecci[oó]n|Saga)\s*(de\s*)?/i, ''),
              poster: (col && col.poster_path) || c.poster_path || '', backdrop: (col && col.backdrop_path) || c.backdrop_path || '', parts: parts.map(trendOf) });
          });
        }).then(next, next);
      }
      return next();
    });
  }

  /** Sagas que hay en la lista (al menos 2 películas), cada una { name, poster, backdrop, items } en orden. */
  function sagas() {
    return sagaList().then(function (list) {
      if (!list) return [];
      return Promise.all(list.map(function (s) {
        return Popular.match(s.parts, false, 40, false).then(function (items) {
          return items.length >= 2 ? { id: s.id, name: s.name, items: items, total: s.parts.length,
            poster: s.poster ? 'https://image.tmdb.org/t/p/w342' + s.poster : (items[0].icon || ''),
            backdrop: s.backdrop ? 'https://image.tmdb.org/t/p/w780' + s.backdrop : '' } : null;
        });
      })).then(function (r) { return r.filter(Boolean).sort(function (a, b) { return b.items.length - a.items.length; }); });
    }, function () { return []; });
  }

  // ---------------------------------------------------------------- próximamente

  /** Estrenos que llegan (cine y series), { tmdb, tv, title, poster, backdrop, date, plot, titles, year }. */
  function upcoming(tv) {
    var today = new Date().toISOString().slice(0, 10);
    return cached('upcoming:' + (tv ? 'tv' : 'movie') + ':' + region(), DAY, function () {
      var calls = [1, 2].map(function (pg) {
        return tv ? Popular.tmdb('/discover/tv', { language: lang(), sort_by: 'popularity.desc', 'first_air_date.gte': today, page: pg, with_original_language: '' })
          : Popular.tmdb('/movie/upcoming', { language: lang(), region: region(), page: pg });
      });
      return Promise.all(calls).then(function (r) {
        var out = [], seen = {};
        r.forEach(function (d) {
          ((d && d.results) || []).forEach(function (x) {
            var date = x.release_date || x.first_air_date || '';
            if (seen[x.id] || !date || date < today || !x.poster_path) return;
            seen[x.id] = 1;
            var t = trendOf(x);
            out.push({ tmdb: x.id, tv: !!tv, title: x.title || x.name || '', poster: 'https://image.tmdb.org/t/p/w342' + x.poster_path,
              backdrop: x.backdrop_path ? 'https://image.tmdb.org/t/p/w780' + x.backdrop_path : '', date: date, plot: x.overview || '',
              titles: t.titles, year: t.year, pop: x.popularity || 0 });
          });
        });
        out.sort(function (a, b) { return a.date.localeCompare(b.date); });
        return out.length ? out.slice(0, 30) : null;
      });
    }).then(function (l) { return l || []; });
  }
  function dateText(d) {
    var x = new Date(d + 'T12:00:00');
    return isNaN(x) ? d : x.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  }

  // «Avísame cuando esté»: se guarda y, cuando aparece en la lista, se avisa una vez.
  function watchKey(u) { return (u.tv ? 't' : 'm') + u.tmdb; }
  function watching(u) { return !!(Store.get('watchfor', {}) || {})[watchKey(u)]; }
  function toggleWatch(u) {
    var all = Store.get('watchfor', {}) || {}, k = watchKey(u);
    if (all[k]) delete all[k];
    else all[k] = { tmdb: u.tmdb, tv: u.tv, title: u.title, titles: u.titles, year: u.year, at: Date.now() };
    Store.set('watchfor', all);
    return !!all[k];
  }
  /** Lo pedido que ya está en la lista: [{ title, item }] (y se deja de vigilar). */
  function arrived() {
    var all = Store.get('watchfor', {}) || {}, keys = Object.keys(all);
    if (!keys.length) return Promise.resolve([]);
    return Promise.all(keys.map(function (k) {
      var w = all[k];
      return Popular.match([{ id: w.tmdb, titles: w.titles || [], year: w.year || 0 }], w.tv, 1, false).then(function (r) {
        return r[0] ? { key: k, title: w.title, item: r[0] } : null;
      }, function () { return null; });
    })).then(function (r) {
      r = r.filter(Boolean);
      if (r.length) { r.forEach(function (x) { delete all[x.key]; }); Store.set('watchfor', all); }
      return r;
    });
  }

  // ---------------------------------------------------------------- nuevos episodios

  var AIRING = /(emisi|en curso|on ?air|airing|nuevos? cap|ultimos? cap|estrenos? (de )?series|semanal)/;
  function normName(s) { s = String(s || '').toLowerCase(); try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* nada */ } return s; }
  function epCount(info) { return (info.seasons || []).reduce(function (n, s) { return n + (s.episodes || []).length; }, 0); }

  /**
   * Series con capítulos nuevos: primero las de Continuar viendo que tienen más capítulos que la
   * última vez (marcadas con _newEps), luego las de las categorías «en emisión» del proveedor.
   */
  function newEpisodes() {
    var counts = Store.get('epcount', {}) || {};
    var series = {};
    Store.continueWatching('episode').forEach(function (p) { if (p.item && p.item.seriesId) series[p.item.seriesId] = 1; });
    var ids = Object.keys(series).slice(0, 12);
    var check = Promise.all(ids.map(function (sid) {
      var c = counts[sid];
      if (c && Date.now() - (c.t || 0) < 6 * 3600000 && !c.isNew) return Promise.resolve(null);
      return Api.seriesInfo(sid).then(function (info) {
        var n = epCount(info);
        if (!c) { counts[sid] = { n: n, t: Date.now() }; return null; }
        var isNew = n > c.n || c.isNew;
        counts[sid] = { n: c.isNew ? c.n : c.n, seen: n, t: Date.now(), isNew: isNew, added: Math.max(0, n - c.n) };
        return isNew ? sid : null;
      }, function () { return null; });
    })).then(function (r) { Store.set('epcount', counts); return r.filter(Boolean); });
    var cats = Api.categories('series').then(function (cs) {
      return cs.filter(function (c) { return AIRING.test(normName(c.name)); }).slice(0, 3);
    }, function () { return []; });
    return Promise.all([check, cats, Api.seriesList(null).then(null, function () { return []; })]).then(function (r) {
      var all = r[2], byId = {};
      all.forEach(function (s) { byId[s.id] = s; });
      var out = [], used = {};
      r[0].forEach(function (sid) {
        var s = byId[sid];
        if (!s || used[sid]) return;
        used[sid] = 1;
        s._newEps = (counts[sid] && counts[sid].added) || 1;
        out.push(s);
      });
      return Promise.all(r[1].map(function (c) { return Api.seriesList(c.id).then(null, function () { return []; }); })).then(function (lists) {
        [].concat.apply([], lists).forEach(function (s) { if (!used[s.id]) { used[s.id] = 1; out.push(s); } });
        return out.slice(0, 40);
      });
    });
  }
  /** Al abrir la serie: deja de marcarse como con capítulos nuevos. */
  function seenSeries(sid, info) {
    var counts = Store.get('epcount', {}) || {};
    if (!counts[sid] || !counts[sid].isNew) return;
    counts[sid] = { n: info ? epCount(info) : (counts[sid].seen || counts[sid].n), t: Date.now() };
    Store.set('epcount', counts);
  }

  // ---------------------------------------------------------------- recordatorios

  /** Recordatorio { id, title, at (ms), kind: 'match' | 'tv', data } (avisa 5 min antes). */
  function reminders() { return Store.get('reminders', []) || []; }
  function hasReminder(id) { return reminders().some(function (r) { return r.id === id; }); }
  function toggleReminder(r) {
    var all = reminders().filter(function (x) { return x.at > Date.now() - 3 * 3600000; });
    var had = all.some(function (x) { return x.id === r.id; });
    all = had ? all.filter(function (x) { return x.id !== r.id; }) : all.concat([r]);
    Store.set('reminders', all);
    return !had;
  }
  var timer = null;
  /** Llama a [fn](recordatorio) cuando toca (5 min antes de empezar). */
  function watchReminders(fn) {
    clearInterval(timer);
    var tick = function () {
      var now = Date.now(), all = reminders(), due = all.filter(function (r) { return r.at - 5 * 60000 <= now; });
      if (!due.length) return;
      Store.set('reminders', all.filter(function (r) { return due.indexOf(r) < 0; }));
      due.forEach(function (r) { if (now - r.at < 2 * 3600000) fn(r); });
    };
    timer = setInterval(tick, 30000);
    setTimeout(tick, 3000);
  }

  // ---------------------------------------------------------------- búsqueda por voz

  /** Dictado del navegador (Chrome, Edge, Safari en iPhone/iPad/Mac). Nada en las teles ni en la app de ordenador. */
  function voiceAvailable() {
    if (window.IxDesktop || (window.Platform && !Platform.isBrowser)) return false;
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }
  var rec = null;
  /** Escucha una frase: [onText](texto, final), [onEnd](error | null). Llamarla otra vez para parar. */
  function listen(onText, onEnd) {
    if (rec) { try { rec.stop(); } catch (e) { /* nada */ } rec = null; return false; }
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) { onEnd('unsupported'); return false; }
    var r = new R(), err = null;
    rec = r;
    r.lang = /^en/i.test(navigator.language || '') ? navigator.language : 'es-ES';
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = function (e) {
      var t = '', fin = false;
      for (var i = e.resultIndex; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) fin = true; }
      onText(t.trim(), fin);
    };
    r.onerror = function (e) { err = e.error || 'error'; };
    r.onend = function () { if (rec === r) rec = null; onEnd(err); };
    try { r.start(); } catch (e) { rec = null; onEnd('error'); return false; }
    return true;
  }
  function voiceError(code) {
    return code === 'not-allowed' || code === 'service-not-allowed' ? 'Permite el micrófono para buscar por voz'
      : code === 'no-speech' ? 'No te hemos oído. Prueba otra vez.' : code === 'network' ? 'La búsqueda por voz necesita internet' : 'No se pudo usar el micrófono';
  }

  return { voiceAvailable: voiceAvailable, listen: listen, voiceError: voiceError, because: because, sagas: sagas, upcoming: upcoming, dateText: dateText, watching: watching, toggleWatch: toggleWatch, arrived: arrived,
    newEpisodes: newEpisodes, seenSeries: seenSeries, reminders: reminders, hasReminder: hasReminder, toggleReminder: toggleReminder,
    watchReminders: watchReminders };
})();
