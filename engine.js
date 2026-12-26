/* Seal Fit engine: the fit rules of Paul Brimhall's Seal Fit Worksheet v11.3.
   Shared by the page and the test harness. No DOM access here. */
(function (root) {
  'use strict';

  var RULES = {
    // Imperial (inches), Metric (mm). From the Rules and Data Notes sheet.
    shaftTol: [0.002, 0.05],
    boreTol: [0.005, 0.127],
    extraDepth: [0.125, 3.175]
  };
  var BOLTS = [
    [['3/8"', 0.375], ['1/2"', 0.5], ['5/8"', 0.625], ['3/4"', 0.75], ['7/8"', 0.875]],
    [['M8', 8], ['M10', 10], ['M12', 12], ['M14', 14], ['M16', 16], ['M18', 18], ['M20', 20], ['M22', 22]]
  ];
  var DEFAULT_RECO = 'Available information incomplete or not accurate. Please see AE for help.';
  var EPS = 1e-9;

  function load(raw) {
    var sc = raw.sealCols, fc = raw.fluidCols;
    var seals = raw.seals.map(function (r, i) {
      var o = {}; sc.forEach(function (k, j) { o[k] = r[j]; }); o.row = i + 1; return o;
    });
    var fluids = raw.fluids.map(function (r, i) {
      var o = {}; fc.forEach(function (k, j) { o[k] = r[j]; }); o.idx = i; return o;
    });
    var names = []; var seen = {};
    fluids.forEach(function (f) { if (!seen[f.fluid]) { seen[f.fluid] = 1; names.push(f.fluid); } });
    return { seals: seals, fluids: fluids, fluidNames: names, version: raw.version };
  }

  // Accepts 2.125, .5, 2 1/8, 2-1/8, 1/2. No unit marks.
  function parseEntry(s) {
    if (s == null) return null;
    s = String(s).trim().replace(/\s+/g, ' ');
    if (s === '') return null;
    var m;
    if (/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return parseFloat(s);
    if ((m = s.match(/^(\d+)[ -](\d+)\/(\d+)$/))) return +m[2] ? +m[1] + (+m[2]) / (+m[3]) : NaN;
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return +m[2] ? (+m[1]) / (+m[2]) : NaN;
    return NaN;
  }

  function fmt(v, unit) {
    if (v == null || isNaN(v)) return '';
    return unit ? (Math.round(v * 10) / 10).toFixed(1) : v.toFixed(3);
  }
  function suf(unit) { return unit ? ' mm' : '"'; }
  function q(v, unit) { return fmt(v, unit) + suf(unit); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function boltList(unit) { return BOLTS[unit].map(function (b) { return b[0]; }); }
  function boltDia(unit, name) {
    var b = BOLTS[unit].filter(function (x) { return x[0] === name; })[0];
    return b ? b[1] : null;
  }

  // Evaluate one seal row against the entries. Codes: 0 ok, 1 borderline, 2 fail, 3 see AE, 4 no bolt data.
  function evalSeal(s, e) {
    var u = e.unit, bTol = RULES.boreTol[u], ex = RULES.extraDepth[u];
    var r = { seal: s, codes: {}, reasons: [], soft: [] };
    // bore
    if (s.Cmin == null || s.Cmax == null) { r.codes.bore = 3; r.soft.push('no bore limits listed'); }
    else if (e.C < s.Cmin - EPS) {
      if (e.C >= s.Cmin - bTol - EPS) { r.codes.bore = 1; r.soft.push('bore ' + q(s.Cmin - e.C, u) + ' under min ' + q(s.Cmin, u)); }
      else { r.codes.bore = 2; r.reasons.push('bore ' + q(s.Cmin - e.C, u) + ' under min ' + q(s.Cmin, u)); }
    } else if (e.C > s.Cmax + EPS) {
      if (e.C <= s.Cmax + bTol + EPS) { r.codes.bore = 1; r.soft.push('bore ' + q(e.C - s.Cmax, u) + ' over max ' + q(s.Cmax, u)); }
      else { r.codes.bore = 2; r.reasons.push('bore ' + q(e.C - s.Cmax, u) + ' over max ' + q(s.Cmax, u)); }
    } else r.codes.bore = 0;
    // bolt circle
    var gmin = s.bolts[e.bolt];
    r.gmin = gmin == null ? 0 : gmin;
    if (gmin == null) { r.codes.bolt = 4; r.reasons.push('no ' + e.bolt + ' bolt data'); }
    else if (e.G < gmin - EPS) { r.codes.bolt = 2; r.reasons.push('bolt circle ' + q(gmin - e.G, u) + ' under min ' + q(gmin, u)); }
    else if (s.B != null && e.G >= s.B - EPS) { r.codes.bolt = 2; r.reasons.push('bolt circle ' + q(e.G, u) + ' not inside gland OD ' + q(s.B, u)); }
    else if (s.B != null && e.G + e.boltDia > s.B + EPS) { r.codes.bolt = 1; r.soft.push('bolts near gland edge'); }
    else r.codes.bolt = 0;
    // gland clearance
    if (s.B == null) { r.codes.gland = 3; r.soft.push('no gland OD listed'); }
    else if (!(e.B > s.B + EPS)) { r.codes.gland = 2; r.reasons.push('gland OD ' + q(s.B, u) + ' too large'); }
    else r.codes.gland = 0;
    // first obstruction
    if (s.F == null) { r.codes.obstr = 3; r.soft.push('no outboard length listed'); }
    else if (e.F < s.F - EPS) { r.codes.obstr = 2; r.reasons.push('first obstruction ' + q(s.F - e.F, u) + ' under min ' + q(s.F, u)); }
    else r.codes.obstr = 0;
    // box depth
    if (s.E == null) { r.codes.depth = 3; r.soft.push('box depth not published'); }
    else if (e.E < s.E + ex - EPS) { r.codes.depth = 2; r.reasons.push('box depth ' + q(s.E + ex - e.E, u) + ' under min ' + q(s.E + ex, u)); }
    else r.codes.depth = 0;

    var c = r.codes;
    r.fails = [c.bore, c.bolt, c.gland, c.obstr, c.depth].filter(function (x) { return x === 2 || x === 4; }).length;
    var review = s.note && /review/i.test(s.note);
    if (r.fails) r.status = 'No';
    else if (review || [c.bore, c.gland, c.obstr, c.depth].indexOf(3) >= 0) {
      r.status = 'See AE';
      if (review) r.soft.unshift('data under review');
    } else if ([c.bore, c.bolt].indexOf(1) >= 0) r.status = 'Borderline';
    else r.status = 'Fits';
    r.reasonText = cap(r.reasons.join('; '));
    return r;
  }

  function priorities(ftype) {
    if (ftype === 'Single') return ['1810', '1510'];
    if (ftype === 'Double') return ['2810', '2510'];
    return [null, null];
  }

  function compute(db, st) {
    var u = st.unit === 'Metric' ? 1 : 0;
    var keys = ['A', 'C', 'G', 'F', 'B', 'E'];
    var e = { unit: u, bolt: st.bolt || '' };
    var lines = {}, missing = 0, bad = 0;
    keys.forEach(function (k) {
      var v = parseEntry(st[k]);
      if (v == null) { lines[k] = { ok: false, text: 'Required', kind: 'need' }; missing++; }
      else if (isNaN(v) || v <= 0) { lines[k] = { ok: false, text: 'Numbers only, no unit marks', kind: 'bad' }; bad++; }
      else { e[k] = v; lines[k] = { ok: true, text: 'OK' }; }
    });
    var bdia = boltDia(u, e.bolt);
    if (!e.bolt) { lines.bolt = { ok: false, text: 'Required', kind: 'need' }; missing++; }
    else if (bdia == null) { lines.bolt = { ok: false, text: 'Pick a bolt size', kind: 'bad' }; bad++; }
    else { e.boltDia = bdia; lines.bolt = { ok: true, text: 'OK' }; }

    var res = { unit: u, entries: e, lines: lines, matched: [], fits: [], misses: [], nearest: null,
      complete: missing === 0 && bad === 0 };
    var fluid = st.fluidIdx != null && st.fluidIdx !== '' ? db.fluids[+st.fluidIdx] : null;
    res.fluid = fluid;

    // simple geometry sense checks
    if (e.A && e.C && e.C <= e.A && lines.C.ok) lines.C = { ok: false, text: 'Must be larger than shaft (A)', kind: 'bad' };
    if (e.C && e.G && e.G <= e.C && lines.G.ok) lines.G = { ok: false, text: 'Must be larger than bore (C)', kind: 'bad' };
    if (e.G && e.B && e.B <= e.G && lines.B.ok) lines.B = { ok: false, text: 'Must be larger than bolt circle (G)', kind: 'bad' };

    // shaft match
    if (lines.A.ok) {
      var tol = RULES.shaftTol[u];
      var unitRows = db.seals.filter(function (s) { return s.unit === u; });
      var m = unitRows.filter(function (s) { return Math.abs(s.A - e.A) <= tol + EPS; });
      var below = -Infinity, above = Infinity;
      unitRows.forEach(function (s) {
        if (s.A < e.A - EPS && s.A > below) below = s.A;
        if (s.A >= e.A - EPS && s.A < above) above = s.A;
      });
      res.nearest = [below === -Infinity ? null : below, above === Infinity ? null : above];
      if (!m.length) {
        var parts = res.nearest.filter(function (x) { return x != null; }).map(function (x) { return q(x, u); });
        lines.A = { ok: false, text: 'No standard size. Nearest: ' + parts.join(' and '), kind: 'bad' };
      }
      res.matchRows = m;
    }

    var allValid = keys.every(function (k) { return lines[k].ok; }) && lines.bolt.ok;
    if (allValid && res.matchRows && res.matchRows.length) {
      var ev = res.matchRows.map(function (s) { return evalSeal(s, e); });
      res.matched = ev;
      // a line reads OK only if at least one seal of this shaft size passes that check
      function anyPass(code) { return ev.some(function (r) { return r.codes[code] !== 2 && r.codes[code] !== 4; }); }
      if (!anyPass('bore')) {
        var lo = Math.min.apply(null, ev.map(function (r) { return r.seal.Cmin == null ? Infinity : r.seal.Cmin; }));
        lines.C = { ok: false, kind: 'bad', text: e.C < lo ? 'Too small for a standard seal' : 'Too large for a standard seal' };
      }
      if (!ev.some(function (r) { return r.codes.bolt !== 4; })) lines.bolt = { ok: false, kind: 'bad', text: 'No seal of this size lists this bolt' };
      else if (!ev.some(function (r) { return r.codes.bolt === 0 || r.codes.bolt === 1; })) {
        var under = ev.some(function (r) { return r.codes.bolt === 2 && e.G < r.gmin; });
        lines.G = { ok: false, kind: 'bad', text: under ? 'Below the minimum for a standard gland' : 'Too large for a standard gland' };
      }
      if (!anyPass('obstr')) lines.F = { ok: false, kind: 'bad', text: 'Too close for a standard seal' };
      if (!anyPass('gland')) lines.B = { ok: false, kind: 'bad', text: 'Too small for a standard gland' };
      if (!anyPass('depth')) lines.E = { ok: false, kind: 'bad', text: 'Too shallow for a standard seal' };
    }
    res.allOK = keys.every(function (k) { return lines[k].ok; }) && lines.bolt.ok;

    // fluid priorities and notes
    var ftype = fluid ? fluid.type : '';
    var pr = fluid && !fluid.graphite ? priorities(ftype) : [null, null];
    res.priority = pr;
    var statusRank = { 'Fits': 0, 'Borderline': 1, 'See AE': 2 };
    res.matched.forEach(function (r) {
      var s = r.seal, notes = [];
      if (pr[0] && s.family === pr[0]) notes.push('\u2605 Priority 1');
      if (pr[1] && s.family === pr[1]) notes.push('\u2606 Priority 2');
      var mismatch = (ftype === 'Single' || ftype === 'Double') && s.type !== ftype;
      if (mismatch) notes.push('Fluid guide calls for ' + ftype.toLowerCase() + ' seal');
      if (s.family === '180') notes.push('1810 preferred');
      if (s.family === '280') notes.push('2810 preferred');
      if (r.status !== 'Fits' && r.status !== 'No') notes = r.soft.map(cap).concat(notes);
      r.notes = notes.join('; ');
      r.fitkey = (mismatch ? 1e7 : 0) + (statusRank[r.status] || 0) * 1e6 + s.tier * 1e5 + s.row;
      r.misskey = r.fails * 1e7 + s.tier * 1e5 + s.row;
    });
    res.fits = res.matched.filter(function (r) { return r.status !== 'No'; }).sort(function (a, b) { return a.fitkey - b.fitkey; });
    res.misses = res.matched.filter(function (r) { return r.status === 'No'; }).sort(function (a, b) { return a.misskey - b.misskey; });

    // summary line
    if (!res.complete && missing) res.summary = 'Enter all 8 values above. The status column shows what is missing.';
    else if (!res.allOK) res.summary = 'One or more lines do not read OK. A standard, off-the-shelf seal will not fit this pump. Consider a custom gland or an adapter plate.';
    else res.summary = res.fits.length + ' seal style' + (res.fits.length === 1 ? '' : 's') + ' pass' + (res.fits.length === 1 ? 'es' : '') +
      ' the size check. ' + res.misses.length + ' of this shaft size did not; reasons are on the Full List.';

    // recommendation
    var reco = { text: DEFAULT_RECO, plan: '', faces: '', elast: '', caut: '' };
    if (fluid) {
      reco.plan = fluid.plans ? 'Plan ' + fluid.plans : '';
      reco.faces = fluid.faces + (fluid.metal ? '  |  ' + fluid.metal : '') + (fluid.facesA ? '   (faces rated A: ' + fluid.facesA + ')' : '');
      reco.elast = fluid.elast + (fluid.elastA ? '   (rated A: ' + fluid.elastA + ')' : '');
      reco.caut = fluid.caut || 'None listed';
      if (fluid.graphite) reco.caut = (fluid.caut ? fluid.caut + '. ' : '') + 'Graphite secondary seals called for; AE should name the preferred seal.';
    }
    if (fluid && res.allOK && res.complete) {
      if (ftype === 'Gas') reco.text = 'Gas service. Please see AE for help.';
      else if (fluid.graphite) reco.text = ftype + ' seal with graphite secondary seals. Please see AE for the preferred seal.';
      else {
        var say = function (fam) {
          var best = res.fits.filter(function (r) { return r.seal.family === fam; })[0];
          if (!best) return { t: fam + ' does not fit.', ok: false };
          var nm = best.seal.seal;
          if (best.status === 'Fits') return { t: nm + ' fits.', ok: true };
          if (best.status === 'Borderline') return { t: nm + ' is borderline; measure again.', ok: true };
          return { t: nm + ' needs AE review.', ok: false };
        };
        var a = say(pr[0]), b = say(pr[1]);
        reco.text = ftype + ' seal.  \u2605 Priority 1: ' + a.t + '  \u2606 Priority 2: ' + b.t;
        if (!a.ok && !b.ok) {
          var old = [fluid.oldp, fluid.olda].filter(Boolean).join(' or ');
          reco.text += (old ? '  Older guide: ' + old + '.' : '') + '  Please see AE for help.';
        }
      }
    }
    res.reco = reco;
    return res;
  }

  var api = { load: load, compute: compute, parseEntry: parseEntry, fmt: fmt, q: q, boltList: boltList,
    RULES: RULES, DEFAULT_RECO: DEFAULT_RECO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SealFit = api;
})(this);
