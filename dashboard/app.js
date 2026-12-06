// Token Launch Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, five filters, a model sandbox that re-ranks the board live, a
// per-protocol detail dialog with the model's own arithmetic and the protocol's farm plan, and the
// live-token set the value model was calibrated on. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var M = DATA.model;
  var state = {
    q: '', category: 'all', chain: 'all', tier: 'all', minTvl: 0, watchlistOnly: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null,
    sb: { scale: 1, growthW: M.growth_weight, ageRange: M.maturity_range },
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtBand(band) {
    var lo = band.min_tvl === 0 ? '$0' : fmtUsd(band.min_tvl);
    return band.max_tvl === null ? lo + '+' : lo + ' - ' + fmtUsd(band.max_tvl);
  }

  // The model's base multiple at one TVL: the same log-linear interpolation between band anchors
  // that lib/model.ts runs, over the band table main.ts fitted on this snapshot's live tokens.
  function multipleFor(tvl) {
    var bands = M.bands;
    var x = Math.log10(Math.max(tvl, 1));
    for (var i = 0; i < bands.length; i++) {
      var a = bands[i];
      var ax = Math.log10(a.anchor_tvl);
      if (x <= ax) {
        if (i === 0) return a.multiple;
        var prev = bands[i - 1];
        var px = Math.log10(prev.anchor_tvl);
        var t = (x - px) / (ax - px);
        return Math.round((prev.multiple + (a.multiple - prev.multiple) * t) * 1e4) / 1e4;
      }
    }
    return bands[bands.length - 1].multiple;
  }
  function bandOf(tvl) {
    for (var i = 0; i < M.bands.length; i++) {
      var b = M.bands[i];
      if (tvl >= b.min_tvl && (b.max_tvl === null || tvl < b.max_tvl)) return b;
    }
    return M.bands[M.bands.length - 1];
  }
  // A row's implied value under sandbox weights sb. At the model's own weights this reproduces the
  // number board.json carries; the detail view checks the two against each other and says so.
  function impliedOf(row, sb) {
    var growthPct = Math.min(M.growth_cap, Math.max(M.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growthPct / 100) * sb.growthW;
    var age = row.age_days === null || row.age_days === undefined ? M.unknown_age_days : row.age_days;
    var maturity = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * sb.ageRange;
    return Math.max(1, Math.round(row.tvl_usd * multipleFor(row.tvl_usd) * growthMult * maturity * row.breadth_multiplier * sb.scale));
  }
  function sandboxActive() {
    return state.sb.scale !== 1 || state.sb.growthW !== M.growth_weight || state.sb.ageRange !== M.maturity_range;
  }
  function displayImplied(row) { return impliedOf(row, state.sb); }
  // The rank a row holds under the current sandbox weights, over the whole board.
  var displayRanks = {};
  function computeDisplayRanks() {
    var ordered = DATA.rows.slice().sort(function (a, b) {
      var d = displayImplied(b) - displayImplied(a);
      return d !== 0 ? d : a.slug < b.slug ? -1 : 1;
    });
    displayRanks = {};
    ordered.forEach(function (r, i) { displayRanks[r.slug] = i + 1; });
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tier')) state.tier = params.get('tier');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tier !== 'all') params.set('tier', state.tier);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !r.on_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.tier !== 'all' && r.tier !== state.tier) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'score') { av = a.launch_score; bv = b.launch_score; }
      else { av = displayImplied(a); bv = displayImplied(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Launch Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'Universe ', el('b', { text: DATA.universe_size + ' protocols' })),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Tokens that do not exist yet, ranked by what they would be worth' }),
        el('p', null,
          'Every protocol in the snapshot that records no token and is not a wrapped, staked or bridged product of one that trades, scored by one model: its TVL, priced at the multiple this snapshot\'s own live tokens trade at for its size, adjusted for growth, years run tokenless and chain breadth. The house watchlist of ',
          el('b', { text: DATA.watchlist_size + ' protocols' }),
          ' is the floor, not the ceiling: the radar adds ',
          el('b', { text: DATA.early_size + ' candidates below it' }),
          '. Implied value is the model\'s claim about a launch that may never happen, never a promise.'
        )
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Candidates ranked' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Below the $50M floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live tokens set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function selectField(id, label, options, value, onchange) {
    var select = el('select', { id: id, 'aria-label': label },
      options.map(function (o) { return el('option', { value: o[0], text: o[1], selected: String(o[0]) === String(value) ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { onchange(select.value); writeHash(); render(); });
    return el('div', { class: 'field' }, el('label', { for: id, text: label }), select);
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).filter(function (c) { return chainCounts[c] >= 3; })
      .sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live tokens', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var wl = el('input', { type: 'checkbox', id: 'wl', checked: state.watchlistOnly ? 'checked' : null });
    wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; render(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      selectField('category', 'Category', [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; })), state.category, function (v) { state.category = v; }),
      selectField('chain', 'Chain', [['all', 'All chains']].concat(chains.map(function (c) { return [c, c + ' (' + chainCounts[c] + ')']; })), state.chain, function (v) { state.chain = v; }),
      selectField('tier', 'Launch tier', [['all', 'All tiers'], ['High', 'High (60+)'], ['Elevated', 'Elevated (47+)'], ['Watch', 'Watch (32+)'], ['Early', 'Early']], state.tier, function (v) { state.tier = v; }),
      selectField('mintvl', 'Min TVL', [[0, 'Any size'], [10000000, '$10M+'], [25000000, '$25M+'], [50000000, '$50M+'], [100000000, '$100M+']], state.minTvl, function (v) { state.minTvl = Number(v); }),
      el('div', { class: 'field' }, el('span', { class: 'flabel', text: 'Watchlist' }), el('label', { class: 'checkline' }, wl, ' House list only')),
      el('div', { class: 'field' }, el('span', { class: 'flabel', text: 'View' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? filteredRows().length + ' of ' + DATA.board_size + ' candidates shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sandbox() {
    function slider(label, min, max, step, value, fmt, onchange) {
      var val = el('b', { text: fmt(value) });
      var input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
      input.addEventListener('input', function () { onchange(Number(input.value)); val.textContent = fmt(Number(input.value)); computeDisplayRanks(); renderTableOnly(); });
      return el('div', { class: 'slider' }, el('label', null, label, val), input);
    }
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset to model', disabled: sandboxActive() ? null : 'disabled', onclick: function () { state.sb = { scale: 1, growthW: M.growth_weight, ageRange: M.maturity_range }; computeDisplayRanks(); render(); } });
    return el('section', { class: 'sandbox' },
      el('div', { class: 'sandbox-head' },
        el('h2', { text: 'Model sandbox' }),
        el('span', { class: 'sub', text: sandboxActive() ? 'Sandbox weights are live: the board below is re-ranked by them. board.json keeps the shipped model.' : 'Drag a weight and the board re-ranks at once, so you can see which rows are robust and which hang on one assumption.' })
      ),
      el('div', { class: 'sliders' },
        slider('Value scale', 0.25, 3, 0.25, state.sb.scale, function (v) { return 'x' + v.toFixed(2); }, function (v) { state.sb.scale = v; }),
        slider('Growth weight', 0, 1, 0.05, state.sb.growthW, function (v) { return v.toFixed(2); }, function (v) { state.sb.growthW = v; }),
        slider('Age weight', 0, 0.9, 0.05, state.sb.ageRange, function (v) { return v.toFixed(2); }, function (v) { state.sb.ageRange = v; }),
        reset
      )
    );
  }

  function sortHeader(key, label, numeric) {
    return el('th', { scope: 'col', class: numeric ? 'num' : null },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  var tableHost = el('div');
  function renderTableOnly() {
    tableHost.textContent = '';
    tableHost.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No candidate matches that filter' }),
        el('p', { text: 'Loosen the search, the tier or the size floor to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.tier = 'all'; state.minTvl = 0; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = 0;
    list.forEach(function (r) { max = Math.max(max, displayImplied(r)); });
    var tbody = el('tbody');
    list.forEach(function (r) {
      var shown = displayImplied(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank', text: '#' + displayRanks[r.slug] }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'an unnamed chain') + (r.on_watchlist ? ' · watchlist' : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'scorecell' },
          el('span', { class: 'num', text: String(r.launch_score) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { class: 't-' + r.tier, style: 'width:' + Math.max(3, r.launch_score) + '%' })),
          el('span', { class: 'chip t-' + r.tier, text: r.tier })
        )),
        el('td', null, el('div', { class: 'scorecell' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((shown / (max || 1)) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(shown) })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: sandboxActive() ? 'Pre-token candidates re-ranked by the sandbox weights. Select a row for its model and farm plan.' : 'Pre-token candidates, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL', true),
            sortHeader('growth', '7d', true),
            sortHeader('age', 'Age', true),
            sortHeader('score', 'Launch score'),
            sortHeader('implied', 'Implied value', true)
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl === null ? 'n/a' : 'x' + r.mcap_tvl.toFixed(3) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Already trading: these protocols have a token, so their market cap is a fact, not a model. Their market-cap-to-TVL ratios are the calibration set the pre-token multiples are fitted on.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'num', text: 'TVL' }), el('th', { scope: 'col', class: 'num', text: '7d' }), el('th', { scope: 'col', class: 'num', text: 'Market cap' }), el('th', { scope: 'col', class: 'num', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var bandRows = M.bands.map(function (b) {
      return el('tr', null,
        el('td', { text: fmtBand(b) }),
        el('td', { class: 'num', text: 'x' + b.multiple.toFixed(4) }),
        el('td', { class: 'num', text: String(b.samples) })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How the radar scores a protocol' }),
      el('p', { class: 'sub', text: 'One function scores every row, from the snapshot\'s figures alone. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula', text: 'implied = tvl x band_multiple(tvl) x (1 + clamp(change_7d, ' + M.growth_floor + ', ' + M.growth_cap + ')/100 x ' + M.growth_weight + ') x (' + M.maturity_floor + ' + min(age_days, ' + M.maturity_days + ')/' + M.maturity_days + ' x ' + M.maturity_range + ') x (1 + 0.025 x extra_chains)' }),
      el('p', { class: 'sub', text: 'The base multiple is fitted, not chosen: for each TVL band it is the median market-cap-to-TVL ratio of the live-token protocols in this same snapshot, interpolated in log-TVL between band anchors so it decays smoothly with size.' }),
      el('table', null,
        el('thead', null, el('tr', null, el('th', { text: 'TVL band' }), el('th', { class: 'num', text: 'Median live multiple' }), el('th', { class: 'num', text: 'Live protocols' }))),
        el('tbody', null, bandRows)
      ),
      el('ul', null,
        el('li', null, el('b', { text: 'Who is ranked. ' }), 'A protocol that records no token and is not a derivative of one that trades: no bridge, liquid-staking or restaking category, no version-marker name, no wrapped or staked product name, no exchange product, no CEX. That is the house watchlist\'s rule with its $50M floor removed, so all ' + DATA.watchlist_size + ' watchlist protocols are on the board and ' + DATA.early_size + ' more join them from below the floor.'),
        el('li', null, el('b', { text: 'Launch score. ' }), 'A separate 0-100 grade of how strongly the record points at a launch worth farming: size on a log scale (35), years run with no token (20), a category prior (20), seven-day momentum (15) and chain breadth (10). It badges and filters the board; rank stays implied value\'s.'),
        el('li', null, el('b', { text: 'What it does not claim. ' }), 'The snapshot cannot say whether or when a token comes. Implied value prices the protocol as if its record held at a launch; a protocol may never issue, and DefiLlama recording no token is not proof none exists.')
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); render(); });

  function partRow(label, value, max) {
    return el('div', { class: 'part' },
      el('span', { text: label }),
      el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((value / max) * 100)) + '%' })),
      el('span', { class: 'num', text: value.toFixed(1) + ' / ' + max })
    );
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var band = bandOf(row.tvl_usd);
    var recomputed = impliedOf(row, { scale: 1, growthW: M.growth_weight, ageRange: M.maturity_range });
    dialog.textContent = '';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'detail-tags' },
          el('span', { class: 'sub', text: 'Rank #' + row.rank + ' of ' + DATA.board_size }),
          el('span', { class: 'chip t-' + row.tier, text: row.tier + ' · ' + row.launch_score }),
          row.on_watchlist ? el('span', { class: 'status', text: 'on the house watchlist' }) : el('span', { class: 'status', text: 'early: below the watchlist floor' })
        ),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, step by step' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Band multiple (' + fmtBand(band) + ')' }), el('b', { text: 'x' + row.base_multiple.toFixed(4) })),
        el('div', null, el('span', { text: 'Growth x (' + fmtPct(row.change_7d) + ' over 7d)' }), el('b', { text: 'x' + row.growth_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Maturity x (' + fmtAge(row.age_days) + ' tokenless)' }), el('b', { text: 'x' + row.maturity_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Breadth x (' + (row.chains ? row.chains.length : 0) + ' chains)' }), el('b', { text: 'x' + row.breadth_multiplier.toFixed(4) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'The band multiple is the median market cap per TVL dollar of ' + band.samples + ' live-token protocols in that band of this snapshot, interpolated to this TVL. The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') })
    ));
    var parts = row.score_parts;
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Launch score ' + row.launch_score + ' of 100' }),
      el('div', { class: 'parts' },
        partRow('Size (log TVL)', parts.size, 35),
        partRow('Years tokenless', parts.age, 20),
        partRow('Category prior', parts.category, 20),
        partRow('7d momentum', parts.momentum, 15),
        partRow('Chain breadth', parts.breadth, 10)
      )
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('div', { class: 'factsline' },
        el('span', null, 'First tracked ', el('b', { text: row.listed_at || 'not recorded' })),
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama slug ', el('b', { class: 'num', text: row.slug })),
        el('span', null, 'Token on record ', el('b', { text: 'none' }))
      )
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    computeDisplayRanks();
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') shell.appendChild(sandbox());
    tableHost = el('div');
    shell.appendChild(tableHost);
    renderTableOnly();
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(el('footer', { class: 'foot' },
      el('span', { text: 'Data: ' + DATA.source }),
      el('span', { text: 'Implied value is a model, not a price, a prediction or financial advice.' })
    ));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
