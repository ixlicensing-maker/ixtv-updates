/*
 * Pestaña «Inicio»: destacado a pantalla completa (tendencias de películas y series), un único
 * bloque de Deportes (fútbol, NBA y NFL en vivo y próximos, con filtros), Continuar viendo,
 * Mi lista, Top 10, novedades y eventos especiales.
 * Los marcadores vienen de ESPN (sin clave). Al pulsar un partido se buscan los canales de la
 * lista que suelen emitir esa competición.
 */
var Sports = (function () {
  'use strict';
  var BASE = 'https://site.api.espn.com/apis/site/v2/sports/';
  // Competiciones: ruta de ESPN, grupo (filtro) y palabras para encontrar el canal en la lista.
  var WIN = ['win sport', 'win+', 'winsport'];
  var LEAGUES = [
    { id: 'soccer/col.1', name: 'Liga BetPlay', group: 'col', ch: WIN },
    { id: 'soccer/col.2', name: 'Torneo BetPlay', group: 'col', ch: WIN },
    { id: 'soccer/col.copa', name: 'Copa Colombia', group: 'col', ch: WIN },
    { id: 'soccer/esp.1', name: 'LaLiga', group: 'eur', ch: ['laliga', 'la liga', 'dazn', 'movistar'] },
    { id: 'soccer/uefa.champions', name: 'Champions League', group: 'eur', ch: ['champions', 'liga de campeones', 'movistar', 'espn', 'tnt sport'] },
    { id: 'soccer/eng.1', name: 'Premier League', group: 'eur', ch: ['premier', 'dazn', 'espn', 'sky sport'] },
    { id: 'soccer/conmebol.libertadores', name: 'Libertadores', group: 'lat', ch: ['libertadores', 'espn', 'fox sport', 'dsports', 'directv sport', 'paramount'] },
    { id: 'soccer/conmebol.sudamericana', name: 'Sudamericana', group: 'lat', ch: ['sudamericana', 'espn', 'dsports', 'directv sport'] },
    { id: 'soccer/arg.1', name: 'Liga Argentina', group: 'lat', ch: ['tnt sport', 'espn premium', 'tyc', 'espn'] },
    { id: 'soccer/mex.1', name: 'Liga MX', group: 'lat', ch: ['tudn', 'fox sport', 'espn', 'azteca', 'canal 5', 'televisa'] },
    { id: 'soccer/bra.1', name: 'Brasileirão', group: 'lat', ch: ['premiere', 'sportv', 'globo', 'espn'] },
    { id: 'soccer/chi.1', name: 'Liga de Chile', group: 'lat', ch: ['tnt sport'] },
    { id: 'soccer/per.1', name: 'Liga 1 Perú', group: 'lat', ch: ['liga 1', 'gol peru', 'l1max'] },
    { id: 'soccer/ecu.1', name: 'LigaPro', group: 'lat', ch: ['gol tv', 'golty', 'ecdf', 'zapping'] },
    { id: 'soccer/ita.1', name: 'Serie A', group: 'eur', ch: ['serie a', 'espn', 'dazn'] },
    { id: 'soccer/ger.1', name: 'Bundesliga', group: 'eur', ch: ['bundesliga', 'espn', 'movistar', 'dazn'] },
    { id: 'soccer/fra.1', name: 'Ligue 1', group: 'eur', ch: ['ligue 1', 'dazn', 'espn', 'movistar'] },
    { id: 'soccer/uefa.europa', name: 'Europa League', group: 'eur', ch: ['europa league', 'movistar', 'espn'] },
    { id: 'basketball/nba', name: 'NBA', group: 'nba', sport: 'nba', ch: ['nba', 'espn', 'dazn', 'movistar', 'tnt sport'] },
    { id: 'football/nfl', name: 'NFL', group: 'nfl', sport: 'nfl', ch: ['nfl', 'espn', 'dazn', 'fox sport', 'cbs', 'nbc'] }
  ];
  LEAGUES.forEach(function (l, i) { l.order = i; l.sport = l.sport || 'soccer'; });
  /** Filtros del bloque de Deportes. */
  var FILTERS = [
    { id: 'all', label: 'Todo' },
    { id: 'live', label: 'En vivo' },
    { id: 'col', label: 'Colombia' },
    { id: 'lat', label: 'Latinoamérica' },
    { id: 'eur', label: 'Europa' },
    { id: 'nba', label: 'NBA' },
    { id: 'nfl', label: 'NFL' }
  ];
  var cache = { at: 0, list: null, pending: null };

  function get(url) {
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('GET', url, true);
      x.timeout = 12000;
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) { /* nada */ } resolve(x.status === 200 ? d : null); };
      x.onerror = x.ontimeout = function () { resolve(null); };
      try { x.send(); } catch (e) { resolve(null); }
    });
  }

  function team(c) {
    var t = (c && c.team) || {};
    return { name: t.shortDisplayName || t.displayName || t.name || '', full: t.displayName || t.name || '', id: String(t.id || ''),
      abbr: t.abbreviation || '', logo: t.logo || (t.logos && t.logos[0] && t.logos[0].href) || '',
      score: c && c.score != null ? String(c.score && c.score.displayValue != null ? c.score.displayValue : c.score) : '' };
  }

  function parse(league, data) {
    var out = [];
    ((data && data.events) || []).forEach(function (e) {
      var comp = (e.competitions || [])[0] || {};
      var cs = comp.competitors || [];
      var home = null, away = null;
      cs.forEach(function (c) { if (c.homeAway === 'home') home = c; else away = c; });
      if (!home || !away) { home = cs[0]; away = cs[1]; }
      var status = e.status || {}, st = status.type || {};
      var venue = comp.venue || e.venue || {};
      out.push({
        id: league.id + ':' + e.id, eid: String(e.id), league: league, date: Date.parse(e.date) || 0,
        state: st.state || 'pre',               // pre | in | post
        clock: league.sport === 'soccer' ? (status.displayClock || st.shortDetail || '') : (st.shortDetail || status.displayClock || ''),
        detail: st.detail || st.shortDetail || '',
        home: team(home), away: team(away),
        venue: venue.fullName || venue.displayName || ''
      });
    });
    return out;
  }

  /** Partidos de todas las competiciones (en caché un minuto). */
  function all(force) {
    if (!force && cache.list && Date.now() - cache.at < 60000) return Promise.resolve(cache.list);
    if (cache.pending) return cache.pending;
    cache.pending = Promise.all(LEAGUES.map(function (l) {
      return get(BASE + l.id + '/scoreboard?lang=es&region=co').then(function (d) { return parse(l, d); });
    })).then(function (lists) {
      var list = [].concat.apply([], lists);
      cache = { at: Date.now(), list: list, pending: null };
      return list;
    }, function () { cache.pending = null; return cache.list || []; });
    return cache.pending;
  }

  /**
   * Solo lo que interesa: en juego y próximos (36 h). Primero lo que está en juego (por
   * importancia de la competición) y luego por hora de inicio.
   */
  function pick(list, filter) {
    var now = Date.now();
    return list.filter(function (m) {
      if (m.state === 'post') return false;
      if (m.state === 'pre' && m.date - now > 36 * 3600000) return false;
      if (filter === 'live') return m.state === 'in';
      return filter === 'all' || m.league.group === filter;
    }).sort(function (a, b) {
      if (a.state !== b.state) return a.state === 'in' ? -1 : 1;
      if (a.state === 'in') return a.league.order - b.league.order;
      return a.date - b.date || a.league.order - b.league.order;
    });
  }

  function norm(s) {
    s = String(s || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* tele antigua */ }
    return s;
  }

  // Palabras que no sirven para reconocer a un equipo en el nombre de un canal.
  var STOP = ['club', 'deportivo', 'deportes', 'atletico', 'athletic', 'real', 'city', 'united', 'sporting', 'fc', 'cf', 'sc', 'ac', 'cd',
    'de', 'del', 'la', 'el', 'los', 'las', 'san', 'santa', 'union', 'new', 'york', 'state', 'the', 'saint', 'st'];
  function words(s) { return norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); }
  /** Palabras que identifican a un equipo («Celta Vigo» → celta, vigo). */
  function teamWords(t) {
    var all = words(t.full + ' ' + t.name), out = [];
    all.forEach(function (w) { if (w.length >= 4 && STOP.indexOf(w) < 0 && out.indexOf(w) < 0) out.push(w); });
    if (!out.length) all.forEach(function (w) { if (w.length >= 3 && out.indexOf(w) < 0) out.push(w); });
    return out;
  }
  function hasTeam(nameWords, tw) { return tw.some(function (w) { return nameWords.indexOf(w) >= 0; }); }

  // Prefijo de país/idioma del canal («UK |», «PT:»…): los que no son en español.
  var NOT_ES = ['UK', 'GB', 'EN', 'ENG', 'US', 'USA', 'CA', 'PT', 'BR', 'FR', 'IT', 'DE', 'NL', 'BE', 'PL', 'TR', 'ARAB', 'AF', 'IN', 'RU', 'SE',
    'NO', 'DK', 'GR', 'RO', 'AL', 'EXYU', 'HR', 'RS', 'BG', 'HU', 'CZ', 'SK', 'IL', 'IR', 'PK', 'CH', 'AT', 'IE', 'AU', 'NZ', 'ZA'];
  function spanish(c) {
    var m = /^\s*[\[(]?\s*([A-Za-z]{2,4})\s*[\])]?\s*[|:\-–]/.exec(c.name || '');
    if (m && NOT_ES.indexOf(m[1].toUpperCase()) >= 0) return false;
    if (/\b(english|portugues|francais|italiano|deutsch)\b/i.test(c.name || '')) return false;
    return true;
  }

  /** Canal que el cliente eligió para una competición («Usar siempre para LaLiga»). */
  function favChannel(league, name) {
    var all = Store.get('sportsCh', {}) || {};
    if (name === undefined) return all[league.id] || '';
    all[league.id] = name; Store.set('sportsCh', all);
    return name;
  }

  /**
   * Canales que emiten el partido, ordenados: el elegido para la competición, los canales de
   * evento (el nombre trae a los dos equipos), los que traen a uno, y los de la competición.
   * Devuelve [{ c, why, ppv, es }].
   */
  function rank(match, channels) {
    var keys = match.league.ch.map(norm);
    var hw = teamWords(match.home), aw = teamWords(match.away);
    var fav = norm(favChannel(match.league));
    var out = [];
    channels.forEach(function (c) {
      var clean = Titles.clean(c.name), n = norm(clean), nw = words(clean);
      var s = 0, why = '';
      var h = hasTeam(nw, hw), a = hasTeam(nw, aw);
      if (h && a) { s = 1000; why = 'Canal de evento · el nombre incluye a ambos equipos'; }
      else if (h || a) { s = 400; why = 'El nombre incluye a ' + (h ? match.home.name : match.away.name); }
      var ks = 0;
      keys.forEach(function (k, i) { if (n.indexOf(k) >= 0) ks = Math.max(ks, 60 - Math.min(i, 6) * 5); });
      if (ks) { s += ks; if (!why) why = 'Suele emitir ' + match.league.name; }
      if (fav && norm(clean) === fav) { s += 5000; why = 'Tu canal para ' + match.league.name; }
      if (!s) return;
      if (/\b(fhd|hd|4k|uhd)\b/.test(n)) s += 2;
      out.push({ c: c, s: s, why: why, ppv: /\b(ppv|evento|event)\b/i.test(c.name || '') || h && a, es: spanish(c) });
    });
    out.sort(function (x, y) { return y.s - x.s; });
    return out;
  }
  function channelsFor(match, channels) { return rank(match, channels).slice(0, 12).map(function (x) { return x.c; }); }

  // ---------------------------------------------------------------- ficha del partido (ESPN)
  var SOCCER_STATS = { possessionPct: 'Posesión', totalShots: 'Tiros', shotsOnTarget: 'Tiros a puerta', wonCorners: 'Córners',
    foulsCommitted: 'Faltas', yellowCards: 'Tarjetas amarillas', redCards: 'Tarjetas rojas', offsides: 'Fueras de juego', saves: 'Paradas',
    accuratePasses: 'Pases precisos', totalPasses: 'Pases', passPct: 'Precisión de pase', effectiveTackles: 'Entradas ganadas',
    totalCrosses: 'Centros', interceptions: 'Intercepciones', totalClearance: 'Despejes' };
  var EVENT_KIND = [
    [/own.?goal|autogol/i, 'own', 'Autogol'], [/penalty.*(goal|scored)|penal.*gol/i, 'goal', 'Gol de penal'], [/goal|gol/i, 'goal', 'Gol'],
    [/penalty.*(miss|saved)|penal.*(fall|ataj)/i, 'miss', 'Penal fallado'], [/yellow.*red|segunda amarilla/i, 'red', 'Expulsión'],
    [/red|roja/i, 'red', 'Tarjeta roja'], [/yellow|amarilla/i, 'yellow', 'Tarjeta amarilla'], [/substitut|cambio/i, 'sub', 'Cambio'],
    [/half.?time|medio tiempo|descanso/i, 'half', 'Medio tiempo'], [/full.?time|end|final/i, 'end', 'Final'], [/kick.?off|start|inicio/i, 'start', 'Comienza el partido'],
    [/var/i, 'var', 'Revisión del VAR']
  ];
  function kindOf(ev) {
    var t = ((ev.type && (ev.type.type || ev.type.text)) || '') + ' ' + (ev.text || '');
    for (var i = 0; i < EVENT_KIND.length; i++) if (EVENT_KIND[i][0].test(t)) return { k: EVENT_KIND[i][1], label: EVENT_KIND[i][2] };
    return { k: 'other', label: (ev.type && ev.type.text) || '' };
  }
  function athlete(p) { var a = p && (p.athlete || p); return (a && (a.displayName || a.shortName || a.fullName)) || ''; }
  function arrOf(x) { return Array.isArray(x) ? x : []; }

  /** Resumen de un partido: marcador, minuto a minuto, estadísticas, alineaciones, tabla, forma, líderes. */
  function summary(match) {
    return get(BASE + match.league.id + '/summary?event=' + encodeURIComponent(match.eid) + '&lang=es&region=co').then(function (d) {
      if (!d) return null;
      var out = { events: [], stats: [], lineups: [], table: null, form: [], leaders: [], scorers: [] };
      var hid = match.home.id, aid = match.away.id;
      var comp = (d.header && d.header.competitions && d.header.competitions[0]) || null;
      if (comp) {
        var st = comp.status || {}, ty = st.type || {};
        out.state = ty.state || match.state;
        out.clock = match.league.sport === 'soccer' ? (st.displayClock || ty.shortDetail || '') : (ty.shortDetail || st.displayClock || '');
        out.detail = ty.detail || ty.shortDetail || '';
        arrOf(comp.competitors).forEach(function (c) {
          var sc = c.score != null ? String(c.score && c.score.displayValue != null ? c.score.displayValue : c.score) : '';
          var id = String((c.team && c.team.id) || c.id || '');
          if (c.homeAway === 'home') { out.homeScore = sc; if (id) hid = id; } else { out.awayScore = sc; if (id) aid = id; }
        });
      }
      var side = function (t) { var id = String((t && (t.id || (t.team && t.team.id))) || ''); return id && id === hid ? 'home' : id && id === aid ? 'away' : ''; };
      out.side = side;
      // Minuto a minuto (fútbol): goles, tarjetas, cambios, descanso. Lo último arriba.
      arrOf(d.keyEvents).forEach(function (ev) {
        var k = kindOf(ev), ps = arrOf(ev.participants).map(athlete).filter(Boolean);
        var min = (ev.clock && ev.clock.displayValue) || '';
        var title = k.label, sub = '';
        var team = (ev.team && (ev.team.displayName || ev.team.shortDisplayName)) || '';
        if (k.k === 'goal' || k.k === 'own') { title += ps[0] ? ' · ' + ps[0] : ''; sub = team + (ps[1] ? ' · asistencia de ' + ps[1] : ''); }
        else if (k.k === 'sub') { title += ps.length > 1 ? ' · ' + ps[1] + ' ⇄ ' + ps[0] : ps[0] ? ' · ' + ps[0] : ''; sub = team; }
        else if (k.k === 'yellow' || k.k === 'red' || k.k === 'miss') { title += ps[0] ? ' · ' + ps[0] : ''; sub = team; }
        else if (k.k === 'other') { title = ev.shortText || ev.text || title; sub = team; }
        if (!title) return;
        out.events.push({ min: min, k: k.k, title: title, sub: sub, side: side(ev.team) });
        if ((k.k === 'goal' || k.k === 'own') && ps[0]) out.scorers.push({ side: side(ev.team), name: ps[0], min: min });
      });
      // NBA / NFL: jugadas de anotación (o las últimas jugadas).
      if (!out.events.length) {
        var plays = arrOf(d.scoringPlays).length ? arrOf(d.scoringPlays) : arrOf(d.plays).slice(-40);
        plays.forEach(function (pl) {
          var per = pl.period && pl.period.number ? (match.league.sport === 'nba' ? 'C' : 'Q') + pl.period.number + ' ' : '';
          out.events.push({ min: per + ((pl.clock && pl.clock.displayValue) || ''), k: pl.scoringPlay !== false && d.scoringPlays ? 'score' : 'play',
            title: pl.text || (pl.type && pl.type.text) || '', sub: (pl.team && (pl.team.displayName || '')) || (pl.awayScore != null ? pl.awayScore + ' – ' + pl.homeScore : ''),
            side: side(pl.team) });
        });
      }
      out.events.reverse();
      // Estadísticas por equipo.
      var bt = arrOf(d.boxscore && d.boxscore.teams), byS = {};
      bt.forEach(function (t) {
        var sd = side(t.team) || (t.homeAway === 'home' ? 'home' : t.homeAway === 'away' ? 'away' : '');
        arrOf(t.statistics).forEach(function (x) {
          var key = x.name || x.label;
          if (!key || x.displayValue == null) return;
          var row = byS[key] || (byS[key] = { key: x.name || '', label: SOCCER_STATS[x.name] || x.label || x.name, home: '', away: '', order: Object.keys(byS).length });
          row[sd || (row.home === '' ? 'home' : 'away')] = String(x.displayValue);
        });
      });
      var known = Object.keys(SOCCER_STATS);
      out.stats = Object.keys(byS).map(function (k) { return byS[k]; })
        .filter(function (r) { return r.home !== '' || r.away !== ''; })
        .sort(function (a, b) {
          var ia = known.indexOf(a.key), ib = known.indexOf(b.key);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.order - b.order;
        }).slice(0, 16);
      // Alineaciones.
      arrOf(d.rosters).forEach(function (r) {
        var sd = side(r.team) || r.homeAway || '';
        var pl = arrOf(r.roster).map(function (x) {
          return { num: x.jersey || '', name: athlete(x), pos: (x.position && (x.position.abbreviation || x.position.name)) || '', starter: !!x.starter,
            off: !!x.subbedOut, on: !!x.subbedIn };
        }).filter(function (x) { return x.name; });
        if (pl.length) out.lineups.push({ side: sd, team: (r.team && r.team.displayName) || '', formation: r.formation || '', starters: pl.filter(function (x) { return x.starter; }), subs: pl.filter(function (x) { return !x.starter; }) });
      });
      out.lineups.sort(function (a, b) { return (a.side === 'home' ? 0 : 1) - (b.side === 'home' ? 0 : 1); });
      // Tabla.
      var groups = arrOf(d.standings && d.standings.groups);
      groups.some(function (g) {
        var entries = arrOf(g.standings && g.standings.entries);
        if (!entries.length) return false;
        var names = [match.home.full, match.home.name, match.away.full, match.away.name].map(norm);
        var hasUs = entries.some(function (e) { return names.indexOf(norm(typeof e.team === 'string' ? e.team : (e.team && e.team.displayName))) >= 0; });
        if (groups.length > 1 && !hasUs) return false;
        var soccer = match.league.sport === 'soccer';
        var cols = soccer ? [['gamesPlayed', 'PJ'], ['wins', 'G'], ['ties', 'E'], ['losses', 'P'], ['pointDifferential', 'DG'], ['points', 'Pts']]
          : [['wins', 'G'], ['losses', 'P'], ['winPercent', '%'], ['gamesBehind', 'Dif']];
        out.table = { title: g.header || (d.standings && d.standings.header) || 'Clasificación', cols: cols.map(function (c) { return c[1]; }), rows: entries.map(function (e, i) {
          var nm = typeof e.team === 'string' ? e.team : (e.team && (e.team.displayName || e.team.shortDisplayName)) || '';
          var stats = {};
          arrOf(e.stats).forEach(function (x) { stats[x.name || x.abbreviation] = x.displayValue != null ? x.displayValue : x.value; });
          return { rank: stats.rank || (i + 1), team: nm, vals: cols.map(function (c) { return stats[c[0]] != null ? String(stats[c[0]]) : ''; }), hl: names.indexOf(norm(nm)) >= 0 };
        }) };
        return true;
      });
      // Forma (últimos partidos).
      var forms = arrOf(d.boxscore && d.boxscore.form).length ? arrOf(d.boxscore.form) : arrOf(d.lastFiveGames);
      forms.forEach(function (f) {
        var ev = arrOf(f.events).slice(0, 5).map(function (e) {
          var r = String(e.gameResult || '').toUpperCase();
          return { r: r === 'W' ? 'G' : r === 'L' ? 'P' : r === 'D' || r === 'T' ? 'E' : r, txt: ((e.atVs || '') + ' ' + ((e.opponent && (e.opponent.displayName || e.opponent.abbreviation)) || '')).trim() + (e.score ? ' · ' + e.score : '') };
        }).filter(function (x) { return x.r; });
        if (ev.length) out.form.push({ side: side(f.team), team: (f.team && f.team.displayName) || '', results: ev });
      });
      out.form.sort(function (a, b) { return (a.side === 'home' ? 0 : 1) - (b.side === 'home' ? 0 : 1); });
      // Líderes (NBA / NFL).
      arrOf(d.leaders).forEach(function (t) {
        arrOf(t.leaders).forEach(function (cat) {
          var top = arrOf(cat.leaders)[0];
          if (top) out.leaders.push({ side: side(t.team), team: (t.team && t.team.displayName) || '', cat: cat.displayName || cat.name || '', name: athlete(top), val: top.displayValue || '' });
        });
      });
      return out;
    });
  }

  return { all: all, pick: pick, channelsFor: channelsFor, rank: rank, favChannel: favChannel, summary: summary, filters: FILTERS, leagues: LEAGUES };
})();

