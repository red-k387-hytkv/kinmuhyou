import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig, saveConfig } from '../js/supabase.js';

test('公開用の初期設定とブラウザーごとの接続先変更を利用できる', () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const initial = readConfig();
  assert.match(initial.url, /^https:\/\/.+\.supabase\.co$/);
  assert.match(initial.key, /^sb_publishable_/);
  saveConfig('https://example.supabase.co', 'sb_publishable_example');
  assert.equal(readConfig().url, 'https://example.supabase.co');
  assert.throws(() => saveConfig('https://example.supabase.co', 'sb_secret_forbidden'), /公開可能/);
  assert.throws(() => saveConfig('https://example.invalid', 'sb_publishable_example'), /URL/);
});
