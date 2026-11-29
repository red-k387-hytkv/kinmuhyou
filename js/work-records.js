function result({ data, error }) {
  if (error) throw error;
  return data;
}

export async function loadMonth(client, userId, firstDay, nextMonth) {
  return result(await client.from('work_records').select('*').eq('user_id', userId)
    .gte('work_date', firstDay).lt('work_date', nextMonth).order('work_date'));
}

export async function saveRecord(client, userId, record) {
  return result(await client.from('work_records')
    .upsert({ ...record, user_id: userId }, { onConflict: 'user_id,work_date' }).select().single());
}

export async function deleteRecord(client, userId, date) {
  result(await client.from('work_records').delete().eq('user_id', userId).eq('work_date', date));
}

export async function loadMonthlySettings(client, userId, month) {
  return result(await client.from('monthly_settings').select('*')
    .eq('user_id', userId).eq('target_month', month).maybeSingle());
}

export async function saveMonthlySettings(client, userId, month, remarks) {
  return result(await client.from('monthly_settings')
    .upsert({ user_id: userId, target_month: month, remarks }, { onConflict: 'user_id,target_month' }).select().single());
}