/**
 * Mientras el cliente está en Inicio se deja preparado, por detrás y sin prisa, lo que piden
 * Películas y Series: categorías, catálogo completo, Top 10, filas inteligentes, las primeras
 * categorías, la ficha del destacado y las primeras carátulas. Así esas pestañas abren al momento.
 * Va paso a paso, se pausa mientras se reproduce algo y no se repite en 20 minutos.
 */
var Preload = (function () {
  'use strict';
  var last = 0, running = false;

  function idle() { return !(window.Playback && Playback.active()) && !document.hidden; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /** Espera a que no se esté reproduciendo nada (o se rinde a los 10 min). */
  function calm(tries) {
    tries = tries || 0;
    if (idle() || tries > 120) return Promise.resolve();
    return wait(5000).then(function () { return calm(tries + 1); });
  }
  function safe(p) { return Promise.resolve(p).then(function (x) { return x; }, function () { return null; }); }

  /** Descarga imágenes de [urls] de cuatro en cuatro (quedan en la caché del navegador). */
  function images(urls) {
    var seen = {}, list = urls.filter(function (u) { if (!u || seen[u]) return false; seen[u] = 1; return true; });
    var i = 0;
    function one() {
      if (i >= list.length) return Promise.resolve();
      var u = Api.webUrl(list[i++]);
      return calm().then(function () {
        return new Promise(function (done) {
          var img = new Image(), t = setTimeout(done, 15000);
          img.onload = img.onerror = function () { clearTimeout(t); done(); };
          img.src = u;
        });
      }).then(one);
    }
    return Promise.all([one(), one(), one(), one()]);
  }
  function poster(it) { return it && it.icon; }
  function wideImg(it) { return it && (it.tmdbBackdrop || it.backdrop || it.icon); }

  function kind(series) {
    var k = series ? 'series' : 'vod';
    var list = function (id) { return series ? Api.seriesList(id) : Api.vodStreams(id); };
    var imgs = [];
    var step = function (fn) { return function () { return calm().then(fn).then(function (x) { return wait(300).then(function () { return x; }); }); }; };
    var steps = [
      step(function () { return safe(list(null)); }),
      step(function () { return safe(window.Popular && Popular.row(series)).then(function (top) {
        top = top || [];
        top.slice(0, 5).forEach(function (it) { imgs.push(wideImg(it)); });
        top.slice(0, 10).forEach(function (it) { imgs.push(poster(it)); });
        // Ficha del primer destacado (sinopsis y género salen al momento).
        if (top[0]) return safe(series ? Api.seriesInfo(top[0].id) : Api.vodInfo(top[0].id));
      }); }),
      step(function () { return safe(Api.recentlyAdded(k)).then(function (l) { (l || []).slice(0, 8).forEach(function (it) { imgs.push(wideImg(it)); }); }); }),
      step(function () { return safe(Api.newReleases(k)); }),
      step(function () { return safe(Api.categories(k)).then(function (cats) {
        // Las primeras categorías de la pantalla (salen del catálogo ya guardado).
        return Promise.all((cats || []).slice(0, 6).map(function (c) { return safe(list(c.id)); })).then(function (ls) {
          ls.slice(0, 3).forEach(function (l) { (l || []).slice(0, 6).forEach(function (it) { imgs.push(wideImg(it)); }); });
        });
      }); })
    ];
    if (window.Popular && Api.smartRows) Api.smartRows(k).forEach(function (d) {
      steps.push(step(function () { return safe(Popular.discover(d)).then(function (l) { (l || []).slice(0, 6).forEach(function (it) { imgs.push(poster(it)); }); }); }));
    });
    return steps.reduce(function (p, s) { return p.then(s); }, Promise.resolve()).then(function () { return imgs; });
  }

  function run() {
    if (running || Date.now() - last < 20 * 60000 || !Api.sources().length) return;
    running = true;
    var imgs = [];
    kind(false).then(function (a) { imgs = imgs.concat(a); return kind(true); }).then(function (b) {
      imgs = imgs.concat(b);
      return images(imgs);
    }).then(function () {
      last = Date.now(); running = false;
      // Después, por detrás: números de TMDB de lo que el proveedor manda sin él.
      if (window.TmdbIds) TmdbIds.run();
    }, function () { running = false; });
  }

  /** Empieza a los [delay] ms (deja que Inicio termine de pintarse primero). */
  function soon(delay) { setTimeout(function () { if (idle()) run(); else calm().then(run); }, delay || 4000); }

  return { soon: soon };
})();

(function () {
  'use strict';
  var h = UI.h, act = UI.act, esc = Titles.esc;
  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var ICON_INFO = '<svg viewBox="0 0 24 24"><path d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';
  var SPORT_ICON = {
    soccer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.4 2.5-1.3 4h-4.2l-1.3-4zM12 3v4.5M15.4 10L20 8.5M14.1 14l2.7 3.8M9.9 14l-2.7 3.8M8.6 10L4 8.5"/></svg>',
    nba: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/></svg>',
    nfl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 20C4 11 11 4 20 4c0 9-7 16-16 16z"/><path d="M8.5 15.5l7-7M10 11l3 3M12 9l3 3"/></svg>'
  };

  function two(n) { return n < 10 ? '0' + n : String(n); }
  function timeOf(m) {
    var d = new Date(m.date), now = new Date();
    var t = two(d.getHours()) + ':' + two(d.getMinutes());
    if (d.toDateString() === now.toDateString()) return { day: 'Hoy', time: t };
    if (d.toDateString() === new Date(now.getTime() + 86400000).toDateString()) return { day: 'Mañana', time: t };
    return { day: d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }), time: t };
  }

  function teamRow(t, showScore, lead) {
    var logo = t.logo ? '<img src="' + esc(t.logo) + '" alt="" data-hide-err="1">' : '<span class="mt-badge">' + esc((t.abbr || t.name).substring(0, 3)) + '</span>';
    return '<div class="mt-team' + (lead ? ' lead' : '') + '"><span class="mt-logo">' + logo + '</span><b>' + esc(t.name) + '</b>' +
      (showScore ? '<em>' + esc(t.score) + '</em>' : '') + '</div>';
  }

  /** Tarjeta de partido (se redibuja con cada actualización del marcador). */
  function matchTile(m) {
    var el = h('<div class="mt focusable" data-key="match:' + esc(m.id) + '"></div>');
    el._draw = function (x) {
      var live = x.state === 'in';
      var hs = Number(x.home.score) || 0, as = Number(x.away.score) || 0;
      var tm = timeOf(x);
      el.classList.toggle('live', live);
      el.innerHTML = '<div class="mt-top"><span class="mt-league">' + SPORT_ICON[x.league.sport] + esc(x.league.name) + '</span>' +
        (live ? '<span class="mt-live"><i></i>EN VIVO · ' + esc(x.clock) + '</span>' : '<span class="mt-when"><small>' + esc(tm.day) + '</small>' + esc(tm.time) + '</span>') + '</div>' +
        teamRow(x.home, live, live && hs > as) + teamRow(x.away, live, live && as > hs) +
        '<div class="mt-foot"><span>' + esc(x.venue) + '</span><span class="mt-cta">' + (live ? 'Ver ahora' : 'Buscar canal') + ' ›</span></div>';
      el._match = x;
    };
    el._draw(m);
    act(el, function () { App.go('match', { match: el._match }); });
    return el;
  }

  /** Busca en la lista los canales que suelen emitir el partido y deja elegir. */
  function watchMatch(m) {
    UI.toast('Buscando el canal…', 1500);
    Api.liveStreams(null).then(function (channels) {
      var found = Sports.channelsFor(m, channels || []);
      var title = m.home.name + ' – ' + m.away.name;
      if (!found.length) {
        UI.choose(title, [{ label: 'Buscar en todos los canales', action: function () { App.go('search', { q: m.league.ch[0] }); } }],
          'No encontramos un canal de ' + m.league.name + ' en tu lista. Prueba a buscarlo a mano.');
        return;
      }
      var tm = timeOf(m);
      UI.choose(title, found.map(function (c, i) {
        return { label: Titles.clean(c.name), action: function () { Playback.start(found, i, true); } };
      }), m.league.name + ' · ' + (m.state === 'in' ? 'en vivo ahora' : tm.day.toLowerCase() + ' a las ' + tm.time) + '\nCanales de tu lista que suelen emitirlo:');
    }, function () { UI.toast('No se pudieron cargar los canales'); });
  }

  /** Bloque único de Deportes: filtros arriba y los partidos (en vivo y próximos) debajo. */
  function sportsBlock() {
    var sec = h('<section class="sports nav-block"><div class="sp-head"><h2>Deportes</h2><span class="sp-count"></span></div>' +
      '<div class="sp-chips hscroll"></div><div class="sp-cards hscroll"><div class="mt ph"></div><div class="mt ph"></div><div class="mt ph"></div></div></section>');
    var chips = sec.querySelector('.sp-chips'), cards = sec.querySelector('.sp-cards'), count = sec.querySelector('.sp-count');
    var filter = 'all', list = [], inChips = false;
    var chipEls = {};
    Sports.filters.forEach(function (f) {
      var c = h('<div class="sp-chip focusable" data-key="spf:' + f.id + '">' + esc(f.label) + '<i></i></div>');
      act(c, function () { setFilter(f.id); var first = cards.querySelector('.mt.focusable'); if (first) Nav.focus(first); });
      c.addEventListener('navfocus', function () {
        // Al entrar en los filtros desde fuera, el foco va al filtro elegido (no cambia solo).
        if (!inChips && f.id !== filter) { inChips = true; Nav.focus(chipEls[filter]); return; }
        inChips = true; setFilter(f.id);
      });
      chipEls[f.id] = c; chips.appendChild(c);
    });
    document.addEventListener('navfocus', function track(e) {
      if (!document.body.contains(sec)) { document.removeEventListener('navfocus', track); return; }
      if (!chips.contains(e.target)) inChips = false;
    });
    function counts() {
      Sports.filters.forEach(function (f) {
        var n = Sports.pick(list, f.id).length;
        chipEls[f.id].classList.toggle('none', !n && f.id !== 'all');
        chipEls[f.id].querySelector('i').textContent = n ? String(n) : '';
      });
      var live = Sports.pick(list, 'live').length;
      count.innerHTML = live ? '<i></i>' + live + ' en vivo ahora' : '';
    }
    function draw() {
      Object.keys(chipEls).forEach(function (k) { chipEls[k].classList.toggle('on', k === filter); });
      var l = Sports.pick(list, filter);
      cards.innerHTML = '';
      if (!l.length) {
        cards.appendChild(h('<div class="sp-empty">' + (filter === 'live' ? 'Ahora mismo no hay partidos en vivo.' : 'No hay partidos en las próximas horas.') + '</div>'));
        return;
      }
      l.slice(0, 30).forEach(function (m) { cards.appendChild(matchTile(m)); });
    }
    function setFilter(f) { if (f === filter) return; filter = f; draw(); }
    sec._update = function (fresh) {
      list = fresh || [];
      counts();
      // Al actualizar, las tarjetas que ya están se redibujan en su sitio (no se pierde el foco).
      var shown = cards.querySelectorAll('.mt.focusable'), byId = {};
      list.forEach(function (m) { byId[m.id] = m; });
      if (shown.length && Array.prototype.every.call(shown, function (el) { return byId[el._match.id] && byId[el._match.id].state !== 'post'; })) {
        Array.prototype.forEach.call(shown, function (el) { el._draw(byId[el._match.id]); });
      } else if (!cards.contains(Nav.current())) draw();
    };
    sec._first = function (fresh) {
      list = fresh || [];
      if (!Sports.pick(list, 'all').length) { sec.style.display = 'none'; return; }
      counts();
      draw();
    };
    return sec;
  }

  function home(screen) {
    var app = document.getElementById('app');
    app.classList.add('home-mode');
    var p = h('<div class="page home"></div>');
    screen.appendChild(p);
    var open = function (item) { App.go('detail', { item: item }); };
    var make = function (item) { return UI.poster(item, function () { open(item); }, function () { Screens.favOptions(item); }); };

    // ---- Destacado a pantalla completa: tendencias de hoy (películas y series alternadas).
    var hero = h('<div class="home-hero loading nav-block" data-top="1"><div class="hh-info">' +
      '<div class="hh-kicker"></div><h1>IxTV Player</h1><div class="hh-meta"></div><div class="hh-plot"></div>' +
      '<div class="buttons"><div class="btn primary focusable">' + ICON_PLAY + '<span>Reproducir</span></div>' +
      '<div class="btn focusable">' + ICON_INFO + '<span>Ver detalles</span></div></div><div class="hero-dots"></div></div>' +
      '<div class="hh-resume focusable hidden"></div></div>');
    p.appendChild(hero);
    var slides = [], slide = 0, heroItem = null, heroTimer = null, info = {};
    var heroText = hero.querySelector('.hh-info'), dots = hero.querySelector('.hero-dots'), btns = hero.querySelectorAll('.btn');

    function details(item) {
      if (!info[item.id]) info[item.id] = (item.type === 'series' ? Api.seriesInfo(item.id) : Api.vodInfo(item.id)).then(null, function () { return {}; });
      return info[item.id];
    }
    function chip(t) { return t ? '<span>' + esc(t) + '</span>' : ''; }
    function setHero(item) {
      heroItem = item;
      hero.classList.remove('loading');
      var series = item.type === 'series';
      hero.querySelector('.hh-kicker').innerHTML = (item._rank ? '<b>N.º ' + item._rank + '</b> en tendencias' : 'Destacado') + ' · ' + (series ? 'Serie' : 'Película');
      var h1 = hero.querySelector('h1');
      h1.classList.remove('has-logo');
      h1.textContent = Titles.clean(item.name);
      if (window.Logos) Logos.apply(h1, { type: series ? 'series' : 'movie', id: item.id, name: item.name, tmdb: item.tmdb, year: item.year }, h1.textContent);
      var meta = function (x) {
        x = x || {};
        var r = Number(item.rating || x.rating) || 0;
        return (r ? '<span class="star">★ ' + r.toFixed(1) + '</span>' : '') + chip(String(x.year || item.year || '').substring(0, 4)) +
          chip((x.genre || item.genre || '').split(/[,/]/)[0]) + chip(Titles.language(item.name) || '');
      };
      hero.querySelector('.hh-meta').innerHTML = meta();
      hero.querySelector('.hh-plot').textContent = item.plot || item.tmdbPlot || '';
      btns[0].querySelector('span').textContent = series ? 'Ver episodios' : 'Reproducir';
      if (App.shown(hero)) Screens.setBackdrop(item.tmdbBackdrop || item.backdrop || item.icon || '');
      details(item).then(function (x) {
        if (heroItem !== item || !document.body.contains(hero)) return;
        hero.querySelector('.hh-meta').innerHTML = meta(x);
        if (x.plot && !item.tmdbPlot) hero.querySelector('.hh-plot').textContent = x.plot;
        if (!item.tmdbBackdrop && !item.backdrop && x.backdrop && App.shown(hero)) Screens.setBackdrop(x.backdrop);
      });
      Array.prototype.forEach.call(dots.children, function (d, i) { d.classList.toggle('on', i === slide); });
    }
    function goSlide(dir) {
      if (slides.length < 2) return;
      slide = (slide + dir + slides.length) % slides.length;
      heroText.classList.add('swap');
      setTimeout(function () { if (document.body.contains(hero)) { setHero(slides[slide]); heroText.classList.remove('swap'); } }, 250);
      startTimer();
    }
    function startTimer() {
      clearInterval(heroTimer);
      heroTimer = setInterval(function () {
        if (!document.body.contains(hero)) { clearInterval(heroTimer); return; }
        if (Playback.active() || UI.modalOpen() || document.hidden || !App.shown(hero)) return;
        var cur = Nav.current();
        if (cur && !hero.contains(cur) && !(document.getElementById('topbar') || document.body).contains(cur)) return;
        goSlide(1);
      }, 9000);
    }
    function setSlides(list) {
      var seen = {};
      slides = list.filter(function (it) {
        var k = it.type + (it.tmdb ? 't' + it.tmdb : Titles.clean(it.name).toLowerCase());
        if (!it.icon || seen[k]) return false;
        seen[k] = 1; return true;
      }).slice(0, 10);
      if (!slides.length) return;
      slide = 0;
      dots.innerHTML = slides.length > 1 ? slides.map(function () { return '<span></span>'; }).join('') : '';
      setHero(slides[0]);
      if (slides.length > 1) startTimer();
    }
    act(btns[0], function () { if (heroItem) { if (heroItem.type === 'series') open(heroItem); else Playback.playItem(heroItem); } });
    act(btns[1], function () { if (heroItem) open(heroItem); });
    btns[0]._side = function (dir) { if (dir === 'left') goSlide(-1); };
    btns[1]._side = function (dir) { if (dir === 'right') goSlide(1); };

    // «Reanudar …» arriba a la derecha: lo último que se dejó a medias.
    var cont = Store.continueWatching('movie').concat(Store.continueWatching('episode'))
      .filter(function (c) { return !Api.hiddenItem(c.item); })
      .sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    if (cont.length) {
      var last = cont[0].item, resume = hero.querySelector('.hh-resume');
      resume.innerHTML = ICON_PLAY + '<small>Reanudar</small><b>' + esc(Titles.clean(last.seriesName ? last.seriesName + ' · ' + last.name : last.name)) + '</b>';
      resume.classList.remove('hidden');
      act(resume, function () { if (last.type === 'episode') Playback.start([last], 0, false); else open(last); });
    }

    var topMovies = window.Popular ? Popular.row(false).then(null, function () { return []; }) : Promise.resolve([]);
    var topSeries = window.Popular ? Popular.row(true).then(null, function () { return []; }) : Promise.resolve([]);
    Promise.all([topMovies, topSeries]).then(function (r) {
      var mix = [];
      for (var i = 0; i < 5; i++) {
        if (r[0][i]) { r[0][i]._rank = i + 1; mix.push(r[0][i]); }
        if (r[1][i]) { r[1][i]._rank = i + 1; mix.push(r[1][i]); }
      }
      if (mix.length) { setSlides(mix); return; }
      Api.recentlyAdded('vod').then(function (l) {
        setSlides(l.slice(0, 60).sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }));
      }, function () { /* sin destacado */ });
    });

    // ---- Deportes (un solo bloque).
    var sports = sportsBlock();
    p.appendChild(sports);
    Sports.all().then(function (l) { if (document.body.contains(sports)) sports._first(l); });

    // ---- Continuar viendo.
    if (cont.length) {
      p.appendChild(UI.row('Continuar viendo', cont.length, function () { return Promise.resolve(cont.map(function (c) { return c.item; })); },
        function (item) {
          var key = item.type + ':' + item.id, pr = Store.progress(key), pos = Store.position(key);
          var left = pr > 0 ? Math.max(0, pos / pr - pos) : 0, mins = Math.round(left / 60000);
          return UI.wide(item, { foot: true, progress: pr, left: mins ? 'Quedan ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') : '' }, function () {
            if (item.type === 'episode') Playback.start([item], 0, false); else open(item);
          }, function () {
            UI.choose(Titles.clean(item.name), [{ label: 'Quitar de Continuar viendo', action: function () { Store.removePosition(key); App.refresh(); } }]);
          });
        }, true));
    }

    // ---- Lo mío: canales favoritos y Mi lista.
    var favCh = Api.safeList(Store.favorites('live'));
    if (favCh.length) {
      p.appendChild(UI.row('Mis canales', favCh.length, function () { return Promise.resolve(favCh); }, function (item, i, all) {
        return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
      }, true));
    }
    var favVod = Api.safeList(Store.favorites('movie').concat(Store.favorites('series')));
    if (favVod.length) p.appendChild(UI.row('Mi lista', favVod.length, function () { return Promise.resolve(favVod); }, make));

    // ---- Lo más visto hoy.
    if (window.Popular) {
      var ranked = function (item, i) {
        var el = make(item);
        el.classList.add('ranked');
        el.insertBefore(h('<div class="rank-num">' + (i + 1) + '</div>'), el.firstChild);
        return el;
      };
      p.appendChild(UI.row('Top 10 películas hoy', 0, function () { return topMovies.then(function (l) { return l.slice(0, 10); }); }, ranked));
      p.appendChild(UI.row('Top 10 series hoy', 0, function () { return topSeries.then(function (l) { return l.slice(0, 10); }); }, ranked));
    }

    // ---- Novedades.
    var wideNew = function (badge) {
      return function (item) { return UI.wide(item, { badge: badge, tag: Titles.language(item.name) || '' }, function () { open(item); }, function () { Screens.favOptions(item); }); };
    };
    p.appendChild(UI.row('Recién llegadas: películas', 0, function () { return Api.recentlyAdded('vod'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Películas añadidas recientemente', kind: 'vod', ids: [], items: data }); }));
    p.appendChild(UI.row('Recién llegadas: series', 0, function () { return Api.recentlyAdded('series'); }, wideNew('NUEVO'), true,
      function (data) { App.go('grid', { title: 'Series añadidas recientemente', kind: 'series', ids: [], items: data }); }));
    p.appendChild(UI.row('Estrenos de cine', 0, function () { return Api.newReleases('vod'); }, wideNew('ESTRENO'), true));

    // ---- Eventos especiales: categorías de eventos y PPV de la lista.
    var ev = UI.row('Eventos especiales y PPV', 0, function () {
      return Api.categories('live').then(function (cats) {
        var ids = cats.filter(function (c) { return /\b(ppv|eventos?|events?|especiales?|ufc|boxeo|box|wwe)\b/i.test(c.name); }).slice(0, 4);
        if (!ids.length) { ev.style.display = 'none'; return []; }
        return Promise.all(ids.map(function (c) { return Api.liveStreams(c.id).then(null, function () { return []; }); }))
          .then(function (ls) { var l = [].concat.apply([], ls).slice(0, 60); if (!l.length) ev.style.display = 'none'; return l; });
      });
    }, function (item, i, all) {
      return UI.channel(item, function () { Playback.start(all, i, true); }, function () { Screens.favOptions(item); });
    }, true);
    p.appendChild(ev);

    // Marcadores al día mientras se mira Inicio (cada minuto).
    var tick = setInterval(function () {
      if (!document.body.contains(p)) { clearInterval(tick); return; }
      if (Playback.active() || document.hidden || !App.shown(p)) return;
      Sports.all(true).then(function (l) { if (document.body.contains(sports)) sports._update(l); });
    }, 60000);
    screen._cleanup = function () { clearInterval(heroTimer); clearInterval(tick); app.classList.remove('home-mode'); };
    // Al volver a Inicio desde otra sección: marcadores al día y el fondo del destacado.
    screen._resume = function () {
      if (heroItem) Screens.setBackdrop(heroItem.tmdbBackdrop || heroItem.backdrop || heroItem.icon || '');
      Sports.all().then(function (l) { if (App.shown(sports)) sports._update(l); });
    };

    UI.watchRows(screen);
    Preload.soon(4000);
    return null;
  }

  Screens.home = home;
})();
