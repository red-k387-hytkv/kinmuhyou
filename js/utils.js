export const DEFAULT_SETTINGS = Object.freeze({
  customer_name: '', project_name: '', work_location: '', worker_name: '',
  default_start_time: '09:00', default_end_time: '17:30',
  default_break_minutes: 60, monthly_target_minutes: 8400,
});

export function timeToMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(value || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function workMinutes(start, end, breakMinutes) {
  const a = timeToMinutes(start);
  const b = timeToMinutes(end);
  const rest = Number(breakMinutes);
  if (a === null || b === null || breakMinutes === '' || breakMinutes == null ||
      !Number.isInteger(rest) || rest < 0 || b <= a || rest > b - a) return null;
  return b - a - rest;
}

export function summarize(records, target) {
  const work = records.filter(record => record.status === 'work');
  const total = work.reduce((sum, record) => {
    const minutes = workMinutes(record.start_time, record.end_time, record.break_minutes);
    if (minutes === null) throw new Error('勤務データの時刻が不正です。');
    return sum + minutes;
  }, 0);
  return { total, days: work.length, remaining: Math.max(0, target - total) };
}

export function formatMinutes(minutes) {
  return `${Math.floor(minutes / 60)}時間${String(minutes % 60).padStart(2, '0')}分`;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function validDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  return y >= 1970 && y <= 2050 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function validateRecord(record) {
  if (!validDate(record.work_date)) return '勤務日は1970年から2050年の有効な日付を入力してください。';
  if (!['work', 'off'].includes(record.status)) return '勤務区分を選択してください。';
  if (record.status === 'work' && workMinutes(record.start_time, record.end_time, record.break_minutes) === null) {
    return '時刻と休憩時間を確認してください。退社は出勤より後、休憩は勤務時間以内にしてください。';
  }
  return '';
}

export function validateSettings(settings) {
  if (workMinutes(settings.default_start_time, settings.default_end_time, settings.default_break_minutes) === null) {
    return 'デフォルトの時刻と休憩時間を確認してください。';
  }
  if (!Number.isSafeInteger(settings.monthly_target_minutes) || settings.monthly_target_minutes < 0 ||
      settings.monthly_target_minutes > 2147483647) {
    return '月間目標は0以上の分数を入力してください。';
  }
  return '';
}

export function excelTime(value) {
  const minutes = timeToMinutes(value);
  if (minutes === null) throw new Error('Excelに出力する時刻が不正です。');
  return minutes / 1440;
}

export function excelFilename(year, month, worker) {
  const safe = (worker || '作業者').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || '作業者';
  return `作業報告書_${year}${String(month).padStart(2, '0')}_${safe}.xlsx`;
}
