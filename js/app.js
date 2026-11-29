import { readConfig, saveConfig, createClient } from './supabase.js';
import { signIn, signOut } from './auth.js';
import { deleteRecord, loadMonth, loadMonthlySettings, saveMonthlySettings, saveRecord } from './work-records.js';
import { loadSettings, saveSettings } from './settings.js';
import { renderCalendar } from './calendar.js';
import { formatMinutes, isoDate, summarize, validateRecord, validateSettings, workMinutes } from './utils.js';
import { inspectTemplate, exportWorkbook } from './excel-export.js';
import { getTemplate, putTemplate, deleteTemplate } from './template-store.js';

const $ = selector => document.querySelector(selector);
const views = ['login', 'dashboard', 'record', 'settings', 'export'];
const state = {
  client: null, user: null, year: new Date().getFullYear(), month: new Date().getMonth() + 1,
  records: [], settings: null, monthlyRemarks: '', holidays: {}, template: null,
  view: 'login', dirty: false, busy: false,
};

function message(text, error = false) {
  const box = $('#message');
  box.textContent = text;
  box.className = `notice${error ? ' error' : ''}`;
  box.hidden = !text;
}

function errorText(error) {
  return error?.message || '予期しないエラーが発生しました。';
}

async function busy(task, success) {
  if (state.busy) return false;
  state.busy = true;
  $('#loading').hidden = false;
  const buttons = Array.from(document.querySelectorAll('button'));
  const disabled = buttons.map(button => button.disabled);
  buttons.forEach(button => { button.disabled = true; });
  try {
    await task();
    if (success) message(success);
    return true;
  } catch (error) {
    console.error(error);
    message(errorText(error), true);
    return false;
  } finally {
    buttons.forEach((button, index) => { button.disabled = disabled[index]; });
    $('#loading').hidden = true;
    state.busy = false;
  }
}

function setView(view) {
  state.view = view;
  views.forEach(name => { $(`#${name}-view`).hidden = name !== view; });
  $('#logout').hidden = !state.user;
  window.scrollTo(0, 0);
}

function canLeave() {
  return !state.dirty || confirm('未保存の変更があります。破棄して移動しますか？');
}

function offlineCheck() {
  $('#offline').hidden = navigator.onLine;
}

function requireOnline() {
  if (!navigator.onLine) throw new Error('オフラインのため保存・更新・削除できません。');
}

function monthBounds(year, month) {
  const first = isoDate(year, month, 1);
  const next = month === 12 ? isoDate(year + 1, 1, 1) : isoDate(year, month + 1, 1);
  return [first, next];
}

async function refreshMonth(year = state.year, month = state.month) {
  const [first, next] = monthBounds(year, month);
  const [records, monthly] = await Promise.all([
    loadMonth(state.client, state.user.id, first, next),
    loadMonthlySettings(state.client, state.user.id, first),
  ]);
  state.year = year;
  state.month = month;
  state.records = records;
  state.monthlyRemarks = monthly?.remarks || '';
  renderDashboard();
}

function renderDashboard() {
  $('#month-label').textContent = `${state.year}年 ${state.month}月`;
  const summary = summarize(state.records, state.settings.monthly_target_minutes);
  $('#total').textContent = formatMinutes(summary.total);
  $('#days').textContent = `${summary.days}日`;
  $('#target').textContent = formatMinutes(state.settings.monthly_target_minutes);
  $('#remaining').textContent = formatMinutes(summary.remaining);
  $('#monthly-form').elements.remarks.value = state.monthlyRemarks;
  renderCalendar($('#calendar'), state.year, state.month, state.records, state.holidays, date => {
    if (!state.busy) openRecord(date);
  });
}

function toTime(value) {
  return (value || '').slice(0, 5);
}

function openRecord(date) {
  if (!canLeave()) return;
  const form = $('#record-form');
  const existing = state.records.find(record => record.work_date === date);
  form.elements.work_date.value = date;
  form.elements.status.value = existing?.status || 'work';
  form.elements.start_time.value = toTime(existing?.start_time || state.settings.default_start_time);
  form.elements.end_time.value = toTime(existing?.end_time || state.settings.default_end_time);
  form.elements.break_minutes.value = existing?.break_minutes ?? state.settings.default_break_minutes;
  form.elements.remarks.value = existing?.remarks || '';
  $('#delete-record').hidden = !existing;
  state.dirty = false;
  updateRecordForm();
  message('');
  setView('record');
}

function updateRecordForm() {
  const form = $('#record-form');
  const isWork = form.elements.status.value === 'work';
  $('#work-fields').hidden = !isWork;
  for (const name of ['start_time', 'end_time', 'break_minutes']) form.elements[name].disabled = !isWork;
  const minutes = workMinutes(form.elements.start_time.value, form.elements.end_time.value, form.elements.break_minutes.value);
  $('#calculated').textContent = minutes === null ? '時刻を確認してください' : formatMinutes(minutes);
  document.querySelectorAll('#end-quick button').forEach(button => button.classList.toggle('selected', button.dataset.value === form.elements.end_time.value));
  document.querySelectorAll('#break-quick button').forEach(button => button.classList.toggle('selected', button.dataset.value === form.elements.break_minutes.value));
}

