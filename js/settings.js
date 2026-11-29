import { DEFAULT_SETTINGS } from './utils.js';

export async function loadSettings(client, userId) {
  const { data, error } = await client.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return { ...DEFAULT_SETTINGS, ...data };
}

export async function saveSettings(client, userId, settings) {
  const { data, error } = await client.from('user_settings')
    .upsert({ ...settings, user_id: userId }, { onConflict: 'user_id' }).select().single();
  if (error) throw error;
  return data;
}
