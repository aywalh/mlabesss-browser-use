import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUpdate, newer } from '../extension/update.js';

test('compares versions by number', () => {
  assert.ok(newer('v1.10.0', '1.9.9')); assert.ok(newer('2.0.0', '1.9.9')); assert.ok(newer('v1.1', '1.0.5'));
  assert.ok(!newer('v1.1.0', '1.1.0')); assert.ok(!newer('1.0.9', '1.1.0'));
});

test('asks once a day and stays quiet without an answer', async () => {
  let store = {}, asked = 0, badge = '', answer = { ok: true, json: async () => ({ tag_name: 'v1.2.0' }) };
  globalThis.chrome = {
    storage: { local: { get: async k => ({ [k]: store[k] }), set: async v => Object.assign(store, v) } },
    runtime: { getManifest: () => ({ version: '1.1.0' }) },
    action: { getBadgeText: async () => badge, setBadgeText: ({ text }) => { badge = text; }, setBadgeBackgroundColor() {} }
  };
  globalThis.fetch = async () => { asked++; return answer; };
  assert.equal(await checkUpdate(), '1.2.0'); assert.equal(await checkUpdate(), '1.2.0'); assert.equal(asked, 1); assert.equal(badge, '↑');
  store = {}; answer = { ok: false }; assert.equal(await checkUpdate(), null);
  store = {}; answer = { ok: true, json: async () => ({ tag_name: '<b>9.9.9</b>' }) }; assert.equal(await checkUpdate(), null);
});