function makeQuick(selector, values, field, suffix = '') {
  for (const value of values) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.value = String(value);
    button.textContent = `${value}${suffix}`;
    button.addEventListener('click', () => {
      $('#record-form').elements[field].value = String(value);
      state.dirty = true;
      updateRecordForm();
    });
    $(selector).append(button);
  }
}

function openSettings() {
  if (!canLeave()) return;
  const form = $('#settings-form');
  for (const key of ['customer_name', 'project_name', 'work_location', 'worker_name', 'default_break_minutes']) {
    form.elements[key].value = state.settings[key];
  }
  form.elements.default_start_time.value = toTime(state.settings.default_start_time);
  form.elements.default_end_time.value = toTime(state.settings.default_end_time);
  form.elements.target_hours.value = state.settings.monthly_target_minutes / 60;
  state.dirty = false;
  message('');
  setView('settings');
}

async function renderTemplate() {
  state.template = await getTemplate();
  const template = state.template;
  $('#template-name').textContent = template ? `保存済み: ${template.name}` : 'テンプレートが未設定です。';
  const select = $('#template-sheet');
  select.replaceChildren();
  for (const name of template?.sheets || []) {
    if (/sample|サンプル/i.test(name)) continue;
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    select.append(option);
  }
  select.value = template?.sheetName || '';
  $('#remove-template').hidden = !template;
  $('#download').hidden = !template;
}

async function initSession(session) {
  if (!session) {
    state.user = null;
    state.dirty = false;
    setView('login');
    return;
  }
  const settings = await loadSettings(state.client, session.user.id);
  state.user = session.user;
  state.settings = settings;
  await refreshMonth();
  state.dirty = false;
  setView('dashboard');
}

function connect(config) {
  const client = createClient(config);
  client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT' && state.user && !state.busy) {
      state.user = null;
      state.dirty = false;
      setView('login');
      message('ログイン状態が終了しました。再度ログインしてください。', true);
    }
  });
  return client;
}

async function main() {
  makeQuick('#end-quick', ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00'], 'end_time');
  makeQuick('#break-quick', [0, 30, 60, 90], 'break_minutes', '分');
  for (const form of ['#record-form', '#settings-form', '#monthly-form']) {
    $(form).addEventListener('input', () => { state.dirty = true; });
  }
  $('#record-form').addEventListener('input', updateRecordForm);
  $('#record-form').addEventListener('change', updateRecordForm);
  window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('online', offlineCheck);
  window.addEventListener('offline', offlineCheck);
  offlineCheck();
  setView('login');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(error => {
      console.error(error);
      message('オフライン用ファイルの登録に失敗しました。再読み込みしてください。', true);
    });
  }
  await busy(async () => {
    const response = await fetch('./vendor/holidays.json');
    if (!response.ok) throw new Error('祝日データを読み込めませんでした。');
    state.holidays = await response.json();
    const config = readConfig();
    if (!config) { $('#connection').open = true; return; }
    $('#connection-form').elements.url.value = config.url;
    $('#connection-form').elements.key.value = config.key;
    state.client = connect(config);
    const { data, error } = await state.client.auth.getSession();
    if (error) throw error;
    await initSession(data.session);
  });
}

$('#connection-form').addEventListener('submit', event => {
  event.preventDefault();
  busy(async () => {
    const form = event.currentTarget;
    state.client = connect(saveConfig(form.elements.url.value.trim(), form.elements.key.value.trim()));
    $('#connection').open = false;
  }, '接続設定を保存しました。');
});

$('#login-form').addEventListener('submit', event => {
  event.preventDefault();
  busy(async () => {
    requireOnline();
    if (!state.client) throw new Error('先にSupabase接続設定を保存してください。');
    const form = event.currentTarget;
    const session = await signIn(state.client, form.elements.email.value.trim(), form.elements.password.value);
    form.elements.password.value = '';
    await initSession(session);
  }, 'ログインしました。');
});

$('#logout').addEventListener('click', () => {
  if (!canLeave()) return;
  busy(async () => {
    requireOnline();
    await signOut(state.client);
    state.user = null;
    state.dirty = false;
    setView('login');
  }, 'ログアウトしました。');
});

for (const [selector, delta] of [['#prev-month', -1], ['#next-month', 1]]) {
  $(selector).addEventListener('click', () => {
    if (!canLeave()) return;
    const date = new Date(state.year, state.month - 1 + delta, 1);
    const year = date.getFullYear(), month = date.getMonth() + 1;
    if (year < 1970 || year > 2050) { message('祝日データに対応する1970年から2050年の範囲で選択してください。', true); return; }
    busy(async () => { await refreshMonth(year, month); state.dirty = false; }, '');
  });
}

