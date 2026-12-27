(() => {
  'use strict';

  const SUMMARY_URL = './data/summary.json';
  const MONTH_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  const state = {
    meta: null,
    monthlyIncome: [],   // [year, ym, amount]
    expenseAgg: [],      // [year, ym, category, mode, dayName, amount, count]
    subcategoryAgg: [],  // [year, category, mode, subcategory, amount]
    nonSpending: new Set(),
    selectedYears: new Set(),
    selectedCategories: new Set(),
    excludeSavings: true,
    categorySearch: '',
    charts: {
      trend: null,
      categories: null,
      modes: null,
      dow: null,
      compare: null,
    },
  };

  const $ = (id) => document.getElementById(id);

  function formatINR(value) {
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '-' : '';
    return `${sign}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text ?? '');
    return div.innerHTML;
  }

  function monthLabel(ym) {
    const [y, m] = ym.split('-');
    return `${MONTH_SHORT[parseInt(m, 10) - 1]} ${y}`;
  }

  function getMedian(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }

  function getChartColors() {
    const style = getComputedStyle(document.documentElement);
    const isDark =
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    return {
      text: style.getPropertyValue('--text-muted').trim() || (isDark ? '#9aa7b8' : '#5a6678'),
      grid: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
    };
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      state.charts[key] = null;
    }
  }

  function showError(msg) {
    $('loading').classList.add('hidden');
    const el = $('status-banner');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  async function loadSummary() {
    try {
      const response = await fetch(SUMMARY_URL, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (!data || !data.meta || !Array.isArray(data.expense_agg)) {
        throw new Error('Unexpected summary.json format');
      }

      state.meta = data.meta;
      state.monthlyIncome = data.monthly_income || [];
      state.expenseAgg = data.expense_agg || [];
      state.subcategoryAgg = data.subcategory_agg || [];
      state.nonSpending = new Set(data.meta.non_spending || []);
      state.selectedYears = new Set(data.meta.years || []);
      state.selectedCategories = new Set(data.meta.categories || []);

      $('loading').classList.add('hidden');
      $('app-content').classList.remove('hidden');

      renderFilterControls();
      renderAll();
    } catch (err) {
      showError(
        `Could not load summary data (${err.message}). If opening locally, run a local web server (e.g. python -m http.server 8000) in the web/ folder.`
      );
    }
  }

  function renderFilterControls() {
    const yearWrap = $('year-filters');
    yearWrap.innerHTML = '';
    for (const year of state.meta.years) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chip${state.selectedYears.has(year) ? ' active' : ''}`;
      btn.textContent = String(year);
      btn.setAttribute('aria-pressed', String(state.selectedYears.has(year)));
      btn.addEventListener('click', () => {
        if (state.selectedYears.has(year)) {
          state.selectedYears.delete(year);
        } else {
          state.selectedYears.add(year);
        }
        renderYearChipStates();
        renderAll();
      });
      yearWrap.appendChild(btn);
    }

    renderCategoryCheckboxes();
  }

  function renderYearChipStates() {
    const buttons = $('year-filters').querySelectorAll('.chip');
    buttons.forEach((btn) => {
      const y = Number(btn.textContent);
      const active = state.selectedYears.has(y);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function renderCategoryCheckboxes() {
    const wrap = $('category-filters');
    wrap.innerHTML = '';
    const query = state.categorySearch.trim().toLowerCase();
    const visibleCats = state.meta.categories.filter((c) =>
      c.toLowerCase().includes(query)
    );

    if (visibleCats.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'filter-help';
      msg.style.padding = '0.35rem';
      msg.textContent = 'No matching categories.';
      wrap.appendChild(msg);
      return;
    }

    for (const cat of visibleCats) {
      const label = document.createElement('label');
      label.className = 'cat-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.selectedCategories.has(cat);
      cb.addEventListener('change', () => {
        if (cb.checked) {
          state.selectedCategories.add(cat);
        } else {
          state.selectedCategories.delete(cat);
        }
        renderAll();
      });

      const span = document.createElement('span');
      span.textContent = cat;

      label.appendChild(cb);
      label.appendChild(span);
      wrap.appendChild(label);
    }
  }

  function getFilteredData() {
    const incRows = state.monthlyIncome.filter(([y]) => state.selectedYears.has(y));
    let expRows = state.expenseAgg.filter(([y]) => state.selectedYears.has(y));
    if (state.excludeSavings) {
      expRows = expRows.filter(([, , cat]) => !state.nonSpending.has(cat));
    }
    const expCatRows = expRows.filter(([, , cat]) => state.selectedCategories.has(cat));
    return { incRows, expRows, expCatRows };
  }

  function renderAll() {
    const hasYears = state.selectedYears.size > 0;
    $('no-year-warning').classList.toggle('hidden', hasYears);

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      if (!hasYears && panel.id !== 'tab-about') {
        panel.style.opacity = '0.45';
        panel.style.pointerEvents = 'none';
      } else {
        panel.style.opacity = '';
        panel.style.pointerEvents = '';
      }
    });

    if (!hasYears) return;

    const sets = getFilteredData();
    renderOverview(sets);
    renderInsights(sets);
    populateTryItSelects(sets.expRows);
    renderTryIt(sets.expRows);
  }

  function renderOverview({ incRows, expRows }) {
    const selectedSorted = [...state.selectedYears].sort((a, b) => a - b);
    const totalIncome = incRows.reduce((s, [, , amt]) => s + amt, 0);
    const totalExpense = expRows.reduce((s, [, , , , , amt]) => s + amt, 0);
    const net = totalIncome - totalExpense;
    const savingsPct = totalIncome > 0 ? (net / totalIncome) * 100 : null;

    $('kpi-income').textContent = formatINR(totalIncome);
    $('kpi-expense').textContent = formatINR(totalExpense);
    $('kpi-net').textContent = formatINR(net);
    $('kpi-savings-pct').textContent =
      savingsPct !== null ? `${savingsPct.toFixed(1)}%` : 'N/A';

    let totalRows = 0;
    let transferCount = 0;
    let transferSum = 0;
    for (const y of selectedSorted) {
      const ys = state.meta.year_stats[String(y)];
      if (!ys) continue;
      totalRows += ys.rows;
      transferCount += ys.transfer_count;
      transferSum += ys.transfer_sum;
    }

    const firstYear = selectedSorted[0];
    const lastYear = selectedSorted[selectedSorted.length - 1];
    const minDate = state.meta.year_stats[String(firstYear)].min_date;
    const maxDate = state.meta.year_stats[String(lastYear)].max_date;

    const scopeText = state.excludeSavings
      ? 'excluding Money Transfer, Investment, and Public Provident Fund'
      : 'including all Expense categories';

    $('overview-caption').innerHTML =
      `Showing <strong>${totalRows.toLocaleString('en-IN')}</strong> transactions from ` +
      `<strong>${escapeHtml(minDate)}</strong> to <strong>${escapeHtml(maxDate)}</strong> (INR). ` +
      `Expenses are counted ${scopeText}.`;

    const takeaways = [];
    if (totalIncome > 0 && savingsPct !== null) {
      takeaways.push(
        `You kept <strong>${savingsPct.toFixed(1)}%</strong> of recorded income (<strong>${formatINR(net)}</strong> net after expenses).`
      );
    } else {
      takeaways.push(
        'There are no <code>Income</code> entries in the selected year(s), so savings % is shown as N/A.'
      );
    }

    if (expRows.length > 0) {
      const catTotals = new Map();
      const modeTotals = new Map();
      const monthTotals = new Map();

      for (const [, ym, cat, mode, , amt] of expRows) {
        catTotals.set(cat, (catTotals.get(cat) || 0) + amt);
        modeTotals.set(mode, (modeTotals.get(mode) || 0) + amt);
        monthTotals.set(ym, (monthTotals.get(ym) || 0) + amt);
      }

      const [topCat, topCatVal] = [...catTotals.entries()].sort((a, b) => b[1] - a[1])[0];
      const topShare = totalExpense > 0 ? (topCatVal / totalExpense) * 100 : 0;
      takeaways.push(
        `The largest expense category is <strong>${escapeHtml(topCat)}</strong> at <strong>${formatINR(topCatVal)}</strong> (${topShare.toFixed(1)}% of expenses).`
      );

      const [topMode, topModeVal] = [...modeTotals.entries()].sort((a, b) => b[1] - a[1])[0];
      takeaways.push(
        `The most-used payment mode by total value is <strong>${escapeHtml(topMode)}</strong> (<strong>${formatINR(topModeVal)}</strong>).`
      );

      const mVals = [...monthTotals.values()];
      if (mVals.length > 0) {
        const avgMonthly = mVals.reduce((s, v) => s + v, 0) / mVals.length;
        takeaways.push(
          `Average monthly expense across active months is <strong>${formatINR(avgMonthly)}</strong>.`
        );
      }
    }

    if (transferCount > 0) {
      takeaways.push(
        `There are also <strong>${transferCount.toLocaleString('en-IN')}</strong> <code>Transfer-Out</code> entries totalling <strong>${formatINR(transferSum)}</strong> (not counted as regular expenses).`
      );
    }

    if (state.selectedYears.has(2018)) {
      takeaways.push(
        'Note: the dataset ends on <strong>20 Sep 2018</strong>, so September 2018 and the year 2018 are incomplete.'
      );
    }

    $('takeaways-list').innerHTML = takeaways.map((t) => `<li>${t}</li>`).join('');

    $('yearly-table-body').innerHTML = selectedSorted
      .map((y) => {
        const yi = incRows.filter(([ry]) => ry === y).reduce((s, [, , amt]) => s + amt, 0);
        const ye = expRows.filter(([ry]) => ry === y).reduce((s, [, , , , , amt]) => s + amt, 0);
        const yn = yi - ye;
        const ys = yi > 0 ? `${((yn / yi) * 100).toFixed(1)}%` : 'N/A';
        const label = y === 2018 ? '2018 (through 20 Sep)' : String(y);
        return `
          <tr>
            <td>${label}</td>
            <td class="num">${formatINR(yi)}</td>
            <td class="num">${formatINR(ye)}</td>
            <td class="num">${formatINR(yn)}</td>
            <td class="num">${ys}</td>
          </tr>
        `;
      })
      .join('');
  }

  function renderInsights({ incRows, expRows, expCatRows }) {
    const colors = getChartColors();

    // 1. Monthly Income vs Expense
    const incMap = new Map();
    for (const [, ym, amt] of incRows) {
      incMap.set(ym, (incMap.get(ym) || 0) + amt);
    }
    const expMap = new Map();
    for (const [, ym, , , , amt] of expRows) {
      expMap.set(ym, (expMap.get(ym) || 0) + amt);
    }
    const allMonths = [...new Set([...incMap.keys(), ...expMap.keys()])].sort();

    destroyChart('trend');
    state.charts.trend = new Chart($('chart-trend'), {
      type: 'line',
      data: {
        labels: allMonths.map(monthLabel),
        datasets: [
          {
            label: 'Income',
            data: allMonths.map((k) => incMap.get(k) || 0),
            borderColor: '#2E8B57',
            backgroundColor: 'rgba(46, 139, 87, 0.14)',
            tension: 0.25,
            pointRadius: 2.5,
            borderWidth: 2,
          },
          {
            label: 'Expense',
            data: allMonths.map((k) => expMap.get(k) || 0),
            borderColor: '#D9534F',
            backgroundColor: 'rgba(217, 83, 79, 0.14)',
            tension: 0.25,
            pointRadius: 2.5,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: colors.text } },
          tooltip: {
            callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatINR(ctx.parsed.y)}` },
          },
        },
        scales: {
          x: { ticks: { color: colors.text, maxRotation: 45 }, grid: { color: colors.grid } },
          y: {
            ticks: { color: colors.text, callback: (v) => formatINR(v) },
            grid: { color: colors.grid },
          },
        },
      },
    });

    // 2. Top 10 Expense Categories
    destroyChart('categories');
    const isEmpty = expCatRows.length === 0;
    $('cat-empty-msg').classList.toggle('hidden', !isEmpty);
    $('chart-categories').classList.toggle('hidden', isEmpty);
    if (!isEmpty) {
      const catTotals = new Map();
      for (const [, , cat, , , amt] of expCatRows) {
        catTotals.set(cat, (catTotals.get(cat) || 0) + amt);
      }
      const topCats = [...catTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

      state.charts.categories = new Chart($('chart-categories'), {
        type: 'bar',
        data: {
          labels: topCats.map(([c]) => c),
          datasets: [{ label: 'Total Spend', data: topCats.map(([, v]) => v), backgroundColor: '#4C78A8', borderRadius: 5 }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatINR(ctx.parsed.x) } } },
          scales: {
            x: { ticks: { color: colors.text, callback: (v) => formatINR(v) }, grid: { color: colors.grid } },
            y: { ticks: { color: colors.text }, grid: { display: false } },
          },
        },
      });
    }

    // 3. Spending by Payment Mode
    destroyChart('modes');
    $('mode-empty-msg').classList.toggle('hidden', !isEmpty);
    $('chart-modes').classList.toggle('hidden', isEmpty);
    if (!isEmpty) {
      const modeTotals = new Map();
      for (const [, , , mode, , amt] of expCatRows) {
        modeTotals.set(mode, (modeTotals.get(mode) || 0) + amt);
      }
      const sortedModes = [...modeTotals.entries()].sort((a, b) => b[1] - a[1]);

      state.charts.modes = new Chart($('chart-modes'), {
        type: 'bar',
        data: {
          labels: sortedModes.map(([m]) => m),
          datasets: [{ label: 'Total Spend', data: sortedModes.map(([, v]) => v), backgroundColor: '#59A14F', borderRadius: 5 }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatINR(ctx.parsed.x) } } },
          scales: {
            x: { ticks: { color: colors.text, callback: (v) => formatINR(v) }, grid: { color: colors.grid } },
            y: { ticks: { color: colors.text }, grid: { display: false } },
          },
        },
      });
    }

    // 4. Spending by Day of Week
    destroyChart('dow');
    $('dow-empty-msg').classList.toggle('hidden', !isEmpty);
    $('chart-dow').classList.toggle('hidden', isEmpty);
    if (!isEmpty) {
      const dowMap = new Map();
      for (const [, , , , dayName, amt] of expCatRows) {
        dowMap.set(dayName, (dowMap.get(dayName) || 0) + amt);
      }
      const dayOrder = state.meta.day_order;

      state.charts.dow = new Chart($('chart-dow'), {
        type: 'bar',
        data: {
          labels: dayOrder,
          datasets: [{ label: 'Total Spend', data: dayOrder.map((d) => dowMap.get(d) || 0), backgroundColor: '#F28E2B', borderRadius: 5 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatINR(ctx.parsed.y) } } },
          scales: {
            x: { ticks: { color: colors.text }, grid: { display: false } },
            y: { ticks: { color: colors.text, callback: (v) => formatINR(v) }, grid: { color: colors.grid } },
          },
        },
      });
    }
  }

  function populateTryItSelects(expRows) {
    const catSelect = $('try-category');
    const prevCat = catSelect.value;
    const cats = [...new Set(expRows.map(([, , cat]) => cat))].sort((a, b) => a.localeCompare(b));

    catSelect.innerHTML = cats
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');

    if (cats.includes(prevCat)) {
      catSelect.value = prevCat;
    } else if (cats.includes('Food')) {
      catSelect.value = 'Food';
    }

    populateTryItModes(expRows);
  }

  function populateTryItModes(expRows) {
    const chosenCat = $('try-category').value;
    const modeSelect = $('try-mode');
    const prevMode = modeSelect.value;
    const modes = [
      ...new Set(expRows.filter(([, , cat]) => cat === chosenCat).map(([, , , mode]) => mode)),
    ].sort((a, b) => a.localeCompare(b));

    modeSelect.innerHTML = ['All modes', ...modes]
      .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
      .join('');

    if (prevMode === 'All modes' || modes.includes(prevMode)) {
      modeSelect.value = prevMode;
    } else {
      modeSelect.value = 'All modes';
    }
  }

  function renderTryIt(expRows) {
    const feedback = $('try-feedback');
    const resultsWrap = $('try-results');
    const chosenCat = $('try-category').value;
    const chosenMode = $('try-mode').value;
    const budget = Number($('try-budget').value);

    if (!chosenCat) {
      feedback.textContent = 'No expense categories are available for the selected years.';
      feedback.className = 'banner banner-warning';
      resultsWrap.classList.add('hidden');
      return;
    }

    if (Number.isNaN(budget) || budget <= 0) {
      feedback.textContent = 'Please enter a budget greater than ₹0 to compare against past spending.';
      feedback.className = 'banner banner-warning';
      resultsWrap.classList.add('hidden');
      return;
    }

    let subset = expRows.filter(([, , cat]) => cat === chosenCat);
    if (chosenMode && chosenMode !== 'All modes') {
      subset = subset.filter(([, , , mode]) => mode === chosenMode);
    }

    const monthlyMap = new Map();
    let txCount = 0;
    for (const [, ym, , , , amt, cnt] of subset) {
      monthlyMap.set(ym, (monthlyMap.get(ym) || 0) + amt);
      txCount += cnt;
    }

    const monthlyEntries = [...monthlyMap.entries()].filter(([, v]) => v > 0);
    if (monthlyEntries.length === 0) {
      feedback.textContent = 'No recorded expenses match this category and payment mode in the selected years.';
      feedback.className = 'banner banner-info';
      resultsWrap.classList.add('hidden');
      return;
    }

    resultsWrap.classList.remove('hidden');

    const values = monthlyEntries.map(([, v]) => v);
    const histAvg = values.reduce((s, v) => s + v, 0) / values.length;
    const histMed = getMedian(values);

    let maxEntry = monthlyEntries[0];
    for (const entry of monthlyEntries) {
      if (entry[1] > maxEntry[1]) maxEntry = entry;
    }
    const [maxYm, histMax] = maxEntry;

    const diff = budget - histAvg;
    const diffPct = histAvg > 0 ? (diff / histAvg) * 100 : 0;

    if (budget < histAvg * 0.9) {
      feedback.innerHTML =
        `Your budget of <strong>${formatINR(budget)}</strong> is <strong>${formatINR(Math.abs(diff))}</strong> ` +
        `(${Math.abs(diffPct).toFixed(1)}%) <strong>below</strong> the historical monthly average for <strong>${escapeHtml(chosenCat)}</strong>.`;
      feedback.className = 'banner banner-success';
    } else if (budget <= histAvg * 1.1) {
      feedback.innerHTML =
        `Your budget of <strong>${formatINR(budget)}</strong> is <strong>close to</strong> the historical ` +
        `monthly average (<strong>${formatINR(histAvg)}</strong>) for <strong>${escapeHtml(chosenCat)}</strong>.`;
      feedback.className = 'banner banner-info';
    } else {
      feedback.innerHTML =
        `Your budget of <strong>${formatINR(budget)}</strong> is <strong>${formatINR(diff)}</strong> ` +
        `(${diffPct.toFixed(1)}%) <strong>above</strong> the historical monthly average for <strong>${escapeHtml(chosenCat)}</strong>.`;
      feedback.className = 'banner banner-warning';
    }

    $('try-kpi-budget').textContent = formatINR(budget);
    $('try-kpi-avg').textContent = formatINR(histAvg);
    $('try-kpi-med').textContent = formatINR(histMed);
    $('try-kpi-max-label').textContent = `Highest (${monthLabel(maxYm)})`;
    $('try-kpi-max').textContent = formatINR(histMax);

    const colors = getChartColors();
    destroyChart('compare');
    state.charts.compare = new Chart($('chart-compare'), {
      type: 'bar',
      data: {
        labels: ['Your Budget', 'Monthly Avg', 'Monthly Median', 'Highest Month'],
        datasets: [
          {
            label: 'Amount',
            data: [budget, histAvg, histMed, histMax],
            backgroundColor: ['#4C78A8', '#59A14F', '#72B7B2', '#E45756'],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => formatINR(ctx.parsed.y) } } },
        scales: {
          x: { ticks: { color: colors.text }, grid: { display: false } },
          y: { ticks: { color: colors.text, callback: (v) => formatINR(v) }, grid: { color: colors.grid } },
        },
      },
    });

    $('try-caption').innerHTML =
      `Calculated from <strong>${txCount.toLocaleString('en-IN')}</strong> transaction(s) across ` +
      `<strong>${monthlyEntries.length}</strong> active month(s) in the selected years. Note: Sep 2018 is partial if included.`;

    // Top 5 subcategories
    let subRows = state.subcategoryAgg.filter(
      ([y, cat]) => state.selectedYears.has(y) && cat === chosenCat
    );
    if (chosenMode && chosenMode !== 'All modes') {
      subRows = subRows.filter(([, , mode]) => mode === chosenMode);
    }
    const subMap = new Map();
    for (const [, , , sub, amt] of subRows) {
      subMap.set(sub, (subMap.get(sub) || 0) + amt);
    }
    const topSubs = [...subMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topSum = topSubs.reduce((s, [, v]) => s + v, 0);

    $('try-subs-title').textContent = `Top subcategories in ${chosenCat}`;
    $('try-subs-body').innerHTML = topSubs
      .map(([sub, val]) => {
        const share = topSum > 0 ? (val / topSum) * 100 : 0;
        return `
          <tr>
            <td>${escapeHtml(sub)}</td>
            <td class="num">${formatINR(val)}</td>
            <td class="num">${share.toFixed(1)}%</td>
          </tr>
        `;
      })
      .join('');
  }

  function bindEvents() {
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.tab').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('.tab-panel').forEach((p) => {
          p.classList.toggle('active', p.id === `tab-${target}`);
        });
      });
    });

    $('exclude-savings').addEventListener('change', (e) => {
      state.excludeSavings = e.target.checked;
      renderAll();
    });

    $('category-search').addEventListener('input', (e) => {
      state.categorySearch = e.target.value;
      renderCategoryCheckboxes();
    });

    $('cat-select-all').addEventListener('click', () => {
      state.selectedCategories = new Set(state.meta.categories);
      renderCategoryCheckboxes();
      renderAll();
    });

    $('cat-clear-all').addEventListener('click', () => {
      state.selectedCategories.clear();
      renderCategoryCheckboxes();
      renderAll();
    });

    $('try-category').addEventListener('change', () => {
      const { expRows } = getFilteredData();
      populateTryItModes(expRows);
      renderTryIt(expRows);
    });

    $('try-mode').addEventListener('change', () => {
      renderTryIt(getFilteredData().expRows);
    });

    $('try-budget').addEventListener('input', () => {
      renderTryIt(getFilteredData().expRows);
    });

    const openSidebar = () => {
      $('sidebar').classList.add('open');
      $('sidebar-backdrop').classList.remove('hidden');
      $('open-filters').setAttribute('aria-expanded', 'true');
    };
    const closeSidebar = () => {
      $('sidebar').classList.remove('open');
      $('sidebar-backdrop').classList.add('hidden');
      $('open-filters').setAttribute('aria-expanded', 'false');
    };
    $('open-filters').addEventListener('click', openSidebar);
    $('close-filters').addEventListener('click', closeSidebar);
    $('sidebar-backdrop').addEventListener('click', closeSidebar);

    const savedTheme = localStorage.getItem('pfa-theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', savedTheme);
    }

    $('theme-toggle').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDarkNow = current ? current === 'dark' : systemDark;
      const next = isDarkNow ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('pfa-theme', next);
      if (state.meta) {
        renderAll();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    loadSummary();
  });
})();
