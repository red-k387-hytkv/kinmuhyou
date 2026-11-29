import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('サブディレクトリの静的ファイルだけをキャッシュ対象にする', async () => {
  const listeners = {};
  const added = [];
  const self = {
    registration: { scope: 'https://example.github.io/kinmuhyou/' },
    addEventListener(name, callback) { listeners[name] = callback; },
  };
  const caches = {
    open: async () => ({ addAll: async files => { added.push(...files); } }),
    match: async () => 'cached',
  };
  const code = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  vm.runInNewContext(code, { self, caches, URL, Set, fetch: async () => 'network' });
  let install;
  listeners.install({ waitUntil(promise) { install = promise; } });
  await install;
  assert.ok(added.includes('./js/app.js'));
  let response;
  listeners.fetch({ request: { method: 'GET', url: 'https://example.github.io/kinmuhyou/js/app.js' }, respondWith(promise) { response = promise; } });
  assert.equal(await response, 'cached');
  for (const url of ['https://project.supabase.co/rest/v1/work_records', 'https://example.github.io/kinmuhyou/private.json', 'https://example.github.io/js/app.js']) {
    let intercepted = false;
    listeners.fetch({ request: { method: 'GET', url }, respondWith() { intercepted = true; } });
    assert.equal(intercepted, false);
  }
});
