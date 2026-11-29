const byId = id => document.getElementById(id);
const categories = ['餐飲', '交通', '機票', '住宿', '購物', '門票與活動', '通訊', '保險', '生活', '其他'];
const currencies = ['TWD', 'JPY', 'USD', 'EUR', 'KRW', 'CNY', 'HKD', 'SGD', 'THB', 'GBP', 'AUD', 'CAD', 'VND', 'MYR', 'CHF', 'PHP'];
const payments = new Map([['', '未分類'], ['cash', '現金'], ['credit', '信用卡'], ['wallet', '交通卡'], ['other', '其他']]);
const isTopup = row => row.kind === 'topup';
const itemLabel = row => row.title?.trim() || (isTopup(row) ? '交通卡儲值' : row.category);
const commonItems = new Map([
  ['餐飲', ['早餐', '午餐', '晚餐', '咖啡']],
  ['交通', ['捷運／地鐵', '火車', '公車', '計程車']],
  ['機票', ['機票', '托運行李']], ['住宿', ['飯店', '民宿']],
  ['購物', ['日用品', '伴手禮', '超商']], ['門票與活動', ['門票', '導覽']],
  ['通訊', ['SIM 卡', 'eSIM']], ['保險', ['旅遊保險']], ['生活', ['水電費', '房租']]
]);
const tripRegion = trip => trip.region ?? (trip.currency === 'TWD' ? 'domestic' : 'international');
const storageKey = 'travel-ledger:v1:' + location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('sv-SE');
const twd = new Intl.NumberFormat('zh-TW', {minimumFractionDigits: 0, maximumFractionDigits: 2});
const money = cents => 'NT$' + twd.format(cents / 100);
const cents = expense => Math.round(expense.amount * expense.rate * 100);
const advanceCents = (expense, amount) => cents({amount, rate: expense.rate});
function personalCents(expense) {
  if (isTopup(expense)) return 0;
  if (!expense.advance) return cents(expense);
  const advances = expense.advance.people.reduce((total, person) => total + advanceCents(expense, person.amount), 0);
  return expense.advance.mode === 'payable' ? advances : cents(expense) - advances;
}
const sum = rows => rows.reduce((total, row) => total + personalCents(row), 0);
function settlement(rows) {
  const people = new Map();
  for (const expense of rows) {
    if (!expense.advance) continue;
    for (const person of expense.advance.people) {
      const balance = people.get(person.name) ?? {receivable: 0, payable: 0};
      balance[expense.advance.mode] += advanceCents(expense, person.amount);
      people.set(person.name, balance);
    }
  }
  return [...people].sort(([a], [b]) => a.localeCompare(b, 'zh-Hant'));
}
const blank = () => ({version: 1, trips: [], expenses: []});
let data = blank();
let storageError = false;
try {
  const raw = localStorage.getItem(storageKey);
  if (raw) data = validate(JSON.parse(raw));
} catch {
  storageError = true;
}
let mode = 'daily';
let calendarMonth = today().slice(0, 7);
let tripId = data.trips[0]?.id ?? '';
let editingExpense;
let editingTrip;
const expenseForm = byId('expense-form');
const tripForm = byId('trip-form');
const field = (form, name) => form.elements.namedItem(name);
const note = message => { byId('status').textContent = message; };
const el = (tag, value, className) => {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
};
function options(select, values, selected) {
  select.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
  select.value = selected ?? values[0]?.[0] ?? '';
}
function validate(input) {
  const string = (value, max) => typeof value === 'string' && value.length <= max;
  const required = (value, max) => string(value, max) && value.trim().length > 0;
  const date = value => typeof value === 'string' && datePattern.test(value);
  const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  if (input?.version !== 1 || !Array.isArray(input.trips) || !Array.isArray(input.expenses)) throw Error();
  if (input.walletOpenings !== undefined) {
    if (!Array.isArray(input.walletOpenings)) throw Error();
    const keys = new Set();
    for (const opening of input.walletOpenings) {
      if (!required(opening?.wallet, 40) || opening.wallet !== opening.wallet.trim() ||
          !currencies.includes(opening.currency) || !date(opening.date) ||
          !number(opening.amount, 0, 999999999)) throw Error();
      const key = walletKey(opening);
      if (keys.has(key)) throw Error();
      keys.add(key);
    }
  }
  const trips = new Set();
  for (const t of input.trips) {
    if (!required(t?.id, 80) || trips.has(t.id) || !required(t.title, 60) || !currencies.includes(t.currency) ||
        (t.start !== '' && !date(t.start)) || (t.end !== '' && !date(t.end)) || (t.start && t.end && t.start > t.end)) throw Error();
    if (t.companions !== undefined && (!Array.isArray(t.companions) ||
        t.companions.some(name => !required(name, 40) || name !== name.trim()) ||
        new Set(t.companions).size !== t.companions.length)) throw Error();
    if (t.region !== undefined && !['domestic', 'international'].includes(t.region)) throw Error();
    if (t.budgets !== undefined && (!t.budgets || typeof t.budgets !== 'object' || Array.isArray(t.budgets) ||
        Object.entries(t.budgets).some(([key, value]) => !categories.includes(key) || !Number.isSafeInteger(value) || value < 0 || value > 99999999900))) throw Error();
    trips.add(t.id);
  }
  const ids = new Set();
  for (const e of input.expenses) {
    if (!required(e?.id, 80) || ids.has(e.id) || (e.title !== undefined && !string(e.title, 80)) || !date(e.date) ||
        (e.tripId !== '' && !trips.has(e.tripId)) || !categories.includes(e.category) || !currencies.includes(e.currency) ||
        !string(e.note, 200) || !number(e.amount, .01, 999999999) || !number(e.rate, .000001, 100000) ||
        (e.currency === 'TWD' && e.rate !== 1) || cents(e) < 1 || !Number.isSafeInteger(cents(e))) throw Error();
    if (e.kind !== undefined && !['expense', 'topup'].includes(e.kind)) throw Error();
    if (e.payment !== undefined && !payments.has(e.payment)) throw Error();
    if ((isTopup(e) || e.payment === 'wallet') && (!required(e.wallet, 40) || e.wallet !== e.wallet.trim())) throw Error();
    if (isTopup(e) && (!['cash', 'credit', 'other'].includes(e.payment) || e.advance)) throw Error();
    if (e.advance !== undefined && !validAdvance(e)) throw Error();
    ids.add(e.id);
  }
  if (!Number.isSafeInteger(input.expenses.reduce((total, expense) => total + cents(expense), 0))) throw Error();
  return input;
}
function validAdvance(expense) {
  const advance = expense.advance;
  if (!expense.tripId || !advance || !['receivable', 'payable'].includes(advance.mode) ||
      !Array.isArray(advance.people) || !advance.people.length || advance.people.length > 30 ||
      (advance.mode === 'payable' && advance.people.length !== 1)) return false;
  const names = new Set();
  let original = 0;
  let converted = 0;
  for (const person of advance.people) {
    if (!person || typeof person.name !== 'string' || !person.name || person.name.length > 40 ||
        person.name !== person.name.trim() || names.has(person.name) ||
        !Number.isFinite(person.amount) || person.amount < .01 || person.amount > expense.amount) return false;
    names.add(person.name);
    original += Math.round(person.amount * 100);
    const value = advanceCents(expense, person.amount);
    if (value < 1) return false;
    converted += value;
  }
  return original <= Math.round(expense.amount * 100) && converted <= cents(expense);
}
function commit(change, message, restore = false) {
  if (storageError && !restore) {
    alert('目前無法讀取帳本。若有備份，可從「備份與安裝」還原。');
    return false;
  }
  try {
    const next = validate(change);
    localStorage.setItem(storageKey, JSON.stringify(next));
    data = next;
    storageError = false;
    note(message);
    return true;
  } catch {
    alert('儲存失敗。請確認金額與匯率合理，並檢查瀏覽器儲存空間。');
    return false;
  }
}
const activeTrip = () => data.trips.find(trip => trip.id === tripId);
function render() {
  const daily = mode === 'daily';
  const trip = activeTrip();
  byId('daily').setAttribute('aria-pressed', daily);
  byId('travel').setAttribute('aria-pressed', !daily);
  renderCalendar();
  byId('trip-label').hidden = daily || !trip;
  byId('edit-trip').hidden = daily || !trip;
  byId('new-trip').hidden = daily;
  byId('new-expense').disabled = !daily && !trip;
  byId('eyebrow').textContent = daily ? '日常支出' : trip && (trip.start || trip.end) ? [trip.start, trip.end].filter(Boolean).join(' ～ ') : '旅行支出';
  if (!daily && trip) byId('eyebrow').textContent = (tripRegion(trip) === 'domestic' ? '國內旅遊' : '國外旅遊') + ((trip.start || trip.end) ? ' · ' + [trip.start, trip.end].filter(Boolean).join(' ～ ') : '');
  byId('heading').textContent = daily ? '日常帳本' : trip?.title ?? '旅行帳本';
  byId('total-label').textContent = daily ? '所選月份總支出' : '我的旅程總支出';
  options(byId('trips'), data.trips.map(t => [t.id, t.title]), tripId);
  const rows = ledgerRows();
  renderPaymentSummary(rows);
  const spending = rows.filter(row => !isTopup(row));
  renderBudget(daily ? null : trip, spending);
  renderWallets();
  const topups = rows.length - spending.length;
  byId('export-csv').disabled = !rows.length;
  const total = sum(rows);
  renderSettlement(daily || !trip ? null : rows);
  byId('total').textContent = money(total);
  byId('count').textContent = spending.length + ' 筆支出' + (topups ? ' · ' + topups + ' 筆儲值' : '');
  const groups = categories.map(category => [category, sum(spending.filter(e => e.category === category))])
    .filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  byId('categories').replaceChildren(...groups.map(([category, value]) => {
    const group = el('div', undefined, 'category');
    const line = el('div', undefined, 'top');
    line.append(el('span', category), el('strong', money(value) + ' · ' + (value / total * 100).toFixed(1) + '%'));
    const bar = el('div', undefined, 'bar');
    const fill = el('span');
    fill.style.width = (value / total * 100) + '%';
    bar.setAttribute('aria-hidden', 'true');
    bar.append(fill);
    group.append(line, bar);
    return group;
  }));
  if (!groups.length) byId('categories').append(el('p', '有支出後會顯示分類小計。', 'empty'));
  const methodFilter = byId('payment-filter').value;
  const dateDirection = byId('entry-sort').value === 'oldest' ? 1 : -1;
  const listed = rows
    .filter(e => methodFilter === 'all' || (e.payment ?? '') === methodFilter)
    .sort((a, b) => dateDirection * a.date.localeCompare(b.date));
  byId('entries').replaceChildren(...listed.map(expense => {
    const button = el('button', undefined, 'entry');
    const details = el('span');
    const cost = el('span');
    const method = payments.get(expense.payment ?? '');
    const wallet = expense.wallet;
    const descriptor = isTopup(expense) ? method + ' → ' + wallet : method + (wallet ? ' · ' + wallet : '');
    details.append(el('strong', itemLabel(expense)), el('small', expense.date + ' · ' + (isTopup(expense) ? '儲值' : expense.category)),
      el('small', descriptor));
    if (isTopup(expense)) {
      cost.append(el('strong', '+' + expense.currency + ' ' + twd.format(expense.amount)), el('small', '交通卡轉入'));
      button.append(details, cost);
      button.onclick = () => openExpense(expense);
      return button;
    }
    if (expense.note) details.append(el('small', expense.note));
    cost.append(el('strong', money(personalCents(expense))));
    if (expense.advance) {
      const label = expense.advance.mode === 'receivable' ? '我先付' : '同行者先付';
      details.append(el('small', label + ' · ' + expense.advance.people.map(person => person.name).join('、')));
      cost.append(el('small', '原單 ' + expense.currency + ' ' + twd.format(expense.amount)));
    }
    if (!expense.advance && expense.currency !== 'TWD') cost.append(el('small', expense.currency + ' ' + twd.format(expense.amount)));
    button.append(details, cost);
    button.onclick = () => openExpense(expense);
    return button;
  }));
  if (!listed.length) {
    const message = !daily && !trip ? '先新增一趟旅程，就可以開始記帳。' : methodFilter !== 'all' ? '目前沒有符合篩選條件的交易。' : '目前沒有支出。按「記一筆」開始。';
    byId('entries').append(el('p', message, 'empty'));
  }
}
function paymentTotals(rows) {
  const totals = new Map([...payments.keys()].map(key => [key, {spending: 0, topups: 0}]));
  for (const row of rows) {
    const total = totals.get(row.payment ?? '');
    if (isTopup(row)) total.topups += cents(row);
    else total.spending += personalCents(row);
  }
  return totals;
}
function renderPaymentSummary(rows) {
  const totals = paymentTotals(rows);
  byId('payment-summary').replaceChildren(...[...totals].map(([key, {spending, topups}]) => {
    const row = el('tr');
    const label = el('th', key ? payments.get(key) : '未登記');
    label.scope = 'row';
    row.append(label, el('td', money(spending)), el('td', money(topups)));
    return row;
  }));
}
function budgetRows(trip, spending) {
  return categories.map(category => {
    const budget = trip.budgets?.[category];
    const used = sum(spending.filter(row => row.category === category));
    return {category, budget, used, remaining: budget === undefined ? undefined : budget - used};
  });
}
function renderBudget(trip, spending) {
  byId('budget-card').hidden = !trip;
  if (!trip) return;
  byId('budget-summary').replaceChildren(...budgetRows(trip, spending).map(({category, budget, used, remaining}) => {
    const row = el('tr');
    const label = el('th', category);
    label.scope = 'row';
    const balance = el('td', remaining === undefined ? '—' : money(remaining));
    if (remaining < 0) {
      balance.classList.add('budget-deficit');
      balance.append(el('small', '赤字'));
    }
    row.append(label, el('td', budget === undefined ? '未設定' : money(budget)), el('td', money(used)), balance);
    return row;
  }));
}
const budgetForm = byId('budget-form');
let budgetTripId;
byId('edit-budget').onclick = () => {
  const trip = activeTrip();
  if (!trip) return;
  budgetTripId = trip.id;
  byId('budget-trip').textContent = trip.title;
  byId('budget-fields').replaceChildren(...categories.map(category => {
    const label = el('label', category);
    const input = el('input');
    Object.assign(input, {name: category, type: 'number', min: '0', max: '999999999', step: '0.01', inputMode: 'decimal'});
    const value = trip.budgets?.[category];
    input.value = value === undefined ? '' : String(value / 100);
    label.append(input);
    return label;
  }));
  byId('budget-dialog').showModal();
};
budgetForm.onsubmit = event => {
  event.preventDefault();
  const trip = data.trips.find(value => value.id === budgetTripId);
  if (!trip) return alert('找不到此旅程。');
  const budgets = Object.fromEntries([...new FormData(budgetForm)]
    .filter(([, value]) => value !== '')
    .map(([category, value]) => [category, Math.round(Number(value) * 100)]));
  if (saveForm(budgetForm, 'trips', {...trip, budgets}, trip, '旅遊預算已更新。')) render();
};
function renderSettlement(rows) {
  byId('settlement-card').hidden = rows === null;
  if (rows === null) return;
  const list = byId('settlement');
  list.replaceChildren();
  for (const [name, {receivable, payable}] of settlement(rows)) {
    const net = receivable - payable;
    const row = el('div', undefined, 'settlement-row');
    const person = el('div');
    person.append(el('strong', name), el('small', '應收 ' + money(receivable) + ' · 應付 ' + money(payable)));
    row.append(person, el('strong', net === 0 ? '互抵為 0' : (net > 0 ? '對方還我 ' : '我要付對方 ') + money(Math.abs(net))));
    list.append(row);
  }
  if (!list.children.length) list.append(el('p', '這趟旅程尚無代墊紀錄。', 'empty'));
}
const advanceMode = field(expenseForm, 'advanceMode');
const advanceRows = byId('advance-rows');
let advanceNames = [];
function tripCompanions(trip) {
  if (!trip) return [];
  return trip.companions ?? settlement(data.expenses.filter(expense => expense.tripId === trip.id)).map(([name]) => name);
}
function addPerson(person = {}) {
  const row = el('div', undefined, 'advance-row');
  const name = el('select');
  name.required = true;
  options(name, [['', '請選擇'], ...advanceNames.map(value => [value, value])], person.name ?? '');
  const amount = el('input');
  Object.assign(amount, {type:'number', inputMode:'decimal', min:'.01', max:'999999999', step:'.01', required:true});
  amount.value = person.amount ?? '';
  const nameLabel = el('label', '同行者姓名');
  nameLabel.append(name);
  const amountLabel = el('label', '代墊金額');
  amountLabel.append(amount);
  const remove = el('button', '移除', 'quiet');
  remove.type = 'button';
  remove.onclick = () => {
    row.remove();
    updateAdvance();
  };
  row.append(nameLabel, amountLabel, remove);
  advanceRows.append(row);
}
function updateAdvance(reset = false) {
  const selected = advanceMode.value;
  const travelExpense = mode === 'travel' && !isTopup({kind: kindField.value});
  const enabled = travelExpense && !!selected;
  if (reset) advanceRows.replaceChildren();
  byId('advance-fields').hidden = !travelExpense;
  byId('advance-details').hidden = !enabled;
  if (!enabled) advanceRows.replaceChildren();
  if (enabled && !advanceRows.children.length) addPerson();
  const multiple = selected === 'receivable';
  for (const row of advanceRows.children) row.lastElementChild.hidden = !multiple || advanceRows.children.length === 1;
  byId('no-companions').hidden = !enabled || advanceNames.length > 0;
  byId('add-person').hidden = !multiple || advanceRows.children.length >= Math.min(30, advanceNames.length);
  byId('advance-hint').textContent = multiple
    ? '上方金額填整筆付款。下方填各人應還你的金額，幣別與原單相同。'
    : '上方金額填同行者付的整筆款項。下方填你應還對方的金額，幣別與原單相同。';
  estimate();
}
function readAdvance() {
  if (mode !== 'travel' || kindField.value === 'topup' || !advanceMode.value) return undefined;
  const people = Array.from(advanceRows.children, row => {
    const name = row.querySelector('select');
    const amount = row.querySelector('input');
    return {name: name.value.trim(), amount: Number(amount.value)};
  });
  return {mode: advanceMode.value, people};
}
function estimate() {
  const foreign = field(expenseForm, 'currency').value !== 'TWD';
  const rate = field(expenseForm, 'rate');
  byId('rate-label').hidden = !foreign;
  rate.required = foreign;
  rate.disabled = !foreign;
  const value = cents({amount: Number(field(expenseForm, 'amount').value), rate: foreign ? Number(rate.value) : 1});
  byId('estimate').textContent = foreign && value > 0 ? '整筆約 ' + money(value) : '';
  const draft = {tripId, amount: Number(field(expenseForm, 'amount').value), rate: foreign ? Number(rate.value) : 1, advance: readAdvance()};
  byId('personal-estimate').textContent = draft.advance && validAdvance(draft) ? '計入我的旅費 ' + money(personalCents(draft)) : '';
}
const kindField = field(expenseForm, 'kind');
const paymentField = field(expenseForm, 'payment');
const walletField = field(expenseForm, 'wallet');
function updateTransaction(payment = paymentField.value) {
  const topup = kindField.value === 'topup';
  const methods = [['', '請選擇付款方式'], ...[...payments].filter(([key]) => key && (!topup || key !== 'wallet'))];
  options(paymentField, methods, methods.some(([key]) => key === payment) ? payment : '');
  walletField.required = topup || paymentField.value === 'wallet';
  walletField.disabled = !walletField.required;
  byId('wallet-label').hidden = !walletField.required;
  updateWalletChoice();
  renderItemShortcuts();
  byId('payment-label').textContent = topup ? '儲值付款方式' : '付款方式';
  byId('topup-hint').hidden = !topup;
  byId('expense-category-label').hidden = topup;
  if (topup) advanceMode.value = '';
  updateAdvance();
}
kindField.onchange = () => updateTransaction();
paymentField.onchange = () => updateTransaction();
const walletChoice = byId('wallet-choice');
const itemField = field(expenseForm, 'title');
const categoryField = field(expenseForm, 'category');
let savedWallets = [];
function updateWalletChoice() {
  const useWallet = !walletField.disabled;
  const useCustom = walletChoice.value === 'new';
  byId('wallet-custom').hidden = !useCustom;
  walletField.required = useWallet && useCustom;
  walletChoice.disabled = !useWallet;
}
walletChoice.onchange = () => {
  walletField.value = walletChoice.value === 'new' ? '' : savedWallets[Number(walletChoice.value)];
  updateWalletChoice();
  if (walletChoice.value === 'new') walletField.focus();
};
function renderItemShortcuts() {
  const topup = kindField.value === 'topup';
  const category = categoryField.value;
  const recent = ledgerRows().filter(row => isTopup(row) === topup && (topup || row.category === category))
    .map(row => row.title).filter(title => typeof title === 'string' && title.trim());
  const choices = [...new Set([...recent.slice(0, 3), ...(topup ? ['交通卡儲值'] : commonItems.get(category) ?? [])])].slice(0, 6);
  const container = byId('item-shortcuts');
  container.replaceChildren(...choices.map(title => {
    const button = el('button', title);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(itemField.value === title));
    button.onclick = () => {
      itemField.value = itemField.value === title ? '' : title;
      for (const choice of container.children) choice.setAttribute('aria-pressed', String(choice.textContent === itemField.value));
    };
    return button;
  }));
  container.hidden = !choices.length;
}
categoryField.onchange = renderItemShortcuts;
itemField.oninput = () => {
  for (const choice of byId('item-shortcuts').children) choice.setAttribute('aria-pressed', String(choice.textContent === itemField.value));
};
function openExpense(expense, date = today()) {
  editingExpense = expense;
  expenseForm.reset();
  kindField.value = expense?.kind ?? 'expense';
  savedWallets = [...new Set([...data.expenses, ...(data.walletOpenings ?? [])].map(row => row.wallet).filter(Boolean))];
  const selectedWallet = expense?.wallet ?? savedWallets[0] ?? '';
  const walletIndex = savedWallets.indexOf(selectedWallet);
  options(walletChoice, [...savedWallets.map((name, index) => [String(index), name]), ['new', '＋ 新增交通卡']], walletIndex < 0 ? 'new' : String(walletIndex));
  walletField.value = selectedWallet;
  const currency = expense?.currency ?? (mode === 'travel' ? activeTrip()?.currency : 'TWD') ?? 'TWD';
  field(expenseForm, 'title').value = expense?.title ?? '';
  field(expenseForm, 'amount').value = expense?.amount ?? '';
  field(expenseForm, 'date').value = expense?.date ?? date;
  field(expenseForm, 'category').value = expense?.category ?? categories[0];
  field(expenseForm, 'currency').value = currency;
  const last = lastRate(currency);
  field(expenseForm, 'rate').value = expense ? (currency === 'TWD' ? '' : expense.rate) : last;
  field(expenseForm, 'note').value = expense?.note ?? '';
  byId('expense-title').textContent = expense ? '編輯支出' : '新增支出';
  byId('delete-expense').hidden = !expense;
  advanceMode.value = expense?.advance?.mode ?? '';
  advanceRows.replaceChildren();
  const recorded = expense?.advance?.people ?? [];
  advanceNames = [...new Set([...tripCompanions(activeTrip()), ...recorded.map(person => person.name)])];
  for (const person of recorded) addPerson(person);
  updateTransaction(expense?.payment ?? '');
  byId('expense-dialog').showModal();
}
function lastRate(currency) {
  const account = mode === 'travel' ? tripId : '';
  return currency === 'TWD' ? '' : data.expenses.find(e => e.currency === currency && e.tripId === account)?.rate ?? '';
}
function saveForm(form, key, row, editing, message) {
  const rows = editing ? data[key].map(item => item.id === row.id ? row : item) : [row, ...data[key]];
  if (!commit({...data, [key]: rows}, message)) return false;
  form.closest('dialog').close();
  return true;
}
expenseForm.oninput = estimate;
advanceMode.onchange = () => updateAdvance(true);
byId('add-person').onclick = () => {
  addPerson();
  updateAdvance();
  advanceRows.lastElementChild.querySelector('select').focus();
};
field(expenseForm, 'currency').onchange = () => {
  const currency = field(expenseForm, 'currency').value;
  field(expenseForm, 'rate').value = currency === editingExpense?.currency ? editingExpense.rate : lastRate(currency);
  estimate();
};
expenseForm.onsubmit = event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(expenseForm));
  if (!form.payment || !payments.has(form.payment)) return alert('請選擇付款方式。');
  const title = form.title.trim();
  if (form.wallet !== undefined) {
    form.wallet = form.wallet.trim();
    if (!form.wallet) return alert('請輸入交通卡名稱。');
  }
  if (form.kind === 'topup') form.category = '其他';
  delete form.advanceMode;
  const row = {...form, title, id: editingExpense?.id ?? crypto.randomUUID(),
    tripId: editingExpense?.tripId ?? (mode === 'travel' ? tripId : ''),
    amount: Number(form.amount), rate: form.currency === 'TWD' ? 1 : Number(form.rate)};
  const advance = readAdvance();
  if (advance) {
    row.advance = advance;
    if (!validAdvance(row)) return alert('請確認姓名沒有重複，代墊金額大於零，且加總不超過原單金額。');
  }
  if (cents(row) < 1) return alert('換算金額須至少為 NT$0.01。');
  if (saveForm(expenseForm, 'expenses', row, editingExpense, '支出已儲存。')) {
    calendarMonth = row.date.slice(0, 7);
    render();
  }
};
byId('delete-expense').onclick = () => {
  if (!editingExpense || !confirm('確定刪除這筆支出？')) return;
  if (commit({...data, expenses: data.expenses.filter(e => e.id !== editingExpense.id)}, '支出已刪除。')) {
    byId('expense-dialog').close();
    render();
  }
};
function openTrip(trip) {
  editingTrip = trip;
  tripForm.reset();
  for (const name of ['title', 'start', 'end']) field(tripForm, name).value = trip?.[name] ?? '';
  field(tripForm, 'region').value = trip ? tripRegion(trip) : 'domestic';
  field(tripForm, 'currency').value = trip?.currency ?? 'TWD';
  field(tripForm, 'companions').value = tripCompanions(trip).join('\n');
  byId('trip-title').textContent = trip ? '編輯旅程' : '新增旅程';
  byId('delete-trip').hidden = !trip;
  byId('trip-dialog').showModal();
}
field(tripForm, 'region').onchange = event => {
  field(tripForm, 'currency').value = event.target.value === 'domestic' ? 'TWD' : 'JPY';
};
tripForm.onsubmit = event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(tripForm));
  const title = form.title.trim();
  if (!title) return alert('請輸入旅程名稱。');
  if (form.start && form.end && form.start > form.end) return alert('回程日須在出發日當天或之後。');
  const companions = [...new Set(form.companions.split(/\r?\n/).map(name => name.trim()).filter(Boolean))];
  if (companions.some(name => name.length > 40)) return alert('同行者姓名每人最多 40 字。');
  const row = {...editingTrip, ...form, title, companions, id: editingTrip?.id ?? crypto.randomUUID()};
  if (saveForm(tripForm, 'trips', row, editingTrip, '旅程已儲存。')) {
    tripId = row.id;
    if (row.start || row.end) calendarMonth = (row.start || row.end).slice(0, 7);
    render();
  }
};
byId('delete-trip').onclick = () => {
  if (!editingTrip) return;
  if (data.expenses.some(e => e.tripId === editingTrip.id)) return alert('此旅程仍有支出。請先刪除明細，再刪除旅程。');
  if (!confirm('確定刪除這趟旅程？')) return;
  if (commit({...data, trips: data.trips.filter(t => t.id !== editingTrip.id)}, '旅程已刪除。')) {
    tripId = data.trips[0]?.id ?? '';
    byId('trip-dialog').close();
    render();
  }
};
byId('new-expense').onclick = () => openExpense();
byId('new-trip').onclick = () => openTrip();
byId('edit-trip').onclick = () => openTrip(activeTrip());
byId('tools').onclick = () => byId('tools-dialog').showModal();
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => button.closest('dialog').close();
});
for (const name of ['daily', 'travel']) {
  byId(name).onclick = () => {
    mode = name;
    render();
  };
}
byId('trips').onchange = event => {
  tripId = event.target.value;
  const trip = activeTrip();
  if (trip?.start || trip?.end) calendarMonth = (trip.start || trip.end).slice(0, 7);
  render();
};
byId('prev-month').onclick = () => moveMonth(-1);
byId('next-month').onclick = () => moveMonth(1);
byId('current-month').onclick = () => {
  calendarMonth = today().slice(0, 7);
  render();
};
byId('entry-sort').onchange = render;
byId('payment-filter').onchange = render;
options(byId('payment-filter'), [['all', '全部方式'], ...[...payments].map(([key, label]) => [key, key ? label : '未登記'])]);
options(field(expenseForm, 'category'), categories.map(value => [value, value]));
for (const form of [expenseForm, tripForm]) options(field(form, 'currency'), currencies.map(value => [value, value]));
function moveMonth(delta) {
  const [year, month] = calendarMonth.split('-').map(Number);
  const next = new Date(year, month - 1 + delta, 1);
  calendarMonth = next.toLocaleDateString('sv-SE').slice(0, 7);
  render();
}
function tripsOnDate(trips, date) {
  return trips.filter(trip => {
    const start = trip.start || trip.end;
    const end = trip.end || trip.start;
    return !!start && start <= date && date <= end;
  });
}
function renderCalendar() {
  const [year, month] = calendarMonth.split('-').map(Number);
  const first = new Date(year, month - 1, 1).getDay();
  const count = new Date(year, month, 0).getDate();
  const currentDate = today();
  byId('calendar-title').textContent = year + '年' + month + '月';
  const days = byId('calendar-days');
  days.replaceChildren();
  const totals = new Map();
  for (const expense of ledgerRows()) {
    if (isTopup(expense)) continue;
    totals.set(expense.date, (totals.get(expense.date) ?? 0) + personalCents(expense));
  }
  for (let i = 0; i < first; i++) {
    const placeholder = el('div', undefined, 'calendar-blank');
    placeholder.setAttribute('aria-hidden', 'true');
    days.append(placeholder);
  }
  for (let day = 1; day <= count; day++) {
    const date = calendarMonth + '-' + String(day).padStart(2, '0');
    const trips = tripsOnDate(data.trips, date);
    const cell = el('div', undefined, 'calendar-day');
    if (trips.length) cell.classList.add(...new Set(trips.map(tripRegion)));
    const button = el('button', String(day), 'calendar-date');
    button.setAttribute('aria-label', date + (mode === 'travel' ? ' 新增旅行交易' : ' 新增日常交易'));
    if (date === currentDate) button.setAttribute('aria-current', 'date');
    button.disabled = mode === 'travel' && !activeTrip();
    button.onclick = () => openExpense(undefined, date);
    cell.append(button);
    if (totals.has(date)) cell.append(el('small', money(totals.get(date)), 'calendar-amount'));
    for (const trip of trips) {
      const label = el('button', trip.title, 'calendar-trip ' + tripRegion(trip));
      label.title = trip.title;
      label.setAttribute('aria-label', date + ' 記入 ' + trip.title);
      label.onclick = () => {
        mode = 'travel';
        tripId = trip.id;
        render();
        openExpense(undefined, date);
      };
      cell.append(label);
    }
    days.append(cell);
  }
}
function ledgerRows() {
  const month = calendarMonth;
  return data.expenses.filter(row => mode === 'daily'
    ? row.tripId === '' && (!month || row.date.startsWith(month))
    : !!tripId && row.tripId === tripId);
}
function walletKey(row) {
  return JSON.stringify([row.wallet, row.currency]);
}
function walletBalances(rows, openings = []) {
  const cards = new Map(openings.map(opening => [
    walletKey(opening), {opening, initial: Math.round(opening.amount * 100), topups: 0, debits: 0}
  ]));
  for (const row of rows) {
    if (!row.wallet || (!isTopup(row) && (row.payment !== 'wallet' || row.advance?.mode === 'payable'))) continue;
    const key = walletKey(row);
    const card = cards.get(key) ?? {initial: 0, topups: 0, debits: 0};
    if (card.opening && row.date < card.opening.date) continue;
    card[isTopup(row) ? 'topups' : 'debits'] += Math.round(row.amount * 100);
    cards.set(key, card);
  }
  return cards;
}
function renderWallets() {
  const wallets = byId('wallets');
  wallets.replaceChildren();
  for (const [key, card] of walletBalances(data.expenses, data.walletOpenings)) {
    const [name, currency] = JSON.parse(key);
    const amount = cents => currency + ' ' + twd.format(cents / 100);
    const balance = card.initial + card.topups - card.debits;
    const row = el('div', undefined, 'wallet-summary');
    const top = el('div', undefined, 'top');
    const edit = el('button', '編輯期初', 'quiet');
    edit.onclick = () => openOpening(name, currency, card.opening);
    top.append(el('strong', name + ' · ' + currency), edit);
    const values = el('dl');
    for (const [label, value] of [
      ['期初餘額', card.opening ? amount(card.initial) : amount(0) + '（未設定）'],
      ['儲值合計', amount(card.topups)], ['扣款合計', amount(card.debits)], ['帳面餘額', amount(balance)]
    ]) {
      const detail = el('div');
      detail.append(el('dt', label), el('dd', value));
      values.append(detail);
    }
    row.append(top, el('small', card.opening ? '起算日 ' + card.opening.date : '統計所有已登錄交易'), values);
    if (balance < 0) row.append(el('small', '帳面為負，請確認期初或儲值是否已登錄。'));
    wallets.append(row);
  }
  if (!wallets.children.length) wallets.append(el('p', '尚無交通卡紀錄。', 'empty'));
}
const openingForm = byId('opening-form');
let openingKey = '';
function openOpening(name = '', currency = 'TWD', opening) {
  openingForm.reset();
  openingKey = name ? walletKey({wallet:name, currency}) : '';
  const wallet = field(openingForm, 'wallet');
  wallet.value = name;
  wallet.readOnly = !!name;
  const currencyField = field(openingForm, 'currency');
  currencyField.value = currency;
  currencyField.disabled = !!name;
  const names = [...new Set([...data.expenses, ...(data.walletOpenings ?? [])].map(row => row.wallet).filter(Boolean))];
  byId('opening-wallets').replaceChildren(...names.map(value => new Option(value, value)));
  field(openingForm, 'date').value = opening?.date ?? today();
  field(openingForm, 'amount').value = opening?.amount ?? '';
  byId('remove-opening').hidden = !opening;
  byId('opening-dialog').showModal();
}
byId('add-opening').onclick = () => openOpening();
options(field(openingForm, 'currency'), currencies.map(value => [value, value]));
openingForm.onsubmit = event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(openingForm));
  const opening = {wallet:form.wallet.trim(), currency:field(openingForm, 'currency').value, date:form.date, amount:Number(form.amount)};
  if (!opening.wallet) return alert('請輸入交通卡名稱。');
  const key = walletKey(opening);
  const previous = data.walletOpenings ?? [];
  if (!openingKey && previous.some(value => walletKey(value) === key)) return alert('這張卡已設定期初餘額，請從卡片旁的「編輯期初」修改。');
  if (!commit({...data, walletOpenings:[opening, ...previous.filter(value => walletKey(value) !== key)]}, '期初餘額已儲存。')) return;
  byId('opening-dialog').close();
  renderWallets();
};
byId('remove-opening').onclick = () => {
  if (!confirm('取消期初設定後，餘額將從零開始計入所有已登錄交易。確定取消？')) return;
  if (!commit({...data, walletOpenings:(data.walletOpenings ?? []).filter(value => walletKey(value) !== openingKey)}, '期初設定已取消。')) return;
  byId('opening-dialog').close();
  renderWallets();
};
function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function ledgerCsv(rows, account) {
  const headers = ['帳本', '日期', '項目', '交易類型', '分類', '付款方式', '交通卡', '原幣', '原幣金額', '台幣匯率', '我的支出 TWD', '代墊方向', '代墊分攤（原幣）', '備註'];
  const values = rows.slice().sort((a, b) => b.date.localeCompare(a.date)).map(row => [
    account, row.date, itemLabel(row), isTopup(row) ? '交通卡儲值' : '支出', isTopup(row) ? '' : row.category,
    payments.get(row.payment ?? ''), row.wallet, row.currency, row.amount, row.rate, personalCents(row) / 100,
    row.advance ? (row.advance.mode === 'receivable' ? '我先付' : '同行者先付') : '',
    row.advance?.people.map(person => person.name + ' ' + person.amount).join('、'), row.note
  ]);
  return '\uFEFF' + [headers, ...values].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
byId('export-csv').onclick = () => {
  const account = mode === 'daily' ? '日常帳本' : activeTrip()?.title;
  const url = URL.createObjectURL(new Blob([ledgerCsv(ledgerRows(), account)], {type:'text/csv;charset=utf-8'}));
  const link = el('a');
  link.href = url;
  link.download = '旅途帳本-' + (mode === 'daily' ? calendarMonth : '旅行-' + today()) + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
byId('export').onclick = () => {
  if (storageError) return alert('目前無法讀取帳本。');
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
  const link = el('a');
  link.href = url;
  link.download = 'travel-ledger-' + today() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
byId('import').onclick = () => byId('backup-file').click();
byId('backup-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let backup;
  try {
    backup = validate(JSON.parse(await file.text()));
  } catch {
    return alert('無法還原。請選擇有效的旅途帳本 JSON 備份。');
  }
  if (!confirm('還原會取代目前這部裝置上的所有帳本資料。確定繼續？')) return;
  if (commit(backup, '備份已還原。', true)) {
    tripId = data.trips[0]?.id ?? '';
    byId('tools-dialog').close();
    render();
  }
};
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  try {
    data = event.newValue ? validate(JSON.parse(event.newValue)) : blank();
    storageError = false;
    if (!activeTrip()) tripId = data.trips[0]?.id ?? '';
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    note('已載入另一個分頁的帳本更新。');
    render();
  } catch {
    storageError = true;
    note('讀取帳本失敗。');
  }
});
let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  byId('install').hidden = false;
});
byId('install').onclick = async () => {
  await installPrompt?.prompt();
  installPrompt = undefined;
  byId('install').hidden = true;
};
window.addEventListener('appinstalled', () => { byId('install').hidden = true; });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    byId('offline').textContent = '離線功能已就緒。';
  }).catch(() => { byId('offline').textContent = '離線功能啟用失敗，請確認使用 HTTPS。'; });
} else {
  byId('offline').textContent = '此瀏覽環境無法啟用離線功能。';
}
if (storageError) note('目前無法讀取帳本，可從備份還原。');
render();
