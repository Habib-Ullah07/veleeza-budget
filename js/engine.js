/* Veleeza ADHD Budget Planner — calculation engine (pure functions, no DOM).
   Works in the browser (window.VEngine) and in Node (module.exports) for tests.
   All money is handled internally in integer cents to avoid floating-point drift.
   All dates are 'YYYY-MM-DD' strings handled in UTC so time zones / DST never shift a day. */
(function (root) {
  'use strict';

  var SCHEMA_VERSION = 2;
  var APP_ID = 'veleeza-adhd-budget-planner';

  /* ---------- money ---------- */
  function cents(x) { var n = Number(x); return isFinite(n) ? Math.round(n * 100) : 0; }
  function fromCents(c) { return Math.round(c) / 100; }
  function round2(x) { return Math.round(Number(x) * 100) / 100; }

  /* ---------- dates ---------- */
  var DAY = 86400000;
  function isISODate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = parse(s); return toISO(d) === s;
  }
  function parse(s) { var p = s.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function toISO(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function addDays(s, n) { return toISO(parse(s) + n * DAY); }
  function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / DAY); } /* b - a */
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); } /* m: 1-12 */
  function ym(s) { return s.slice(0, 7); }
  function monthStart(s) { return s.slice(0, 7) + '-01'; }
  function monthEnd(s) { var y = +s.slice(0, 4), m = +s.slice(5, 7); return s.slice(0, 7) + '-' + pad(daysInMonth(y, m)); }
  function addMonthsClamp(s, n, day) {
    /* move s by n months, using `day` (or s's day) clamped to the month length */
    var y = +s.slice(0, 4), m = +s.slice(5, 7) - 1 + n, d = day || +s.slice(8, 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var dim = daysInMonth(y, m + 1);
    return y + '-' + pad(m + 1) + '-' + pad(Math.min(d, dim));
  }
  function monthsBetween(a, b) { /* whole calendar months from a's month to b's month */
    return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  }
  function todayISO(now) {
    var d = now ? new Date(now) : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); /* local calendar day */
  }

  /* ---------- recurring schedules ---------- */
  /* Returns all occurrence dates of a schedule within [from, to] (inclusive), never before `anchor`.
     freq: weekly | biweekly | semimonthly | monthly | quarterly | yearly | once | irregular */
  function occurrences(sched, from, to) {
    var out = [], a = sched.anchor, f = sched.frequency;
    if (!isISODate(a) || !isISODate(from) || !isISODate(to) || from > to) return out;
    var lo = from < a ? a : from;
    if (f === 'once') { if (a >= from && a <= to) out.push(a); return out; }
    if (f === 'irregular') return out;
    if (f === 'weekly' || f === 'biweekly') {
      var step = f === 'weekly' ? 7 : 14;
      var k = Math.ceil(diffDays(a, lo) / step); if (k < 0) k = 0;
      for (var d = addDays(a, k * step); d <= to; d = addDays(d, step)) out.push(d);
      return out;
    }
    if (f === 'semimonthly') {
      var d1 = clampDay(sched.day1 || 1), d2 = clampDay(sched.day2 || 15);
      var cur = monthStart(lo);
      while (cur <= to) {
        var days = [d1, d2].sort(function (x, y) { return x - y; });
        for (var i = 0; i < days.length; i++) {
          var dd = addMonthsClamp(cur, 0, days[i]);
          if (dd >= lo && dd <= to && out.indexOf(dd) < 0) out.push(dd);
        }
        cur = addMonthsClamp(cur, 1, 1);
      }
      return out;
    }
    var stepM = f === 'monthly' ? 1 : f === 'quarterly' ? 3 : f === 'yearly' ? 12 : 0;
    if (!stepM) return out;
    var dayOf = +a.slice(8, 10);
    var n = Math.max(0, Math.floor(monthsBetween(a, lo) / stepM) - 1);
    for (var guard = 0; guard < 2000; guard++, n++) {
      var occ = addMonthsClamp(a, n * stepM, dayOf);
      if (occ > to) break;
      if (occ >= lo) out.push(occ);
    }
    return out;
  }
  function clampDay(d) { d = Math.round(+d || 1); return Math.min(31, Math.max(1, d)); }

  function periodsPerYear(freq) {
    return { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12, quarterly: 4, yearly: 1 }[freq] || 0;
  }

  /* ---------- state helpers ---------- */
  function byId(list, id) { for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i]; return null; }
  function primaryIncome(state) {
    var inc = (state.income || []).filter(function (i) { return i.frequency !== 'irregular' && isISODate(i.anchor); });
    var p = inc.filter(function (i) { return i.primary; })[0];
    return p || inc[0] || null;
  }

  /* Effect of a transaction on the spending account, in cents.
     expense: money leaves the account (unless paid from a savings fund)
     income / refund: money enters the account
     transfer: account -> savings fund      fund_withdraw: savings fund -> account
     debtpay: account -> debt */
  function accountEffect(t) {
    var a = cents(t.amount);
    switch (t.type) {
      case 'income': case 'refund': case 'fund_withdraw': return a;
      case 'expense': return t.fundId ? 0 : -a;
      case 'transfer': case 'debtpay': return -a;
      default: return 0;
    }
  }

  /* Current account balance (estimate).
     The verified balance is what the user's bank showed at the END of `asOf`, so it already
     includes everything dated on/before asOf. Only transactions dated after asOf and up to today
     are applied — this is what prevents double counting. Future-dated entries are ignored. */
  /* Does this entry change the balance estimate?
     - dated after the balance date: yes
     - dated ON the balance date: only if the balance was typed "as of right now" (setAt) and the entry was
       added after that moment — so a coffee added an hour after setting up is counted, but nothing twice. */
  function countsAfterBalance(t, b) {
    if (!b || !isISODate(b.asOf)) return false;
    if (t.date > b.asOf) return true;
    return t.date === b.asOf && !!b.setAt && !!t.createdAt && t.createdAt > b.setAt;
  }
  function currentBalance(state, today) {
    var b = state.settings && state.settings.balance;
    if (!b || !isISODate(b.asOf)) return { known: false, cents: 0, applied: 0, asOf: null };
    var c = cents(b.amount), n = 0;
    (state.transactions || []).forEach(function (t) {
      if (countsAfterBalance(t, b) && t.date <= today) { c += accountEffect(t); n++; }
    });
    return { known: true, cents: c, applied: n, asOf: b.asOf };
  }

  /* ---------- pay schedule ---------- */
  function paydays(state, from, to, onlyPrimary) {
    var list = [];
    var srcs = onlyPrimary ? [primaryIncome(state)].filter(Boolean) : (state.income || []);
    srcs.forEach(function (inc) {
      occurrences(inc, from, to).forEach(function (d) {
        list.push({ date: d, incomeId: inc.id, name: inc.name, cents: cents(inc.amount) });
      });
    });
    return list.sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
  }
  function nextPayday(state, today) {
    var p = primaryIncome(state); if (!p) return null;
    var occ = occurrences(p, addDays(today, 1), addDays(today, 400));
    return occ[0] || null;
  }
  function lastPayday(state, today) {
    var p = primaryIncome(state); if (!p) return null;
    var occ = occurrences(p, addDays(today, -400), today);
    return occ.length ? occ[occ.length - 1] : null;
  }
  /* Pay periods of the primary income: [payday, next payday - 1] */
  function payPeriods(state, from, count) {
    var p = primaryIncome(state); if (!p) return [];
    var occ = occurrences(p, addDays(from, -400), addDays(from, 40 * (count + 2)));
    var res = [];
    for (var i = 0; i < occ.length - 1; i++) {
      var end = addDays(occ[i + 1], -1);
      if (end < from) continue;
      res.push({ start: occ[i], end: end, payday: occ[i] });
      if (res.length >= count) break;
    }
    return res;
  }
  /* months (YYYY-MM) in which a source pays 3+ times (biweekly/weekly edge case) */
  function extraPaycheckMonths(inc, year) {
    var occ = occurrences(inc, year + '-01-01', year + '-12-31'), m = {};
    occ.forEach(function (d) { m[ym(d)] = (m[ym(d)] || 0) + 1; });
    var base = inc.frequency === 'weekly' ? 4 : 2;
    return Object.keys(m).filter(function (k) { return m[k] > base; }).map(function (k) { return { month: k, count: m[k] }; });
  }

  /* ---------- bills ---------- */
  function billPaidRecord(state, billId, due) {
    var list = state.billPayments || [];
    for (var i = 0; i < list.length; i++) if (list[i].billId === billId && list[i].due === due) return list[i];
    return null;
  }
  /* All bill occurrences in [from, to] with their status relative to today. */
  function billOccurrences(state, from, to, today) {
    var out = [];
    (state.bills || []).forEach(function (b) {
      if (b.archived) return;
      occurrences(b, from, to).forEach(function (d) {
        var paid = billPaidRecord(state, b.id, d);
        var status = paid ? 'paid' : d < today ? 'overdue' : diffDays(today, d) <= 6 ? 'soon' : 'upcoming';
        out.push({ billId: b.id, name: b.name, due: d, cents: cents(b.amount), paid: !!paid, paidOn: paid ? paid.paidOn : null, status: status, categoryId: b.categoryId, autopay: !!b.autopay });
      });
    });
    return out.sort(function (x, y) { return x.due < y.due ? -1 : x.due > y.due ? 1 : 0; });
  }
  function trackingStart(state) {
    var s = state.settings || {};
    if (isISODate(s.trackingStart)) return s.trackingStart;
    if (s.balance && isISODate(s.balance.asOf)) return s.balance.asOf;
    return null;
  }

  /* ---------- debts ---------- */
  function debtBalance(state, debt, today) {
    var c = cents(debt.balance), since = debt.balanceDate || '0000-00-00';
    (state.transactions || []).forEach(function (t) {
      if (t.type !== 'debtpay' || t.debtId !== debt.id || t.date > today) return;
      /* A payment dated the same day as the balance counts only if it was entered after that balance
         was saved (the typed balance is assumed not to include it yet). */
      var after = t.date > since || (t.date === since && !!debt.setAt && !!t.createdAt && t.createdAt > debt.setAt);
      if (after) c -= cents(t.amount);
    });
    return Math.max(0, c);
  }
  function debtDueDates(debt, from, to) {
    if (!debt.dueDay) return [];
    var anchor = debt.balanceDate && isISODate(debt.balanceDate) ? debt.balanceDate : from;
    var a = addMonthsClamp(monthStart(anchor), 0, clampDay(debt.dueDay));
    return occurrences({ frequency: 'monthly', anchor: a }, from, to);
  }
  function debtPaidInMonth(state, debtId, monthISO) {
    var m = ym(monthISO), c = 0;
    (state.transactions || []).forEach(function (t) { if (t.type === 'debtpay' && t.debtId === debtId && ym(t.date) === m) c += cents(t.amount); });
    return c;
  }

  /* Debt payoff simulation (monthly steps).
     - Interest each month = balance × APR / 12 (rounded to the cent).
     - The monthly budget = sum of all minimum payments + extra. When a debt is paid off its minimum
       "rolls over" to the next debt in priority order (that is what snowball/avalanche mean).
     - avalanche: highest APR first; snowball: smallest balance first. */
  function simulateDebts(debts, strategy, extra, opts) {
    opts = opts || {};
    var maxMonths = opts.maxMonths || 600;
    var ds = debts.filter(function (d) { return d.cents > 0; }).map(function (d) {
      var apr = Number(d.apr); var warn = [];
      if (!isFinite(apr) || d.apr === '' || d.apr === null || d.apr === undefined) { apr = 0; warn.push('APR missing — calculated as 0% interest.'); }
      if (apr < 0) { apr = 0; warn.push('Negative APR treated as 0%.'); }
      var minC = cents(d.minPayment);
      if (minC <= 0) warn.push('No minimum payment entered.');
      var firstInt = Math.round(d.cents * apr / 1200);
      if (minC > 0 && minC <= firstInt) warn.push('The minimum payment does not cover the monthly interest.');
      return { id: d.id, name: d.name, bal: d.cents, apr: apr, min: minC, interest: 0, paid: 0, payoffMonth: null, warn: warn, start: d.cents };
    });
    var order = ds.slice().sort(function (a, b) {
      if (strategy === 'snowball') return a.bal - b.bal || b.apr - a.apr;
      return b.apr - a.apr || a.bal - b.bal;
    });
    var budget = ds.reduce(function (s, d) { return s + d.min; }, 0) + Math.max(0, cents(extra));
    var month = 0, totalInterest = 0, stalled = false, schedule = [];
    var remaining = function () { return ds.some(function (d) { return d.bal > 0; }); };
    if (budget <= 0 && remaining()) stalled = true;
    while (remaining() && !stalled && month < maxMonths) {
      month++;
      var startTotal = ds.reduce(function (s, d) { return s + d.bal; }, 0);
      ds.forEach(function (d) { if (d.bal > 0) { var i = Math.round(d.bal * d.apr / 1200); d.bal += i; d.interest += i; totalInterest += i; } });
      var pool = budget;
      ds.forEach(function (d) { if (d.bal > 0) { var p = Math.min(d.min, d.bal, pool); d.bal -= p; d.paid += p; pool -= p; } });
      for (var k = 0; k < order.length && pool > 0; k++) {
        var o = order[k]; if (o.bal > 0) { var q = Math.min(o.bal, pool); o.bal -= q; o.paid += q; pool -= q; }
      }
      ds.forEach(function (d) { if (d.bal <= 0 && d.payoffMonth === null) { d.bal = 0; d.payoffMonth = month; } });
      var endTotal = ds.reduce(function (s, d) { return s + d.bal; }, 0);
      if (opts.schedule) schedule.push({ month: month, total: endTotal });
      if (endTotal >= startTotal) stalled = true; /* balances not going down: payments too small */
    }
    var done = !remaining();
    return {
      strategy: strategy, months: done ? month : null, totalInterestCents: totalInterest, budgetCents: budget,
      stalled: stalled && !done, capped: !done && !stalled, schedule: schedule,
      order: order.map(function (d) { return { id: d.id, name: d.name, payoffMonth: d.payoffMonth, interestCents: d.interest, aprPct: d.apr, warnings: d.warn, startCents: d.start }; })
    };
  }

  /* ---------- savings funds ---------- */
  function fundSaved(state, fund, today) {
    var c = cents(fund.startSaved);
    (state.transactions || []).forEach(function (t) {
      if (t.fundId !== fund.id || (today && t.date > today)) return;
      if (t.type === 'transfer') c += cents(t.amount);
      else if (t.type === 'fund_withdraw' || t.type === 'expense') c -= cents(t.amount);
    });
    return c;
  }
  function fundStatus(state, fund, today) {
    var saved = fundSaved(state, fund, today), target = cents(fund.target);
    var remaining = Math.max(0, target - saved);
    var pct = target > 0 ? Math.min(100, Math.max(0, Math.round(saved / target * 1000) / 10)) : 0;
    var monthsLeft = null, suggested = null;
    if (isISODate(fund.targetDate) && remaining > 0) {
      monthsLeft = Math.max(1, monthsBetween(today, fund.targetDate) + (fund.targetDate.slice(8) >= today.slice(8) ? 1 : 0));
      if (fund.targetDate < today) monthsLeft = 1;
      suggested = Math.ceil(remaining / monthsLeft);
    }
    var thisMonth = 0;
    (state.transactions || []).forEach(function (t) { if (t.fundId === fund.id && t.type === 'transfer' && ym(t.date) === ym(today) && t.date <= today) thisMonth += cents(t.amount); });
    return { savedCents: saved, targetCents: target, remainingCents: remaining, pct: pct, monthsLeft: monthsLeft, suggestedCents: suggested, thisMonthCents: thisMonth, plannedCents: cents(fund.monthly), complete: target > 0 && saved >= target, overdue: isISODate(fund.targetDate) && fund.targetDate < today && remaining > 0 };
  }

  /* ---------- Safe to Spend ---------- */
  /* Safe-to-Spend = current account balance − money already promised before the period ends.
     Promised money = unpaid bills due (incl. overdue) + unpaid debt minimums due + this month's
     planned savings not yet moved + other set-asides + safety buffer.
     Income that has not arrived yet is NOT counted (conservative). It is an estimate only. */
  function safeToSpend(state, today, mode) {
    var s = state.settings || {};
    mode = mode || s.periodMode || 'payday';
    var warnings = [];
    var bal = currentBalance(state, today);
    if (!bal.known) warnings.push({ code: 'no-balance', text: 'Add your current account balance to get an estimate.' });
    else if (diffDays(bal.asOf, today) > 14) warnings.push({ code: 'stale-balance', text: 'Your balance was last updated ' + diffDays(bal.asOf, today) + ' days ago. Update it for a more accurate number.' });
    else if (bal.asOf > today) warnings.push({ code: 'future-balance', text: 'Your balance date is in the future. Check the "as of" date.' });

    var end, periodLabel, np = nextPayday(state, today);
    if (mode === 'payday') {
      if (np) { end = addDays(np, -1); periodLabel = 'until your next payday'; }
      else { end = monthEnd(today); periodLabel = 'until the end of the month'; warnings.push({ code: 'no-payday', text: 'No regular payday set, so this uses the end of the month.' }); mode = 'month'; }
    } else { end = monthEnd(today); periodLabel = 'until the end of the month'; }
    if (end < today) end = today;
    var daysLeft = diffDays(today, end) + 1;

    var ts = trackingStart(state) || today;
    var lookback = addDays(today, -45); if (lookback < ts) lookback = ts;
    var items = [];
    billOccurrences(state, lookback, end, today).forEach(function (o) {
      if (o.paid) return;
      items.push({ kind: 'bill', label: o.name, due: o.due, cents: o.cents, overdue: o.status === 'overdue' });
    });
    (state.debts || []).forEach(function (d) {
      var balC = debtBalance(state, d, today); if (balC <= 0) return;
      debtDueDates(d, lookback, end).forEach(function (due) {
        var owed = Math.min(cents(d.minPayment), balC) - debtPaidInMonth(state, d.id, due);
        if (owed > 0) items.push({ kind: 'debt', label: d.name, due: due, cents: owed, overdue: due < today });
      });
    });
    (state.funds || []).forEach(function (f) {
      var st = fundStatus(state, f, today);
      if (st.complete || st.plannedCents <= 0) return;
      var left = Math.min(st.plannedCents - st.thisMonthCents, st.remainingCents);
      if (left > 0) items.push({ kind: 'savings', label: f.name, due: null, cents: left, overdue: false });
    });
    (s.setAsides || []).forEach(function (a) { if (cents(a.amount) > 0) items.push({ kind: 'setaside', label: a.name || 'Set-aside', due: null, cents: cents(a.amount), overdue: false }); });
    var buffer = Math.max(0, cents(s.buffer));
    if (buffer > 0) items.push({ kind: 'buffer', label: 'Safety buffer', due: null, cents: buffer, overdue: false });

    var reserved = items.reduce(function (t, i) { return t + i.cents; }, 0);
    var safe = bal.cents - reserved;
    if (items.some(function (i) { return i.overdue; })) warnings.push({ code: 'overdue', text: 'Some bills or payments are overdue. They are kept aside in this estimate.' });
    return {
      known: bal.known, balanceCents: bal.cents, reservedCents: reserved, safeCents: safe,
      perDayCents: safe > 0 ? Math.floor(safe / daysLeft) : 0, daysLeft: daysLeft,
      periodStart: today, periodEnd: end, periodLabel: periodLabel, mode: mode,
      items: items, warnings: warnings, nextPayday: np, asOf: bal.asOf, appliedTransactions: bal.applied
    };
  }

  /* ---------- monthly budget & envelopes ---------- */
  function spentByCategory(state, month) { /* month: 'YYYY-MM' ; expenses minus refunds */
    var m = {};
    (state.transactions || []).forEach(function (t) {
      if (ym(t.date) !== month || !t.categoryId) return;
      if (t.type === 'expense') m[t.categoryId] = (m[t.categoryId] || 0) + cents(t.amount);
      else if (t.type === 'refund') m[t.categoryId] = (m[t.categoryId] || 0) - cents(t.amount);
    });
    return m;
  }
  function plannedFor(state, cat, month) {
    var o = state.budgets && state.budgets[month];
    if (o && o[cat.id] !== undefined && o[cat.id] !== null && o[cat.id] !== '') return cents(o[cat.id]);
    return cents(cat.budget);
  }
  function monthSummary(state, month) {
    var spent = spentByCategory(state, month);
    var inc = 0, savings = 0, debtpay = 0, refunds = 0, expenses = 0, withdrawn = 0;
    (state.transactions || []).forEach(function (t) {
      if (ym(t.date) !== month) return;
      var a = cents(t.amount);
      if (t.type === 'income') inc += a;
      else if (t.type === 'transfer') savings += a;
      else if (t.type === 'fund_withdraw') withdrawn += a;
      else if (t.type === 'debtpay') debtpay += a;
      else if (t.type === 'expense') expenses += a;
      else if (t.type === 'refund') refunds += a;
    });
    var first = month + '-01', last = monthEnd(first);
    var plannedIncome = paydays(state, first, last).reduce(function (s, p) { return s + p.cents; }, 0);
    var cats = (state.categories || []).filter(function (c) { return c.group !== 'income' && !c.archived; }).map(function (c) {
      var planned = plannedFor(state, c, month), actual = spent[c.id] || 0;
      return { id: c.id, name: c.name, group: c.group, plannedCents: planned, actualCents: actual, remainingCents: planned - actual, over: actual > planned && planned >= 0 && actual > 0 && actual - planned > 0, pct: planned > 0 ? Math.round(actual / planned * 100) : (actual > 0 ? 100 : 0) };
    });
    var plannedSpend = cats.reduce(function (s, c) { return s + c.plannedCents; }, 0);
    var plannedSavings = (state.funds || []).reduce(function (s, f) { return s + cents(f.monthly); }, 0);
    var plannedDebt = (state.debts || []).reduce(function (s, d) { return s + cents(d.minPayment); }, 0) + Math.max(0, cents(state.debtSettings && state.debtSettings.extra));
    var uncategorized = 0; (state.transactions || []).forEach(function (t) { if (ym(t.date) === month && t.type === 'expense' && !t.categoryId) uncategorized += cents(t.amount); });
    return {
      month: month, plannedIncomeCents: plannedIncome, actualIncomeCents: inc, spendingCents: expenses - refunds,
      savingsCents: savings - withdrawn, savingsInCents: savings, debtPaidCents: debtpay, plannedSpendCents: plannedSpend,
      plannedSavingsCents: plannedSavings, plannedDebtCents: plannedDebt, uncategorizedCents: uncategorized,
      leftToBudgetCents: plannedIncome - plannedSpend - plannedSavings - plannedDebt,
      netCents: inc - (expenses - refunds) - savings + withdrawn - debtpay, categories: cats
    };
  }
  /* Envelope = a category marked as envelope. Rollover (optional) carries last months' unspent
     (or overspent) amount forward, starting from the tracking start month. Envelopes read the same
     transactions as the budget, so nothing is counted twice. */
  function envelopeStatus(state, cat, month) {
    var spent = spentByCategory(state, month)[cat.id] || 0;
    var alloc = plannedFor(state, cat, month), roll = 0;
    if (cat.rollover) {
      var ts = trackingStart(state);
      if (ts) {
        var m = ym(ts);
        for (var guard = 0; m < month && guard < 240; guard++) {
          roll += plannedFor(state, cat, m) - (spentByCategory(state, m)[cat.id] || 0);
          m = ym(addMonthsClamp(m + '-01', 1, 1));
        }
      }
    }
    var avail = alloc + roll;
    return { id: cat.id, name: cat.name, allocCents: alloc, rolloverCents: roll, spentCents: spent, availableCents: avail, remainingCents: avail - spent, over: spent > avail, pct: avail > 0 ? Math.min(100, Math.round(spent / avail * 100)) : (spent > 0 ? 100 : 0) };
  }

  /* ---------- yearly ---------- */
  function yearSummary(state, year) {
    var months = [];
    for (var i = 1; i <= 12; i++) {
      var s = monthSummary(state, year + '-' + pad(i));
      months.push({ month: s.month, incomeCents: s.actualIncomeCents, spendingCents: s.spendingCents, savingsCents: s.savingsCents, debtCents: s.debtPaidCents, netCents: s.netCents, plannedSpendCents: s.plannedSpendCents, adherencePct: s.plannedSpendCents > 0 ? Math.round(s.spendingCents / s.plannedSpendCents * 100) : null });
    }
    var tot = months.reduce(function (t, m) { t.income += m.incomeCents; t.spending += m.spendingCents; t.savings += m.savingsCents; t.debt += m.debtCents; t.net += m.netCents; return t; }, { income: 0, spending: 0, savings: 0, debt: 0, net: 0 });
    var byCat = {};
    (state.transactions || []).forEach(function (t) {
      if (t.date.slice(0, 4) !== String(year) || !t.categoryId) return;
      if (t.type === 'expense') byCat[t.categoryId] = (byCat[t.categoryId] || 0) + cents(t.amount);
      if (t.type === 'refund') byCat[t.categoryId] = (byCat[t.categoryId] || 0) - cents(t.amount);
    });
    var cats = Object.keys(byCat).map(function (id) { var c = byId(state.categories, id); return { id: id, name: c ? c.name : 'Deleted category', cents: byCat[id] }; }).sort(function (a, b) { return b.cents - a.cents; });
    return { year: year, months: months, totals: tot, categories: cats };
  }

  /* ---------- transactions: CSV ---------- */
  function txHash(t) { return [t.date, t.type, cents(t.amount), String(t.payee || '').trim().toLowerCase(), String(t.categoryName || t.categoryId || '').trim().toLowerCase()].join('|'); }
  function csvEscape(v) { v = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function toCSV(state) {
    var head = ['date', 'type', 'amount', 'category', 'payee', 'method', 'notes', 'recurring', 'fund', 'debt'];
    var rows = [head.join(',')];
    (state.transactions || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (t) {
      var c = byId(state.categories, t.categoryId), f = byId(state.funds, t.fundId), d = byId(state.debts, t.debtId);
      rows.push([t.date, t.type, round2(t.amount).toFixed(2), c ? c.name : '', t.payee, t.method, t.notes, t.recurring ? 'yes' : '', f ? f.name : '', d ? d.name : ''].map(csvEscape).join(','));
    });
    return rows.join('\r\n') + '\r\n';
  }
  function parseCSV(text) {
    var rows = [], row = [], f = '', q = false, i = 0;
    text = String(text).replace(/^﻿/, '');
    for (; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += ch;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }
  var TYPES = ['expense', 'income', 'refund', 'transfer', 'fund_withdraw', 'debtpay'];
  /* Returns {transactions:[...new], skippedDuplicates, errors:[{line,msg}], newCategories:[names]} */
  function importCSV(state, text, makeId) {
    var rows = parseCSV(text), out = { transactions: [], skippedDuplicates: 0, errors: [], newCategories: [] };
    if (!rows.length) { out.errors.push({ line: 0, msg: 'The file is empty.' }); return out; }
    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var col = function (n) { return head.indexOf(n); };
    if (col('date') < 0 || col('amount') < 0) { out.errors.push({ line: 1, msg: 'The first row must contain at least "date" and "amount" columns.' }); return out; }
    var seen = {};
    (state.transactions || []).forEach(function (t) { var c = byId(state.categories, t.categoryId); seen[txHash({ date: t.date, type: t.type, amount: t.amount, payee: t.payee, categoryName: c ? c.name : '' })] = 1; });
    var catByName = {}; (state.categories || []).forEach(function (c) { catByName[c.name.trim().toLowerCase()] = c.id; });
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r], get = function (n) { var k = col(n); return k >= 0 && row[k] !== undefined ? String(row[k]).trim() : ''; };
      var date = normalizeDate(get('date'));
      if (!date) { out.errors.push({ line: r + 1, msg: 'Date not understood: "' + get('date') + '" (use YYYY-MM-DD).' }); continue; }
      var raw = get('amount').replace(/^'/, '').replace(/[^0-9.\-]/g, '');
      var amt = parseFloat(raw);
      if (!isFinite(amt) || raw === '') { out.errors.push({ line: r + 1, msg: 'Amount not understood: "' + get('amount') + '".' }); continue; }
      var type = get('type').toLowerCase();
      if (TYPES.indexOf(type) < 0) type = amt < 0 ? 'expense' : (type ? '' : 'expense');
      if (!type) { out.errors.push({ line: r + 1, msg: 'Unknown type "' + get('type') + '".' }); continue; }
      amt = Math.abs(amt);
      if (amt === 0) { out.errors.push({ line: r + 1, msg: 'Amount is zero — skipped.' }); continue; }
      var catName = get('category');
      var h = txHash({ date: date, type: type, amount: amt, payee: get('payee').replace(/^'/, ''), categoryName: catName });
      if (seen[h]) { out.skippedDuplicates++; continue; }
      seen[h] = 1;
      var catId = null;
      if (catName) {
        catId = catByName[catName.toLowerCase()];
        if (!catId) { catId = makeId(); catByName[catName.toLowerCase()] = catId; out.newCategories.push({ id: catId, name: catName }); }
      }
      out.transactions.push({ id: makeId(), date: date, type: type, amount: round2(amt), categoryId: catId, payee: get('payee').replace(/^'/, ''), method: get('method'), notes: get('notes').replace(/^'/, ''), recurring: /^(y|yes|true|1)$/i.test(get('recurring')) });
    }
    return out;
  }
  function normalizeDate(s) {
    s = String(s || '').trim();
    if (isISODate(s)) return s;
    var m = s.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
    if (m) { var d = m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]); return isISODate(d) ? d : null; }
    return null; /* ambiguous formats like 03/04/2026 are rejected on purpose */
  }

  /* ---------- backup validation & migration ---------- */
  function emptyState(today) {
    return {
      schemaVersion: SCHEMA_VERSION,
      settings: { currency: 'USD', locale: 'en-US', dateFormat: 'MDY', name: '', balance: null, periodMode: 'payday', buffer: 0, setAsides: [], theme: 'light', reduceMotion: false, largeText: false, simpleDash: false, pausePrompts: true, pauseThreshold: 50, trackingStart: today || null, onboarded: false, sampleLoaded: false, weekStartsMonday: false },
      categories: defaultCategories(), income: [], bills: [], billPayments: [], transactions: [], debts: [],
      debtSettings: { strategy: 'avalanche', extra: 0 }, funds: [], budgets: {}, monthNotes: {},
      routine: { checks: {}, tasks: [], brainDump: [] }
    };
  }
  function defaultCategories() {
    var c = [
      ['rent', 'Rent / Mortgage', 'fixed', 0], ['utilities', 'Utilities', 'fixed', 0], ['phone', 'Phone & Internet', 'fixed', 0],
      ['insurance', 'Insurance', 'fixed', 0], ['subscriptions', 'Subscriptions', 'fixed', 0], ['groceries', 'Groceries', 'variable', 0],
      ['transport', 'Transport & Fuel', 'variable', 0], ['eating', 'Eating Out & Coffee', 'variable', 0], ['household', 'Household', 'variable', 0],
      ['health', 'Health & Pharmacy', 'variable', 0], ['personal', 'Personal & Fun', 'variable', 0], ['gifts', 'Gifts', 'variable', 0], ['misc', 'Other', 'variable', 0]
    ];
    return c.map(function (x) { return { id: 'cat_' + x[0], name: x[1], group: x[2], budget: x[3], envelope: x[2] === 'variable', rollover: false }; });
  }
  /* Migrations: each function upgrades from version n to n+1. */
  var MIGRATIONS = {
    1: function (d) { /* v1 -> v2: added set-asides, simple dashboard, tracking start, routine */
      d.settings = d.settings || {};
      if (!Array.isArray(d.settings.setAsides)) d.settings.setAsides = [];
      if (d.settings.simpleDash === undefined) d.settings.simpleDash = false;
      if (!d.settings.trackingStart && d.settings.balance && d.settings.balance.asOf) d.settings.trackingStart = d.settings.balance.asOf;
      d.routine = d.routine || { checks: {}, tasks: [], brainDump: [] };
      d.schemaVersion = 2; return d;
    }
  };
  function migrate(d) {
    var v = Number(d.schemaVersion) || 1, steps = 0;
    while (v < SCHEMA_VERSION) { if (!MIGRATIONS[v]) throw new Error('No migration from version ' + v); d = MIGRATIONS[v](d); v = d.schemaVersion; steps++; }
    return { data: d, steps: steps };
  }
  /* Validate a parsed backup file. Returns {ok, data?, errors:[...]} */
  function validateBackup(obj) {
    var errs = [];
    if (!obj || typeof obj !== 'object') return { ok: false, errors: ['This file is not a Veleeza backup.'] };
    if (obj.app !== APP_ID) errs.push('This file was not made by the Veleeza ADHD Budget Planner.');
    var d = obj.data;
    if (!d || typeof d !== 'object') errs.push('The backup has no budget data inside.');
    if (errs.length) return { ok: false, errors: errs };
    var v = Number(d.schemaVersion);
    if (!isFinite(v) || v < 1) errs.push('Unknown backup version.');
    if (v > SCHEMA_VERSION) errs.push('This backup was made by a newer version of the app. Please update the app first.');
    ['categories', 'income', 'bills', 'transactions', 'debts', 'funds'].forEach(function (k) { if (d[k] !== undefined && !Array.isArray(d[k])) errs.push('Section "' + k + '" is damaged.'); });
    if (!d.settings || typeof d.settings !== 'object') errs.push('Settings are missing.');
    (d.transactions || []).forEach(function (t, i) {
      if (errs.length > 8) return;
      if (!t || !isISODate(t.date)) errs.push('Transaction ' + (i + 1) + ' has an invalid date.');
      else if (!isFinite(Number(t.amount))) errs.push('Transaction ' + (i + 1) + ' has an invalid amount.');
      else if (TYPES.indexOf(t.type) < 0) errs.push('Transaction ' + (i + 1) + ' has an unknown type.');
    });
    if (errs.length) return { ok: false, errors: errs };
    var copy = JSON.parse(JSON.stringify(d));
    var base = emptyState(null);
    Object.keys(base).forEach(function (k) { if (copy[k] === undefined) copy[k] = base[k]; });
    var m = migrate(copy);
    return { ok: true, data: m.data, migrated: m.steps, errors: [] };
  }
  function makeBackup(state, nowISO) { return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: nowISO, data: state }; }

  var api = {
    SCHEMA_VERSION: SCHEMA_VERSION, APP_ID: APP_ID,
    cents: cents, fromCents: fromCents, round2: round2,
    isISODate: isISODate, addDays: addDays, diffDays: diffDays, monthEnd: monthEnd, monthStart: monthStart, addMonthsClamp: addMonthsClamp, monthsBetween: monthsBetween, todayISO: todayISO, ym: ym, daysInMonth: daysInMonth,
    occurrences: occurrences, periodsPerYear: periodsPerYear, primaryIncome: primaryIncome, paydays: paydays, nextPayday: nextPayday, lastPayday: lastPayday, payPeriods: payPeriods, extraPaycheckMonths: extraPaycheckMonths,
    accountEffect: accountEffect, countsAfterBalance: countsAfterBalance, currentBalance: currentBalance, billOccurrences: billOccurrences, billPaidRecord: billPaidRecord, trackingStart: trackingStart,
    debtBalance: debtBalance, debtDueDates: debtDueDates, debtPaidInMonth: debtPaidInMonth, simulateDebts: simulateDebts,
    fundSaved: fundSaved, fundStatus: fundStatus, safeToSpend: safeToSpend,
    spentByCategory: spentByCategory, plannedFor: plannedFor, monthSummary: monthSummary, envelopeStatus: envelopeStatus, yearSummary: yearSummary,
    toCSV: toCSV, parseCSV: parseCSV, importCSV: importCSV, normalizeDate: normalizeDate, txHash: txHash,
    emptyState: emptyState, defaultCategories: defaultCategories, migrate: migrate, validateBackup: validateBackup, makeBackup: makeBackup, byId: byId, TYPES: TYPES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VEngine = api;
})(this);
