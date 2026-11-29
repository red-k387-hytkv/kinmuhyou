import { daysInMonth, formatMinutes, isoDate, workMinutes } from './utils.js';

export function renderCalendar(container, year, month, records, holidays, onSelect) {
  const byDate = new Map(records.map(record => [record.work_date, record]));
  const fragment = document.createDocumentFragment();
  for (const name of ['日', '月', '火', '水', '木', '金', '土']) {
    const label = document.createElement('div');
    label.className = 'weekday';
    label.textContent = name;
    fragment.append(label);
  }
  const offset = new Date(year, month - 1, 1).getDay();
  for (let i = 0; i < offset; i++) fragment.append(document.createElement('div'));
  for (let day = 1; day <= daysInMonth(year, month); day++) {
    const date = isoDate(year, month, day);
    const record = byDate.get(date);
    const weekday = new Date(year, month - 1, day).getDay();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `calendar-day ${record ? record.status : 'unregistered'}`;
    if (weekday === 0) button.classList.add('sunday');
    if (weekday === 6) button.classList.add('saturday');
    if (holidays[date]) button.classList.add('holiday');
    const number = document.createElement('span');
    number.className = 'day-number';
    number.textContent = String(day);
    const detail = document.createElement('span');
    detail.className = 'day-detail';
    detail.textContent = !record ? '未登録' : record.status === 'off' ? '休み' :
      formatMinutes(workMinutes(record.start_time, record.end_time, record.break_minutes));
    button.setAttribute('aria-label', `${date} ${holidays[date] || ''} ${detail.textContent}`);
    button.title = holidays[date] || '';
    button.append(number, detail);
    button.addEventListener('click', () => onSelect(date));
    fragment.append(button);
  }
  container.replaceChildren(fragment);
}
