const CONFIG_KEY = 'kinmuhyou.supabase';
const DEFAULT_CONFIG = {
  url: 'https://zbrynbqaulxysnjicenb.supabase.co',
  key: 'sb_publishable_zZWaxwSnaT9iACS0v0Txxw_aCttgSLz',
};

export function readConfig() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null') || DEFAULT_CONFIG;
  } catch {
    throw new Error('保存されたSupabase接続設定を読み取れません。再設定してください。');
  }
}

export function saveConfig(url, key) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co') ||
      parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('SupabaseのHTTPSプロジェクトURLを入力してください。');
  }
  if (!key || key.startsWith('sb_secret_')) throw new Error('公開可能なpublishableキーまたはanonキーを入力してください。');
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role !== 'anon') throw new Error('not-anon');
    } catch {
      throw new Error('anonキー以外のJWTは使用できません。');
    }
  } else if (!key.startsWith('sb_publishable_')) {
    throw new Error('公開可能なpublishableキーまたはanonキーを入力してください。');
  }
  const config = { url: parsed.origin, key };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  return config;
}

export function createClient(config) {
  if (!globalThis.supabase) throw new Error('Supabaseライブラリを読み込めませんでした。');
  return globalThis.supabase.createClient(config.url, config.key);
}