$('#today').addEventListener('click', () => {
  if (!canLeave()) return;
  const now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1;
  if (year < 1970 || year > 2050) { message('祝日データの対応範囲外です。', true); return; }
  busy(async () => {
    if (state.year !== year || state.month !== month) await refreshMonth(year, month);
    state.dirty = false;
    openRecord(isoDate(year, month, now.getDate()));
  });
});
$('#open-settings').addEventListener('click', openSettings);
document.querySelectorAll('.back').forEach(button => button.addEventListener('click', () => {
  if (!canLeave()) return;
  state.dirty = false;
  renderDashboard();
  message('');
  setView('dashboard');
}));

$('#record-form').addEventListener('submit', event => {
  event.preventDefault();
  busy(async () => {
    requireOnline();
    const form = event.currentTarget;
    const isWork = form.elements.status.value === 'work';
    const record = {
      work_date: form.elements.work_date.value, status: form.elements.status.value,
      start_time: isWork ? form.elements.start_time.value : null,
      end_time: isWork ? form.elements.end_time.value : null,
      break_minutes: isWork ? Number(form.elements.break_minutes.value) : null,
      remarks: form.elements.remarks.value,
    };
    const error = validateRecord(record);
    if (error) throw new Error(error);
    await saveRecord(state.client, state.user.id, record);
    state.dirty = false;
    try { await refreshMonth(); }
    catch (error) { throw new Error(`記録は保存されましたが、一覧を再取得できません: ${errorText(error)}`); }
    setView('dashboard');
  }, '勤務記録を保存しました。');
});

$('#delete-record').addEventListener('click', () => {
  if (!confirm('この勤務記録を削除しますか？')) return;
  busy(async () => {
    requireOnline();
    await deleteRecord(state.client, state.user.id, $('#record-form').elements.work_date.value);
    state.dirty = false;
    try { await refreshMonth(); }
    catch (error) { throw new Error(`記録は削除されましたが、一覧を再取得できません: ${errorText(error)}`); }
    setView('dashboard');
  }, '勤務記録を削除しました。');
});

$('#settings-form').addEventListener('submit', event => {
  event.preventDefault();
  busy(async () => {
    requireOnline();
    const form = event.currentTarget;
    const target = Number(form.elements.target_hours.value) * 60;
    const settings = {
      customer_name: form.elements.customer_name.value, project_name: form.elements.project_name.value,
      work_location: form.elements.work_location.value, worker_name: form.elements.worker_name.value,
      default_start_time: form.elements.default_start_time.value, default_end_time: form.elements.default_end_time.value,
      default_break_minutes: Number(form.elements.default_break_minutes.value),
      monthly_target_minutes: Math.round(target),
    };
    if (Math.abs(target - settings.monthly_target_minutes) > 1e-8) throw new Error('月間目標は分単位で入力してください。');
    const error = validateSettings(settings);
    if (error) throw new Error(error);
    state.settings = await saveSettings(state.client, state.user.id, settings);
    state.dirty = false;
    renderDashboard();
    setView('dashboard');
  }, '設定を保存しました。');
});

$('#monthly-form').addEventListener('submit', event => {
  event.preventDefault();
  busy(async () => {
    requireOnline();
    const value = event.currentTarget.elements.remarks.value;
    await saveMonthlySettings(state.client, state.user.id, monthBounds(state.year, state.month)[0], value);
    state.monthlyRemarks = value;
    state.dirty = false;
  }, '月間備考を保存しました。');
});

$('#open-export').addEventListener('click', () => {
  if (!canLeave()) return;
  busy(async () => { await renderTemplate(); state.dirty = false; setView('export'); message(''); });
});

$('#template-file').addEventListener('change', event => {
  const file = event.currentTarget.files[0];
  if (!file) return;
  busy(async () => {
    if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 20 * 1024 * 1024) throw new Error('20MB以下の.xlsxファイルを選択してください。');
    const buffer = await file.arrayBuffer();
    const sheets = await inspectTemplate(buffer);
    const candidates = sheets.filter(name => !/sample|サンプル/i.test(name));
    if (!candidates.length) throw new Error('実績シートが見つかりません。');
    const sheetName = candidates.find(name => /^作業報告書_\d{6}$/.test(name)) || candidates[0];
    await putTemplate({ name: file.name, buffer, sheets, sheetName });
    await renderTemplate();
  }, 'テンプレートを保存しました。');
  event.currentTarget.value = '';
});

$('#template-sheet').addEventListener('change', event => {
  busy(async () => {
    if (!state.template) throw new Error('テンプレートがありません。');
    state.template.sheetName = event.currentTarget.value;
    await putTemplate(state.template);
  }, '実績シートを設定しました。');
});

$('#remove-template').addEventListener('click', () => {
  if (!confirm('このブラウザーからテンプレートを削除しますか？')) return;
  busy(async () => { await deleteTemplate(); await renderTemplate(); }, 'テンプレートを削除しました。');
});

$('#download').addEventListener('click', () => {
  busy(async () => {
    if (!state.template) throw new Error('テンプレートを選択してください。');
    const { bytes, filename } = await exportWorkbook({
      buffer: state.template.buffer, sheetName: state.template.sheetName, year: state.year, month: state.month,
      records: state.records, settings: state.settings, monthlyRemarks: state.monthlyRemarks, holidays: state.holidays,
    });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }, 'Excelファイルを作成しました。');
});

main();
