import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { signIn, signOut } from '../../js/auth.js';
import { deleteRecord, loadMonth, loadMonthlySettings, saveMonthlySettings, saveRecord } from '../../js/work-records.js';
import { loadSettings, saveSettings } from '../../js/settings.js';

const names = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_TEST_EMAIL', 'SUPABASE_TEST_PASSWORD', 'SUPABASE_TEST_EMAIL_2', 'SUPABASE_TEST_PASSWORD_2'];
const configured = names.every(name => process.env[name]);
const date = '2049-12-30';
const month = '2049-12-01';

test('実Supabaseで認証、CRUD、重複制約、設定、RLSを検証する（専用テストユーザーのみ）', { skip: !configured }, async () => {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const a = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, options);
  const b = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, options);
  const sa = await signIn(a, process.env.SUPABASE_TEST_EMAIL, process.env.SUPABASE_TEST_PASSWORD);
  const sb = await signIn(b, process.env.SUPABASE_TEST_EMAIL_2, process.env.SUPABASE_TEST_PASSWORD_2);
  assert.notEqual(sa.user.id, sb.user.id);
  const existing = await loadMonth(a, sa.user.id, month, '2050-01-01');
  assert.ok(!existing.some(row => row.work_date === date), 'テスト対象日には既存データがあってはいけません');
  const originalSettings = await a.from('user_settings').select('*').eq('user_id', sa.user.id).maybeSingle();
  if (originalSettings.error) throw originalSettings.error;
  const originalMonth = await loadMonthlySettings(a, sa.user.id, month);
  let created = false;
  try {
    const record = { work_date: date, status: 'work', start_time: '09:00', end_time: '17:30', break_minutes: 60, remarks: 'integration test' };
    const saved = await saveRecord(a, sa.user.id, record);
    created = true;
    assert.equal(saved.break_minutes, 60);
    const updated = await saveRecord(a, sa.user.id, { ...record, end_time: '19:00' });
    assert.equal(saved.id, updated.id);
    assert.equal(updated.end_time.slice(0, 5), '19:00');
    const duplicate = await a.from('work_records').insert({ ...record, user_id: sa.user.id });
    assert.equal(duplicate.error?.code, '23505');
    assert.equal((await loadMonth(a, sa.user.id, month, '2050-01-01')).filter(row => row.work_date === date).length, 1);

    const settings = await loadSettings(a, sa.user.id);
    const { user_id, updated_at, ...values } = settings;
    await saveSettings(a, sa.user.id, { ...values, worker_name: 'integration test' });
    assert.equal((await loadSettings(a, sa.user.id)).worker_name, 'integration test');
    await saveMonthlySettings(a, sa.user.id, month, 'integration test');
    assert.equal((await loadMonthlySettings(a, sa.user.id, month)).remarks, 'integration test');

    for (const table of ['work_records', 'user_settings', 'monthly_settings']) {
      const read = await b.from(table).select('*').eq('user_id', sa.user.id);
      assert.ifError(read.error);
      assert.deepEqual(read.data, []);
      const update = await b.from(table).update({ user_id: sb.user.id }).eq('user_id', sa.user.id).select();
      assert.ifError(update.error);
      assert.deepEqual(update.data, []);
      const remove = await b.from(table).delete().eq('user_id', sa.user.id).select();
      assert.ifError(remove.error);
      assert.deepEqual(remove.data, []);
    }
    const crossInsert = await b.from('work_records').insert({ ...record, user_id: sa.user.id, work_date: '2049-12-29' });
    assert.equal(crossInsert.error?.code, '42501');
    const crossSetting = await b.from('user_settings').insert({ user_id: sa.user.id });
    assert.equal(crossSetting.error?.code, '42501');
    const crossMonth = await b.from('monthly_settings').insert({ user_id: sa.user.id, target_month: '2049-11-01' });
    assert.equal(crossMonth.error?.code, '42501');
    await deleteRecord(a, sa.user.id, date);
    created = false;
    assert.ok(!(await loadMonth(a, sa.user.id, month, '2050-01-01')).some(row => row.work_date === date));
  } finally {
    if (created) await deleteRecord(a, sa.user.id, date);
    if (originalSettings.data) {
      const restored = await a.from('user_settings').upsert(originalSettings.data);
      if (restored.error) throw restored.error;
    } else {
      const removed = await a.from('user_settings').delete().eq('user_id', sa.user.id);
      if (removed.error) throw removed.error;
    }
    if (originalMonth) {
      const restored = await a.from('monthly_settings').upsert(originalMonth);
      if (restored.error) throw restored.error;
    } else {
      const removed = await a.from('monthly_settings').delete().eq('user_id', sa.user.id).eq('target_month', month);
      if (removed.error) throw removed.error;
    }
    await signOut(a);
    await signOut(b);
  }
  assert.equal((await a.auth.getSession()).data.session, null);
});
