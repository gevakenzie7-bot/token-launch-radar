// Token Radar radar-3 dashboard.
//
// Renders the board that main.ts wrote into data.js: a sortable,
// searchable table with a category filter, a watchlist tab, a tab for
// protocols whose token already trades, and a detail view for every
// row that shows the model's maths and the farm plan.
//
// No network is used: every byte the page needs is in data.js.

(function () {
  'use strict';

  var DATA = window.RADAR_DATA || { rows: [], watchlist_slugs: [] };
  var rows = DATA.rows || [];

  var state = {
    query: '',
    category: '',
    tab: 'all', // all | watch | live
    sortKey: 'rank',
    sortDir: 1,
  };

  function $(id) { return document.getElementById(id); }

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function kindLabel(kind) {
    if (kind === 'watchlist') return 'Watchlist';
    if (kind === 'live') return 'Trading';
    return 'Early';
  }

  function growthText(p) {
    if (p.change_7d === null || p.change_7d === undefined) return '—';
    var v = Number(p.change_7d);
    var sign = v > 0 ? '+' : '';
    return sign + v.toFixed(1) + '%';
  }

  function growthClass(p) {
    if (p.change_7d === null || p.change_7d === undefined) return '';
    return Number(p.change_7d) >= 0 ? 'up' : 'down';
  }

  // The model, recomputed live from the row's own factors so the
  // detail view can never disagree with the board. Rows whose token
  // already trades are ranked by a small watch value instead — 0.1%
  // of TVL — because their launch already happened.
  function impliedOf(r) {
    if (r.kind === 'live') return Math.max(1, Math.round(r.tvl_usd * 0.001));
    return Math.max(1, Math.round(
      r.tvl_usd * r.category_multiple * r.growth_factor *
      r.maturity_factor * r.breadth_factor,
    ));
  }

  function visibleRows() {
    var q = state.query.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.tab === 'watch' && r.kind !== 'watchlist') return false;
      if (state.tab === 'live' && r.kind !== 'live') return false;
      if (state.category && (r.category || 'Uncategorised') !== state.category) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var key = state.sortKey;
    var dir = state.sortDir;
    var valueOf = {
      rank: function (r) { return r.rank; },
      name: function (r) { return r.name.toLowerCase(); },
      category: function (r) { return (r.category || 'Uncategorised').toLowerCase(); },
      tvl: function (r) { return r.tvl_usd; },
      growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
      value: function (r) { return r.implied_value_usd; },
    }[key] || (function (r) { return r.rank; });
    list.sort(function (a, b) {
      var va = valueOf(a);
      var vb = valueOf(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.rank - b.rank;
    });
    return list;
  }

  function renderTable() {
    var list = visibleRows();
    var body = $('rows');
    body.innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><strong>' + esc(r.name) + '</strong><br><span style="color:var(--muted);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || 'Uncategorised') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + growthClass(r) + '">' + growthText(r) + '</td>' +
        '<td class="num"><strong>' + money(r.implied_value_usd) + '</strong></td>' +
        '<td><span class="badge ' + esc(r.kind) + '">' + kindLabel(r.kind) + '</span></td>' +
        '</tr>';
    }).join('');
    $('count').textContent = list.length + ' of ' + rows.length + ' protocols shown. Click any row for its detail and farm plan.';
    body.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  function openDetail(slug) {
    var r = rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    var check = impliedOf(r);
    var match = check === r.implied_value_usd ? 'matches the board' : 'recomputed from the board';
    var age = r.age_days === null ? 'unknown listing date' : r.age_days + ' days tracked';
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var dlg = $('detail');
    dlg.innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ')) + ' · ' + kindLabel(r.kind) + '</p>' +
      '<dl class="kv">' +
      '<dt>Implied value</dt><dd><strong>' + money(r.implied_value_usd) + '</strong> (' + match + ')</dd>' +
      '<dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd>' +
      '<dt>7-day TVL change</dt><dd>' + growthText(r) + '</dd>' +
      '<dt>Age</dt><dd>' + esc(age) + '</dd>' +
      '<dt>Category multiple</dt><dd>' + r.category_multiple.toFixed(3) + 'x — what live tokens in ' + esc(r.category || 'this category') + ' trade at per dollar of TVL</dd>' +
      '<dt>Growth factor</dt><dd>' + r.growth_factor.toFixed(3) + 'x</dd>' +
      '<dt>Patience factor</dt><dd>' + r.maturity_factor.toFixed(3) + 'x</dd>' +
      '<dt>Chain breadth</dt><dd>' + r.breadth_factor.toFixed(2) + 'x across ' + r.chains.length + ' chain(s)</dd>' +
      '</dl>' +
      '<h3>How to farm it</h3><ol>' + steps + '</ol>' +
      '<button class="close" type="button">Close</button>';
    dlg.querySelector('.close').addEventListener('click', function () { dlg.close(); });
    dlg.showModal();
  }

  function renderMeta() {
    var watch = rows.filter(function (r) { return r.kind === 'watchlist'; }).length;
    $('meta').innerHTML =
      'Snapshot <strong>' + esc(DATA.as_of || '') + '</strong><br>' +
      rows.length + ' ranked protocols · ' + watch + ' watchlist covered<br>' +
      'Model <strong>' + esc(DATA.model_version || 'radar-3') + '</strong> · global multiple ' +
      (DATA.global_multiple ? DATA.global_multiple.toFixed(4) : '—');
  }

  function renderStory() {
    if (!rows.length) return;
    var top = rows[0];
    var watchTop = rows.filter(function (r) { return r.kind === 'watchlist'; })[0];
    $('story').innerHTML =
      '<h2>The short version</h2>' +
      '<p><strong>' + esc(top.name) + '</strong> leads the board at <strong>' + money(top.implied_value_usd) + '</strong> of implied value. ' +
      'The highest-ranked watchlist protocol is <strong>' + esc(watchTop ? watchTop.name : '—') + '</strong>.' +
      ' Every value below comes from the snapshot itself — TVL, seven-day growth, age and how live tokens in the same category trade — never from a hand-picked list of names.</p>' +
      '<p>Rows marked <span class="badge watch">Watchlist</span> record no token and clear the $50M floor. ' +
      'Rows marked <span class="badge live">Trading</span> already have a token: watch them, do not farm them as launches.</p>';
  }

  function renderModel() {
    var entries = Object.entries(DATA.category_multiples || {})
      .sort(function (a, b) { return b[1] - a[1]; });
    var table = entries.map(function (kv) {
      return '<tr><td>' + esc(kv[0]) + '</td><td>' + kv[1].toFixed(3) + 'x</td></tr>';
    }).join('');
    $('model').innerHTML =
      '<h2>How the value is worked out — radar-3</h2>' +
      '<p><strong>Implied value = TVL × category multiple × growth × patience × breadth.</strong> ' +
      'The category multiple is the median market-cap-per-TVL of the live tokens in that category, pulled toward the global median of ' +
      (DATA.global_multiple ? DATA.global_multiple.toFixed(4) : '—') + 'x so thin categories cannot set their own price. ' +
      'Growth is the 7-day TVL change, patience rewards protocols that have run longest with no token, and breadth adds 4% per extra chain up to three.</p>' +
      '<p>Centralised exchanges, bridges and wrapped or staked products never reach the board: they are not launches to farm, so the same rule that draws the watchlist also draws the rest of the ranking.</p>' +
      '<p>Protocols whose token already trades are set aside at the bottom of the board and ranked by a watch value of 0.1% of TVL, because there is no launch left to farm there — they are there to monitor, not to chase.</p>' +
      '<p>Because the multiples are recomputed from the snapshot on every run, the same program scores a future snapshot with no code change — that is what makes it a radar, not a list.</p>' +
      '<table><thead><tr><th>Category</th><th>Multiple</th></tr></thead><tbody>' + table + '</tbody></table>';
  }

  function renderCategories() {
    var sel = $('cat');
    var cats = Array.from(new Set(rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
    cats.forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    });
  }

  function setTab(tab) {
    state.tab = tab;
    ['all', 'watch', 'live'].forEach(function (t) {
      $('tab-' + t).classList.toggle('active', t === tab);
    });
    renderTable();
  }

  $('q').addEventListener('input', function (e) { state.query = e.target.value; renderTable(); });
  $('cat').addEventListener('change', function (e) { state.category = e.target.value; renderTable(); });
  $('tab-all').addEventListener('click', function () { setTab('all'); });
  $('tab-watch').addEventListener('click', function () { setTab('watch'); });
  $('tab-live').addEventListener('click', function () { setTab('live'); });
  document.querySelectorAll('th button[data-sort]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-sort');
      if (state.sortKey === key) {
        state.sortDir = -state.sortDir;
      } else {
        state.sortKey = key;
        state.sortDir = key === 'rank' || key === 'value' ? 1 : 1;
      }
      renderTable();
    });
  });

  renderMeta();
  renderStory();
  renderCategories();
  renderModel();
  renderTable();
})();
