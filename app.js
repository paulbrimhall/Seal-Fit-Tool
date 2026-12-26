/* Seal Fit Worksheet page logic. Data and fit rules: engine.js + data.json. */
{
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DIMS = [
    ['A', 'A', 'Shaft or sleeve diameter', ''],
    ['C', 'C', 'Stuffing box bore', ''],
    ['G', 'G', 'Bolt circle (BC) diameter', ''],
    ['bolt', 'G', 'Gland bolt diameter', ''],
    ['F', 'F', 'Distance to first obstruction', 'From the box face'],
    ['B', 'B', 'Gland OD that will clear', 'Room available, not the old gland OD'],
    ['E', 'E', 'Stuffing box depth', '']
  ];
  const FIELDS = ['A', 'C', 'G', 'bolt', 'F', 'B', 'E', 'appName', 'cust', 'job', 'pump', 'tag', 'spec', 'date', 'notes', 'fluid', 'cond'];
  const framed = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  let db = null, last = null, tab = 'fit';

  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const unit = () => ($('uMet').checked ? 'Metric' : 'Imperial');

  function buildRows() {
    $('rows').innerHTML = DIMS.map(([id, let, lab, hint]) =>
      '<div class="row"><div class="let">' + let + '</div><div class="lab"><label for="' + id + '">' + esc(lab) + '</label>' +
      (hint ? '<small>' + esc(hint) + '</small>' : '') + '</div>' +
      (id === 'bolt' ? '<select id="bolt"></select>' : '<input id="' + id + '" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="next">') +
      '<div class="st" id="st_' + id + '"></div></div>').join('');
    fillBolts();
  }
  function fillBolts(keep) {
    const u = unit() === 'Metric' ? 1 : 0;
    const list = SealFit.boltList(u);
    const cur = keep != null ? keep : $('bolt').value;
    $('bolt').innerHTML = '<option value="">Select</option>' + list.map(b => '<option>' + esc(b) + '</option>').join('');
    if (list.indexOf(cur) >= 0) $('bolt').value = cur;
  }
  function fillFluids() {
    $('fluid').innerHTML = '<option value="">None selected</option>' + db.fluidNames.map(n => '<option>' + esc(n) + '</option>').join('');
  }
  function fillConds(keepIdx) {
    const name = $('fluid').value;
    const rows = db.fluids.filter(f => f.fluid === name);
    $('cond').innerHTML = rows.length ? rows.map(f => '<option value="' + f.idx + '">' + esc(f.cond) + '</option>').join('') : '<option value="">Pick a fluid first</option>';
    $('cond').disabled = !rows.length;
    if (keepIdx != null && rows.some(f => String(f.idx) === String(keepIdx))) $('cond').value = keepIdx;
  }

  function state() {
    const st = { unit: unit() };
    FIELDS.forEach(k => { st[k] = $(k).value; });
    st.fluidIdx = $('fluid').value ? $('cond').value : '';
    return st;
  }

  function render() {
    const st = state();
    const r = last = SealFit.compute(db, st);
    const u = r.unit;
    DIMS.forEach(([id]) => {
      const l = r.lines[id], el = $('st_' + id);
      el.textContent = l.text;
      el.className = 'st ' + (l.ok ? 'ok' : l.kind === 'bad' ? 'bad' : '');
    });
    const sm = $('summary');
    sm.textContent = r.summary;
    sm.className = 'summary' + (r.complete && !r.allOK ? ' bad' : '');
    $('reco').textContent = r.reco.text;
    $('kPlan').textContent = r.reco.plan || '—';
    $('kFaces').textContent = r.reco.faces || '—';
    $('kElast').textContent = r.reco.elast || '—';
    $('kCaut').textContent = r.reco.caut || '—';

    const pill = s => '<span class="pill ' + (s === 'See AE' ? 'See' : s) + '">' + esc(s) + '</span>';
    const fitRows = list => list.map((x, i) => '<tr><td class="n">' + (i + 1) + '</td><td class="seal">' + esc(x.seal.seal) +
      '</td><td>' + esc(x.seal.type) + '</td><td>' + pill(x.status) + '</td><td>' + esc(x.notes) + '</td></tr>').join('');
    const fitTable = (list, cls) => '<table class="stack ' + (cls || '') + '"><thead><tr><th>#</th><th>Seal</th><th>Type</th><th>Fit</th><th>Notes</th></tr></thead><tbody>' + fitRows(list) + '</tbody></table>';

    let fit = '';
    if (r.allOK && r.fits.length) {
      fit = fitTable(r.fits, 'hideprint');
      // print copy: first 10, as on the workbook's Seal Fit tab
      const p = r.fits.slice(0, 10);
      fit += '<div class="printonly">' + (r.fits.length > 10 ? '<p class="legend">Showing 10 of ' + r.fits.length + '. The rest are on the Full list in the app.</p>' : '') + fitTable(p) + '</div>';
    } else if (!r.complete) fit = '<p class="empty">Enter all seven dimensions and the bolt size to list seals.</p>';
    else fit = '<p class="empty">No seals are listed until every line in section 1 reads OK.</p>';
    $('fitPane').innerHTML = fit;

    let full = '';
    if (r.matched.length) {
      full += '<h3>Seals that fit (' + r.fits.length + ')</h3>' + (r.fits.length ? fitTable(r.fits) : '<p class="empty">None.</p>');
      full += '<h3>Did not fit, this shaft size, closest first (' + r.misses.length + ')</h3>';
      full += r.misses.length ? '<table class="stack"><thead><tr><th>#</th><th>Seal</th><th>Type</th><th>Reason</th></tr></thead><tbody>' +
        r.misses.map((x, i) => '<tr><td class="n">' + (i + 1) + '</td><td class="seal">' + esc(x.seal.seal) + '</td><td>' + esc(x.seal.type) + '</td><td>' + esc(x.reasonText) + '</td></tr>').join('') +
        '</tbody></table>' : '<p class="empty">None.</p>';
    } else if (r.lines.A.ok === false && r.nearest && r.entries.A) {
      full = '<p class="empty">No seal is listed for this shaft size. ' + esc(r.lines.A.text) + '.</p>';
    } else full = '<p class="empty">The full list appears once all seven dimensions and the bolt size are entered.</p>';
    $('fullPane').innerHTML = full;
    $('tFit').textContent = 'Candidates' + (r.allOK && r.fits.length ? ' (' + r.fits.length + ')' : '');

    // print header
    const meta = [['Application', st.appName], ['Customer', st.cust], ['Job / Opp. #', st.job], ['Pump', st.pump], ['Equip. tag', st.tag], ['Specialist', st.spec], ['Date', fmtDate(st.date)], ['Units', u ? 'Metric (mm)' : 'Imperial (in)']]
      .filter(m => m[1]).map(m => '<div><b>' + esc(m[0]) + ':</b> ' + esc(m[1]) + '</div>').join('');
    $('pmeta').innerHTML = meta;
    $('pnotes').textContent = st.notes || '';
    snapshot();
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? (+m[2]) + '/' + (+m[3]) + '/' + m[1] : iso;
  }

  function asText() {
    const st = state(), r = last, u = r.unit, sfx = u ? ' mm' : '"';
    const v = k => { const n = SealFit.parseEntry(st[k]); return n == null || isNaN(n) ? (st[k] || '—') : SealFit.fmt(n, u) + sfx; };
    const L = [];
    L.push('SEAL FIT WORKSHEET' + (st.appName ? ' – ' + st.appName : ''));
    L.push('Date: ' + (fmtDate(st.date) || fmtDate(today())));
    [['Customer', st.cust], ['Job / Opp. #', st.job], ['Pump', st.pump], ['Equip. tag', st.tag], ['Specialist', st.spec]].forEach(m => { if (m[1]) L.push(m[0] + ': ' + m[1]); });
    L.push('');
    L.push('PUMP DIMENSIONS (' + (u ? 'mm' : 'inches') + ')');
    L.push('A Shaft: ' + v('A'));
    L.push('C Bore: ' + v('C'));
    L.push('G Bolt circle: ' + v('G') + '   Bolt: ' + (st.bolt || '—'));
    L.push('F First obstruction: ' + v('F'));
    L.push('B Gland OD that will clear: ' + v('B'));
    L.push('E Box depth: ' + v('E'));
    const bad = DIMS.filter(([id]) => !r.lines[id].ok).map(([id, let, lab]) => let + ' ' + lab + ': ' + r.lines[id].text);
    if (bad.length) { L.push('Status:'); bad.forEach(b => L.push('  ' + b)); }
    L.push('');
    if (r.fluid) {
      L.push('FLUID: ' + r.fluid.fluid + ', ' + r.fluid.cond);
      L.push('Recommendation: ' + r.reco.text.replace(/\s{2,}/g, ' '));
      L.push('Flush plan: ' + r.reco.plan);
      L.push('Faces | metal: ' + r.reco.faces.replace(/\s{2,}/g, ' '));
      L.push('Elastomers: ' + r.reco.elast.replace(/\s{2,}/g, ' '));
      L.push('Cautions: ' + r.reco.caut);
    } else L.push('FLUID: none selected. Recommendation: ' + r.reco.text);
    L.push('');
    if (r.allOK && r.fits.length) {
      L.push('SEAL CANDIDATES (' + r.fits.length + ')');
      r.fits.forEach((x, i) => L.push((i + 1) + '. ' + x.seal.seal + ' (' + x.seal.type + ') – ' + x.status + (x.notes ? ' – ' + x.notes : '')));
    } else L.push('SEAL CANDIDATES: none listed. ' + r.summary);
    if (st.notes) { L.push(''); L.push('NOTES: ' + st.notes); }
    L.push('');
    L.push('Training tool by Paul Brimhall, not an official Chesterton tool. Chesterton Application Engineering and installation instructions take precedence. A listed seal is a candidate, not a final selection.');
    return L.join('\n');
  }

  function msg(t) { $('barmsg').textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => { $('barmsg').textContent = ''; }, 6000); }
  function showCopyBox(text) {
    $('copytext').value = text; $('copybox').classList.add('on');
    $('copytext').focus(); $('copytext').select();
    $('copybox').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function bindBar() {
    const canPrint = !framed && typeof window.print === 'function';
    const canShare = !framed && !!navigator.share;
    $('bPrint').hidden = !canPrint;
    $('bShare').hidden = !canShare;
    if (!canPrint) $('bCopy').classList.add('pri');
    $('bPrint').onclick = () => {
      if (!$('date').value) { $('date').value = today(); render(); }
      window.print();
    };
    $('bShare').onclick = () => {
      const st = state();
      navigator.share({ title: 'Seal Fit Worksheet' + (st.appName ? ' – ' + st.appName : ''), text: asText() })
        .catch(e => { if (e && e.name !== 'AbortError') showCopyBox(asText()); });
    };
    $('bCopy').onclick = () => {
      const text = asText();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => msg('Copied. Paste it into a message or email.'), () => showCopyBox(text));
      } else showCopyBox(text);
    };
    let armed = 0;
    $('bClear').onclick = () => {
      if (!armed) { armed = 1; $('bClear').textContent = 'Tap again to clear'; setTimeout(() => { armed = 0; $('bClear').textContent = 'Clear'; }, 3000); return; }
      armed = 0; $('bClear').textContent = 'Clear';
      FIELDS.forEach(k => { $(k).value = ''; });
      $('date').value = today(); fillConds(); $('fsearch').value = ''; $('hits').innerHTML = ''; $('copybox').classList.remove('on');
      render(); $('A').focus();
    };
  }

  function search() {
    const q = $('fsearch').value.trim().toLowerCase();
    if (q.length < 2) { $('hits').innerHTML = ''; return; }
    const seen = {}, out = [];
    for (const f of db.fluids) {
      if (seen[f.fluid]) continue;
      const hay = (f.fluid + ' | ' + f.syn + ' | ' + f.cas).toLowerCase();
      if (hay.indexOf(q) >= 0) { seen[f.fluid] = 1; out.push(f); if (out.length >= 12) break; }
    }
    $('hits').innerHTML = out.length ? out.map(f => '<li><button type="button" data-name="' + esc(f.fluid) + '">' + esc(f.fluid) +
      ((f.syn || f.cas) ? '<small>' + esc([f.syn, f.cas].filter(Boolean).join(' · ')) + '</small>' : '') + '</button></li>').join('')
      : '<li><button type="button" disabled>No match. Try part of the name or the CAS #.</button></li>';
  }

  // state that survives a page refresh in the Claude viewer
  function snapshot() {
    const h = window.claude && window.claude.hot;
    if (h && h.snapshot) h.snapshot(() => Object.assign(state(), { tab }));
  }
  function apply(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (saved.unit === 'Metric') { $('uMet').checked = true; fillBolts(saved.bolt); }
    FIELDS.forEach(k => { if (k !== 'cond' && k !== 'bolt' && saved[k] != null) $(k).value = saved[k]; });
    if (saved.bolt) fillBolts(saved.bolt);
    fillConds(saved.cond);
    if (saved.tab === 'full') setTab('full');
  }

  function setTab(t) {
    tab = t;
    $('tFit').setAttribute('aria-selected', t === 'fit'); $('tFull').setAttribute('aria-selected', t === 'full');
    $('fitPane').hidden = t !== 'fit'; $('fullPane').hidden = t !== 'full';
    snapshot();
  }

  function start(saved) {
    (window.SEALFIT_DATA ? Promise.resolve(window.SEALFIT_DATA) : fetch('data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })).then(raw => {
      db = SealFit.load(raw);
      buildRows(); fillFluids(); fillConds();
      $('date').value = today();
      $('dataver').textContent = 'Data: ' + db.version + ', ' + db.seals.length + ' seal rows, ' + db.fluids.length + ' fluid conditions.';
      apply(saved);
      $('app').remove(); $('ui').hidden = false; $('bar').hidden = false;
      document.addEventListener('input', e => { if (e.target.id !== 'fsearch') render(); });
      document.addEventListener('change', e => {
        if (e.target.name === 'unit') { fillBolts(); }
        if (e.target.id === 'fluid') fillConds();
        if (e.target.id !== 'fsearch') render();
      });
      $('rows').addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        const order = DIMS.map(d => d[0]); const i = order.indexOf(e.target.id);
        if (i >= 0 && i < order.length - 1) $(order[i + 1]).focus(); else e.target.blur();
      });
      $('fsearch').addEventListener('input', search);
      $('hits').addEventListener('click', e => {
        const b = e.target.closest('button[data-name]'); if (!b) return;
        $('fluid').value = b.dataset.name; fillConds(); $('hits').innerHTML = ''; $('fsearch').value = '';
        render(); $('cond').focus();
      });
      $('tFit').onclick = () => setTab('fit'); $('tFull').onclick = () => setTab('full');
      bindBar(); render();
    }).catch(err => { $('app').textContent = 'The seal data could not load (' + err.message + '). Reload the page to try again.'; });
  }

  const h = window.claude && window.claude.hot;
  if (h && h.ready) h.ready(d => start(d)); else start(h && h.data ? h.data : null);
}
