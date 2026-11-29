import test from 'node:test';
import assert from 'node:assert/strict';
import { daysInMonth, excelFilename, excelTime, formatMinutes, isoDate, summarize, validateRecord, validateSettings, workMinutes } from '../js/utils.js';

test('勤務時間・休憩・入力値を検証する', () => {
  for (const [end, rest, expected] of [['17:30', 60, 450], ['19:00', 60, 540], ['18:00', 60, 480], ['12:00', 0, 180]]) {
    assert.equal(workMinutes('09:00', end, rest), expected);
  }
  for (const [start, end, rest] of [['09:00', '09:00', 0], ['22:00', '02:00', 0], ['09:00', '10:00', 61], ['09:00', '10:00', -1], ['09:00', '10:00', 0.5], ['99:00', '10:00', 0], ['09:00', '10:00', '']]) {
    assert.equal(workMinutes(start, end, rest), null);
  }
  assert.equal(validateRecord({ work_date: '2024-02-29', status: 'off' }), '');
  assert.notEqual(validateRecord({ work_date: '2025-02-29', status: 'off' }), '');
  assert.notEqual(validateRecord({ work_date: '2024-02-29', status: 'invalid' }), '');
  assert.notEqual(validateSettings({ default_start_time: '09:00', default_end_time: '17:00', default_break_minutes: 60, monthly_target_minutes: -1 }), '');
});

test('月間の合計・勤務日数・目標残時間を計算する', () => {
  const records = [
    { status: 'work', start_time: '09:00:00', end_time: '17:30:00', break_minutes: 60 },
    { status: 'work', start_time: '09:00', end_time: '12:00', break_minutes: 0 },
    { status: 'off' },
  ];
  assert.deepEqual(summarize(records, 8400), { total: 630, days: 2, remaining: 7770 });
  assert.equal(summarize(records, 0).remaining, 0);
  assert.equal(formatMinutes(630), '10時間30分');
});

test('月末、うるう年、Excel時刻とファイル名', () => {
  assert.deepEqual([daysInMonth(2023, 2), daysInMonth(2024, 2), daysInMonth(2100, 2), daysInMonth(2026, 4), daysInMonth(2026, 5)], [28, 29, 28, 30, 31]);
  assert.equal(isoDate(2026, 2, 1), '2026-02-01');
  assert.equal(excelTime('09:00'), 9 / 24);
  assert.equal(excelTime('17:30'), 17.5 / 24);
  assert.throws(() => excelTime('25:00'));
  assert.equal(excelFilename(2026, 2, 'A/B'), '作業報告書_202602_A_B.xlsx');
});
