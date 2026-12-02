// Token Radar Dashboard: Fitted Model, Value Decomposition, Validation Table, Farm Plans, and State Hash.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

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

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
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
    // Support both URLSearchParams and simple key=value pairs or slug
    if (hash.indexOf('=') === -1 && hash.indexOf('&') === -1) {
      state.selected = hash;
      return;
    }
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tab')) state.tab = params.get('tab');
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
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
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar // Fitted Valuation Engine' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot: ' + DATA.as_of }),
        el('span', { text: 'Model: ' + DATA.model_version }),
        el('span', { text: 'Traded peers: ' + DATA.model.traded_count })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Best token launch radar: fitted valuation & held-out validation' }),
        el('p', { text: 'Rankings are derived from least-squares regression on traded protocols (log mcap vs log tvl), category calibration factors, and strict leave-one-out validation. Pre-token protocols with no token traded are ranked by implied market value.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token protocols scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Traded watch section' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category, chain...', value: state.q, 'aria-label': 'Search radar' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    
    var select = el('select', { id: 'category', 'aria-label': 'Filter category' },
      el('option', { value: 'all', text: 'All Categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });

    var btnPre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token Board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var btnLive = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Traded Watchlist (' + DATA.live.length + ')', onclick: function () { state.tab = 'live'; writeHash(); render(); } });

    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'View Mode' }), el('div', { class: 'tabs' }, btnPre, btnLive)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' protocols' : DATA.live.length + ' traded' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocols match your filters' }),
        el('p', { text: 'Try clearing your search query or changing the category filter.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Reset Filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var maxVal = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains || []).slice(0, 2).join(', ') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('span', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(4, Math.round((r.implied_value_usd / maxVal) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status-badge', text: 'Pre-token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', style: 'padding:12px;text-align:left;', text: 'Ranked pre-token protocols. Click any row to inspect value decomposition and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d Growth'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied Value'),
            el('th', { scope: 'col', text: 'Status' })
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
        el('td', { class: 'num', text: 'LIVE' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains || []).slice(0, 2).join(', ') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status-badge', style: 'background:#e0f2fe;color:#0369a1;', text: 'Trading' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', style: 'padding:12px;text-align:left;', text: 'Traded token protocols set aside from ranking. Used as training peers for valuation regression.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d Growth' }), el('th', { scope: 'col', text: 'Market Cap' }), el('th', { scope: 'col', text: 'State' }))),
          tbody
        )
      )
    );
  }

  function methodologyPanel() {
    var m = DATA.model;
    var v = m.validation;
    return el('section', { class: 'panel methodology' },
      el('h2', { text: 'Methodology & Held-Out Validation' }),
      el('p', { class: 'sub', text: 'The valuation model fits log(mcap) = a + b * log(tvl) via least squares across ' + m.traded_count + ' traded protocols (excluding CEX and bridged/wrapped variants), with category multiplier calibration and leave-one-out cross-validation (LOOCV).' }),
      el('div', { class: 'grid-2' },
        el('div', null,
          el('h3', { text: 'Fitted Parameters' }),
          el('div', { class: 'decomposition', style: 'margin-top:8px;' },
            el('div', null, el('span', { text: 'Intercept (a)' }), el('b', { class: 'num', text: String(m.a) })),
            el('div', null, el('span', { text: 'Slope (b)' }), el('b', { class: 'num', text: String(m.b) })),
            el('div', null, el('span', { text: 'R-squared (R²)' }), el('b', { class: 'num', text: String(m.r_squared) })),
            el('div', null, el('span', { text: 'Training Sample Size' }), el('b', { class: 'num', text: String(m.traded_count) }))
          )
        ),
        el('div', null,
          el('h3', { text: 'Validation & Ablation Table' }),
          el('table', { class: 'val-table' },
            el('thead', null, el('tr', null, el('th', { text: 'Metric' }), el('th', { text: 'Baseline' }), el('th', { text: 'Fitted Model' }))),
            el('tbody', null,
              el('tr', null, el('td', { text: 'RMSE (USD)' }), el('td', { class: 'num', text: fmtUsd(v.baseline_rmse) }), el('td', { class: 'num pos', text: fmtUsd(v.model_rmse) })),
              el('td', { text: 'Error Reduction' }), el('td', { colspan: '2', class: 'num pos', text: v.improvement_pct + '% lower error (validated)' }),
              el('tr', null, el('td', { text: 'LOOCV MAE' }), el('td', { colspan: '2', class: 'num', text: fmtUsd(v.loocv_mae) }))
            )
          )
        )
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';

    var d = row.decomposition;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains || []).join(', ') })
      ),
      el('button', { class: 'close', type: 'button', text: 'Close', onclick: function () { dialog.close(); } })
    ));

    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Value Decomposition' }),
      el('div', { class: 'decomposition' },
        el('div', null, el('span', { text: 'Curve Base (TVL regression)' }), el('b', { class: 'num', text: fmtUsd(d.curve_base_usd) })),
        el('div', null, el('span', { text: 'Category Multiplier' }), el('b', { class: 'num', text: d.category_multiplier + 'x' })),
        el('div', null, el('span', { text: '7d Growth Multiplier' }), el('b', { class: 'num', text: d.growth_multiplier + 'x' })),
        el('div', null, el('span', { text: 'Maturity Multiplier' }), el('b', { class: 'num', text: d.maturity_multiplier + 'x' })),
        el('div', null, el('span', { text: 'Final Implied Value' }), el('b', { class: 'num pos', text: fmtUsd(d.final_implied_usd) }))
      ),
      el('p', { class: 'sub', text: 'Calculated from regression parameters a=' + DATA.model.a + ', b=' + DATA.model.b + ' with TVL ' + fmtUsd(row.tvl_usd) + ' and age ' + fmtAge(row.age_days) + '.' })
    ));

    var steps = row.farm_steps || [];
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Actionable Farm Plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(methodologyPanel());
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
