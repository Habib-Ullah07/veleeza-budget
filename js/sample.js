/* Veleeza — fictional sample data for learning. Every sample record has sample:true so it can be removed
   in one click without touching the buyer's own entries. No real person's financial information is used. */
(function (root) {
  'use strict';
  function build(E, today, makeId) {
    var s = E.emptyState(today);
    var mStart = E.monthStart(today);
    var start3 = E.addMonthsClamp(mStart, -2, 1); /* tracking starts two months ago */
    s.settings.trackingStart = start3;
    s.settings.name = 'Sam (sample)';
    s.settings.onboarded = true; s.settings.sampleLoaded = true;
    s.settings.buffer = 50;
    var budgets = { rent: 1150, utilities: 140, phone: 85, insurance: 95, subscriptions: 38, groceries: 420, transport: 160, eating: 120, household: 70, health: 45, personal: 110, gifts: 40, misc: 50 };
    s.categories.forEach(function (c) { var k = c.id.replace('cat_', ''); if (budgets[k] !== undefined) c.budget = budgets[k]; c.rollover = c.id === 'cat_groceries'; });

    /* paycheck: biweekly, anchored to a Friday 2 months back */
    var a = start3; while (new Date(a + 'T00:00:00Z').getUTCDay() !== 5) a = E.addDays(a, 1);
    s.income = [
      { id: 'inc_s1', name: 'Paycheck — Studio job', amount: 1620, frequency: 'biweekly', anchor: a, primary: true, sample: true },
      { id: 'inc_s2', name: 'Weekend tutoring', amount: 0, frequency: 'irregular', anchor: start3, primary: false, sample: true }
    ];
    var bill = function (id, name, amt, day, cat, freq, anchor) { return { id: id, name: name, amount: amt, frequency: freq || 'monthly', anchor: anchor || E.addMonthsClamp(start3, 0, day), categoryId: cat, autopay: false, sample: true }; };
    s.bills = [
      bill('bill_s1', 'Rent', 1150, 1, 'cat_rent'), bill('bill_s2', 'Electric', 72, 12, 'cat_utilities'), bill('bill_s3', 'Water', 34, 20, 'cat_utilities'),
      bill('bill_s4', 'Phone plan', 45, 8, 'cat_phone'), bill('bill_s5', 'Internet', 40, 16, 'cat_phone'), bill('bill_s6', 'Renter\'s insurance', 18, 24, 'cat_insurance'),
      bill('bill_s7', 'Car insurance', 77, 27, 'cat_insurance'), bill('bill_s8', 'Music streaming', 11, 5, 'cat_subscriptions'), bill('bill_s9', 'Cloud storage', 3, 14, 'cat_subscriptions'),
      bill('bill_s10', 'Gym', 24, 3, 'cat_subscriptions'), bill('bill_s11', 'Software (yearly)', 59, 0, 'cat_subscriptions', 'yearly', E.addMonthsClamp(mStart, 1, 18))
    ];
    s.debts = [
      { id: 'debt_s1', name: 'Credit card (sample)', balance: 2400, apr: 22.9, minPayment: 75, dueDay: 21, balanceDate: start3, sample: true },
      { id: 'debt_s2', name: 'Car loan (sample)', balance: 6200, apr: 6.4, minPayment: 210, dueDay: 9, balanceDate: start3, sample: true },
      { id: 'debt_s3', name: 'Store card (sample)', balance: 380, apr: 0, minPayment: 30, dueDay: 26, balanceDate: start3, sample: true }
    ];
    s.debtSettings = { strategy: 'avalanche', extra: 50 };
    var y = today.slice(0, 4);
    s.funds = [
      { id: 'fund_s1', name: 'Emergency fund', kind: 'goal', target: 3000, startSaved: 650, targetDate: (+y + 1) + '-06-30', monthly: 100, sample: true },
      { id: 'fund_s2', name: 'Holiday trip', kind: 'goal', target: 1200, startSaved: 180, targetDate: (+y + 1) + '-08-15', monthly: 60, sample: true },
      { id: 'fund_s3', name: 'Car repairs', kind: 'sinking', target: 600, startSaved: 120, targetDate: '', monthly: 40, sample: true },
      { id: 'fund_s4', name: 'Gifts', kind: 'sinking', target: 400, startSaved: 90, targetDate: y + '-12-15', monthly: 30, sample: true },
      { id: 'fund_s5', name: 'Annual subscriptions', kind: 'sinking', target: 120, startSaved: 40, targetDate: '', monthly: 10, sample: true }
    ];
    var tx = [];
    var add = function (date, type, amount, cat, payee, extra) {
      if (date > today) return null;
      var t = { id: makeId(), date: date, type: type, amount: amount, categoryId: cat || null, payee: payee || '', method: type === 'income' ? 'Direct deposit' : 'Debit card', notes: '', recurring: false, sample: true };
      if (extra) for (var k in extra) t[k] = extra[k];
      tx.push(t); return t;
    };
    E.occurrences(s.income[0], start3, today).forEach(function (d) { add(d, 'income', 1620, null, 'Studio job', { recurring: true }); });
    add(E.addDays(start3, 9), 'income', 120, null, 'Tutoring', { method: 'Cash' });
    add(E.addDays(start3, 40), 'income', 90, null, 'Tutoring', { method: 'Cash' });
    /* bills paid up to yesterday (leave this month's later ones unpaid) */
    E.billOccurrences(s, start3, today, today).forEach(function (o, i) {
      if (o.due >= E.addDays(today, -2) && o.due <= today) return; /* one or two left for the user to mark */
      var b = E.byId(s.bills, o.billId);
      var t = add(o.due, 'expense', b.amount, b.categoryId, b.name, { billId: b.id, recurring: true, method: 'Autopay' });
      if (t) s.billPayments.push({ billId: b.id, due: o.due, paidOn: o.due, amount: b.amount, txId: t.id });
    });
    /* everyday spending pattern */
    var pattern = [[2, 'cat_groceries', 64.2, 'Green Market'], [4, 'cat_eating', 6.8, 'Corner Coffee'], [5, 'cat_transport', 42, 'Fuel stop'],
      [7, 'cat_household', 18.4, 'Home store'], [9, 'cat_groceries', 51.75, 'Green Market'], [11, 'cat_eating', 24.5, 'Noodle bar'],
      [13, 'cat_personal', 32, 'Bookshop'], [15, 'cat_groceries', 72.3, 'Big Grocer'], [17, 'cat_health', 14.99, 'Pharmacy'],
      [19, 'cat_transport', 38.6, 'Fuel stop'], [21, 'cat_eating', 9.4, 'Corner Coffee'], [22, 'cat_groceries', 58.1, 'Green Market'],
      [25, 'cat_personal', 21, 'Cinema'], [27, 'cat_gifts', 26, 'Gift shop'], [28, 'cat_groceries', 47.9, 'Big Grocer']];
    for (var m = 0; m < 3; m++) {
      var ms = E.addMonthsClamp(start3, m, 1);
      pattern.forEach(function (p, i) { var amt = Math.round(p[2] * (1 + ((m * 7 + i) % 5 - 2) * 0.06) * 100) / 100; add(E.addMonthsClamp(ms, 0, p[0]), 'expense', amt, p[1], p[3]); });
      add(E.addMonthsClamp(ms, 0, 3), 'transfer', 100, null, 'To Emergency fund', { fundId: 'fund_s1', method: 'Transfer' });
      add(E.addMonthsClamp(ms, 0, 3), 'transfer', 60, null, 'To Holiday trip', { fundId: 'fund_s2', method: 'Transfer' });
      add(E.addMonthsClamp(ms, 0, 17), 'transfer', 40, null, 'To Car repairs', { fundId: 'fund_s3', method: 'Transfer' });
      add(E.addMonthsClamp(ms, 0, 17), 'transfer', 30, null, 'To Gifts', { fundId: 'fund_s4', method: 'Transfer' });
      add(E.addMonthsClamp(ms, 0, 17), 'transfer', 10, null, 'To Annual subscriptions', { fundId: 'fund_s5', method: 'Transfer' });
      s.debts.forEach(function (d) { add(E.addMonthsClamp(ms, 0, d.dueDay), 'debtpay', d.id === 'debt_s1' ? d.minPayment + 50 : d.minPayment, null, d.name, { debtId: d.id, method: 'Bank transfer' }); });
    }
    add(E.addMonthsClamp(start3, 1, 14), 'refund', 12, 'cat_household', 'Home store', { notes: 'Returned lamp' });
    add(E.addMonthsClamp(start3, 1, 23), 'expense', 85, 'cat_transport', 'Garage', { fundId: 'fund_s3', notes: 'Paid from Car repairs fund' });
    s.transactions = tx;
    /* bank balance: as of two days ago, so the newest entries show how "after as-of" spending works */
    s.settings.balance = { amount: 2486.35, asOf: E.addDays(today, -2), sample: true };
    s.settings.sampleBudgets = true;
    s.routine.tasks = [
      { id: makeId(), text: 'Check the electric bill amount', done: false, top: true, sample: true },
      { id: makeId(), text: 'Move $20 to Holiday trip', done: false, top: true, sample: true },
      { id: makeId(), text: 'Cancel the unused streaming trial', done: false, top: true, sample: true },
      { id: makeId(), text: 'Find last month\'s pharmacy receipt', done: true, top: false, sample: true }
    ];
    s.routine.brainDump = [{ id: makeId(), text: 'Ask about switching phone plan', date: today, sample: true }];
    s.monthNotes[E.ym(today)] = 'Sample note: birthday dinner this month — keep Eating Out a little higher.';
    return s;
  }
  /* Remove only sample records; keep the buyer's own data and settings. */
  function strip(state) {
    var keep = function (x) { return !x.sample; };
    var ids = {};
    ['income', 'bills', 'debts', 'funds', 'transactions'].forEach(function (k) { (state[k] || []).forEach(function (x) { if (x.sample) ids[x.id] = 1; }); state[k] = (state[k] || []).filter(keep); });
    state.billPayments = (state.billPayments || []).filter(function (p) { return !ids[p.billId] && !ids[p.txId]; });
    state.routine.tasks = state.routine.tasks.filter(keep); state.routine.brainDump = state.routine.brainDump.filter(keep);
    Object.keys(state.monthNotes || {}).forEach(function (k) { if (/^Sample note/.test(state.monthNotes[k])) delete state.monthNotes[k]; });
    if (state.settings.name === 'Sam (sample)') state.settings.name = '';
    if (state.settings.balance && state.settings.balance.sample) state.settings.balance = null;
    if (state.settings.sampleBudgets) { state.categories.forEach(function (c) { c.budget = 0; c.rollover = false; }); state.settings.buffer = 0; state.debtSettings.extra = 0; state.budgets = {}; state.settings.sampleBudgets = false; }
    state.settings.sampleLoaded = false;
    return state;
  }
  root.VSample = { build: build, strip: strip };
})(this);
