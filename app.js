const byId = id => document.getElementById(id);
const categories = ['餐飲', '交通', '機票', '住宿', '購物', '門票與活動', '通訊', '保險', '生活', '其他'];
const currencies = ['TWD', 'JPY', 'USD', 'EUR', 'KRW', 'CNY', 'HKD', 'SGD', 'THB', 'GBP', 'AUD', 'CAD', 'VND', 'MYR', 'CHF', 'PHP'];
const storageKey = 'travel-ledger:v1:' + location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toLocaleDateString('sv-SE');
const twd = new Intl.NumberFormat('zh-TW', {minimumFractionDigits: 0, maximumFractionDigits: 2});
const money = cents => 'NT$' + twd.format(cents / 100);
const cents = expense => Math.round(expense.amount * expense.rate * 100);
const sum = rows => rows.reduce((total, row) => total + cents(row), 0);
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
  const trips = new Set();
  for (const t of input.trips) {
    if (!required(t?.id, 80) || trips.has(t.id) || !required(t.title, 60) || !currencies.includes(t.currency) ||
        (t.start !== '' && !date(t.start)) || (t.end !== '' && !date(t.end)) || (t.start && t.end && t.start > t.end)) throw Error();
    trips.add(t.id);
  }
  const ids = new Set();
  for (const e of input.expenses) {
    if (!required(e?.id, 80) || ids.has(e.id) || !required(e.title, 80) || !date(e.date) ||
        (e.tripId !== '' && !trips.has(e.tripId)) || !categories.includes(e.category) || !currencies.includes(e.currency) ||
        !string(e.note, 200) || !number(e.amount, .01, 999999999) || !number(e.rate, .000001, 100000) ||
        (e.currency === 'TWD' && e.rate !== 1) || cents(e) < 1 || !Number.isSafeInteger(cents(e))) throw Error();
    ids.add(e.id);
  }
  if (!Number.isSafeInteger(sum(input.expenses))) throw Error();
  return input;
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
  byId('month-label').hidden = !daily;
  byId('trip-label').hidden = daily || !trip;
  byId('edit-trip').hidden = daily || !trip;
  byId('new-trip').hidden = daily;
  byId('new-expense').disabled = !daily && !trip;
  byId('eyebrow').textContent = daily ? '日常支出' : trip && (trip.start || trip.end) ? [trip.start, trip.end].filter(Boolean).join(' ～ ') : '旅行支出';
  byId('heading').textContent = daily ? '日常帳本' : trip?.title ?? '旅行帳本';
  byId('total-label').textContent = daily ? '所選月份總支出' : '旅程總支出';
  options(byId('trips'), data.trips.map(t => [t.id, t.title]), tripId);
  const rows = data.expenses.filter(e => daily
    ? e.tripId === '' && (!byId('month').value || e.date.startsWith(byId('month').value))
    : !!trip && e.tripId === trip.id);
  const total = sum(rows);
  byId('total').textContent = money(total);
  byId('count').textContent = rows.length + ' 筆支出';
  const groups = categories.map(category => [category, sum(rows.filter(e => e.category === category))])
    .filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  byId('categories').replaceChildren(...groups.map(([category, value]) => {
    const group = el('div', undefined, 'category');
    const line = el('div', undefined, 'top');
    line.append(el('span', category), el('strong', money(value)));
    const bar = el('div', undefined, 'bar');
    const fill = el('span');
    fill.style.width = (value / total * 100) + '%';
    bar.setAttribute('aria-hidden', 'true');
    bar.append(fill);
    group.append(line, bar);
    return group;
  }));
  if (!groups.length) byId('categories').append(el('p', '有支出後會顯示分類小計。', 'empty'));
  const filter = byId('category-filter').value;
  const listed = rows.filter(e => !filter || e.category === filter).sort((a, b) => b.date.localeCompare(a.date));
  byId('entries').replaceChildren(...listed.map(expense => {
    const button = el('button', undefined, 'entry');
    const details = el('span');
    const cost = el('span');
    details.append(el('strong', expense.title), el('small', expense.date + ' · ' + expense.category));
    if (expense.note) details.append(el('small', expense.note));
    cost.append(el('strong', money(cents(expense))));
    if (expense.currency !== 'TWD') cost.append(el('small', expense.currency + ' ' + twd.format(expense.amount)));
    button.append(details, cost);
    button.onclick = () => openExpense(expense);
    return button;
  }));
  if (!listed.length) {
    const message = !daily && !trip ? '先新增一趟旅程，就可以開始記帳。' : filter ? '這個分類目前沒有支出。' : '目前沒有支出。按「記一筆」開始。';
    byId('entries').append(el('p', message, 'empty'));
  }
}
function estimate() {
  const foreign = field(expenseForm, 'currency').value !== 'TWD';
  const rate = field(expenseForm, 'rate');
  byId('rate-label').hidden = !foreign;
  rate.required = foreign;
  rate.disabled = !foreign;
  const value = cents({amount: Number(field(expenseForm, 'amount').value), rate: foreign ? Number(rate.value) : 1});
  byId('estimate').textContent = foreign && value > 0 ? '約 ' + money(value) : '';
}
function openExpense(expense) {
  editingExpense = expense;
  expenseForm.reset();
  const currency = expense?.currency ?? (mode === 'travel' ? activeTrip()?.currency : 'TWD') ?? 'TWD';
  field(expenseForm, 'title').value = expense?.title ?? '';
  field(expenseForm, 'amount').value = expense?.amount ?? '';
  field(expenseForm, 'date').value = expense?.date ?? today();
  field(expenseForm, 'category').value = expense?.category ?? categories[0];
  field(expenseForm, 'currency').value = currency;
  const last = lastRate(currency);
  field(expenseForm, 'rate').value = expense ? (currency === 'TWD' ? '' : expense.rate) : last;
  field(expenseForm, 'note').value = expense?.note ?? '';
  byId('expense-title').textContent = expense ? '編輯支出' : '新增支出';
  byId('delete-expense').hidden = !expense;
  estimate();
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
field(expenseForm, 'currency').onchange = () => {
  const currency = field(expenseForm, 'currency').value;
  field(expenseForm, 'rate').value = currency === editingExpense?.currency ? editingExpense.rate : lastRate(currency);
  estimate();
};
expenseForm.onsubmit = event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(expenseForm));
  const title = form.title.trim();
  if (!title) return alert('請輸入支出項目。');
  const row = {...form, title, id: editingExpense?.id ?? crypto.randomUUID(),
    tripId: editingExpense?.tripId ?? (mode === 'travel' ? tripId : ''),
    amount: Number(form.amount), rate: form.currency === 'TWD' ? 1 : Number(form.rate)};
  if (cents(row) < 1) return alert('換算金額須至少為 NT$0.01。');
  if (saveForm(expenseForm, 'expenses', row, editingExpense, '支出已儲存。')) {
    if (mode === 'daily') byId('month').value = row.date.slice(0, 7);
    byId('category-filter').value = '';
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
  field(tripForm, 'currency').value = trip?.currency ?? 'JPY';
  byId('trip-title').textContent = trip ? '編輯旅程' : '新增旅程';
  byId('delete-trip').hidden = !trip;
  byId('trip-dialog').showModal();
}
tripForm.onsubmit = event => {
  event.preventDefault();
  const form = Object.fromEntries(new FormData(tripForm));
  const title = form.title.trim();
  if (!title) return alert('請輸入旅程名稱。');
  if (form.start && form.end && form.start > form.end) return alert('回程日須在出發日當天或之後。');
  const row = {...form, title, id: editingTrip?.id ?? crypto.randomUUID()};
  if (saveForm(tripForm, 'trips', row, editingTrip, '旅程已儲存。')) {
    tripId = row.id;
    byId('category-filter').value = '';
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
    byId('category-filter').value = '';
    render();
  };
}
byId('trips').onchange = event => {
  tripId = event.target.value;
  byId('category-filter').value = '';
  render();
};
byId('month').value = today().slice(0, 7);
byId('month').onchange = render;
byId('category-filter').onchange = render;
options(byId('category-filter'), [['', '全部分類'], ...categories.map(value => [value, value])]);
options(field(expenseForm, 'category'), categories.map(value => [value, value]));
for (const form of [expenseForm, tripForm]) options(field(form, 'currency'), currencies.map(value => [value, value]));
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
