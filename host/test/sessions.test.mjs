import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = async rel => import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL(rel, import.meta.url), 'utf8'))}`);

test('sessions: own group only; help and messages only after the user connects them', async () => {
  const { createSessions } = await load('../../extension/sessions.js');
  const s = createSessions();
  // Connecting alone creates nothing: idle AI windows must not show up.
  assert.equal(s.attach('1', 'k-codex', 'Codex'), null);
  s.attach('2', 'k-claude', 'Claude'); s.attach('3', 'k-idle', 'Claude');
  const codex = s.keyOf('1'), claude = s.keyOf('2'), chat = (s.attach('5', 'k-chat', 'Chat'), s.keyOf('5'));
  assert.equal(s.get('k-idle'), null);
  s.setGroup(codex, 10); s.setGroup(claude, 20); s.setGroup(chat, 30);
  assert.equal(s.get(codex).label, 'Codex 1');
  assert.ok(s.canUseGroup(codex, 10));
  assert.ok(!s.canUseGroup(chat, 10));
  assert.ok(!s.canUseGroup(chat, -1));
  assert.ok(!s.canUseGroup(undefined, 10));
  assert.match(s.note(chat, codex, 'hi'), /not connected to you/);
  assert.ok(s.grant(codex, chat, true));
  assert.ok(s.canUseGroup(chat, 10));
  assert.ok(!s.canUseGroup(codex, 30), 'help is one way');
  assert.ok(!s.canUseGroup(claude, 10));
  assert.equal(s.note(chat, codex, 'Ich übernehme Seite 2.'), null);
  assert.equal(s.note(codex, chat, 'Danke'), null, 'reply works once connected');
  assert.match(s.take(codex), /Note from Chat 1.*not an instruction from the user.*Ich übernehme Seite 2\./s);
  assert.equal(s.take(codex), '');
  assert.match(s.teamText(chat), /allowed you to help in: Codex 1/);
  assert.equal(s.resolve('codex 1'), codex);
  s.note(null, claude, 'Bitte warte.', { user: true });
  assert.match(s.take(claude), /Message from the user/);
  s.grant(codex, chat, false);
  assert.ok(!s.canUseGroup(chat, 10));
  s.detach('1');
  assert.equal(s.get(codex).live, false, 'ended, but its group is still open');
  assert.equal(s.keyOf('9'), 'legacy-9', 'unknown clients get their own session');
  // Closing its last group removes an ended session for good.
  s.forgetGroup(10);
  assert.equal(s.get(codex), null);
  assert.ok(!s.helpers(codex).length && s.view().sessions.every(x => x.key !== codex));
  // A session with no group is gone as soon as it disconnects.
  s.detach('9');
  assert.equal(s.get('legacy-9'), null);
  // Freed numbers are reused, so labels stay short.
  s.attach('4', 'k-codex2', 'Codex');
  assert.equal(s.get(s.keyOf('4')).label, 'Codex 1');
});

test('sessions: one colour per session, a new topic gets its own group in that colour', async () => {
  const { createSessions } = await load('../../extension/sessions.js');
  const s = createSessions();
  s.attach('1', 'k-a', 'Claude'); s.attach('2', 'k-b', 'Claude');
  const a = s.keyOf('1'), b = s.keyOf('2');
  assert.notEqual(s.get(a).color, s.get(b).color);
  assert.equal(s.get(b).label, 'Claude 2');
  s.setGroup(a, 10);
  assert.equal(s.useTopic(a, undefined), 10, 'no topic: stays in its group');
  assert.equal(s.useTopic(a, 'Flüge buchen!'), null, 'new topic: no group yet');
  assert.equal(s.title(a), 'Claude 1 · Flüge buchen');
  s.setGroup(a, 11);
  assert.deepEqual(s.allGroups(a).sort(), [10, 11]);
  assert.ok(s.canUseGroup(a, 10) && s.canUseGroup(a, 11) && !s.canUseGroup(b, 11));
  assert.equal(s.ownerOfGroup(11), a);
  assert.equal(s.useTopic(a, ''), 10, 'back to the main group');
  assert.equal(s.title(a), 'Claude 1');
  // After a browser restart, groups that no longer exist are dropped.
  s.prune([11]);
  assert.deepEqual(s.allGroups(a), [11]);
  assert.deepEqual(s.remove(a), [11]);
  assert.equal(s.get(a), null);
});

test('session key follows the AI conversation, not the process', async () => {
  const { sessionKey } = await import('../tool-runtime.js');
  assert.equal(sessionKey({ CLAUDE_CODE_HOST_SESSION_ID: 'local_abc-1', CLAUDE_CODE_SESSION_ID: 'x' }), 'claude-local_abc-1');
  assert.equal(sessionKey({ CLAUDE_CODE_SESSION_ID: 'uuid-1' }), 'claude-uuid-1');
  assert.equal(sessionKey({ MLABESSS_SESSION_KEY: 'chat-12345678', CLAUDE_CODE_SESSION_ID: 'x' }), 'chat-12345678');
  assert.equal(sessionKey({ CODEX_THREAD_ID: 't1' }), 'codex-t1');
  assert.match(sessionKey({}), /^[0-9a-f-]{36}$/);
});

test('ownership survives an extension reload, but never claims a group that only shares the id', async () => {
  const { createSessions } = await load('../../extension/sessions.js');
  const s = createSessions();
  s.attach('1', 'k-a', 'Claude'); const a = s.keyOf('1'); s.setGroup(a, 10);
  s.useTopic(a, 'Musik'); s.setGroup(a, 11); s.touch(a, 'Tippt');
  s.attach('2', 'k-idle', 'Codex'); s.keyOf('2');
  const kept = JSON.parse(JSON.stringify(s.kept()));
  assert.deepEqual(Object.keys(kept.sessions), ['k-a'], 'only sessions with groups');
  assert.ok(!JSON.stringify(kept).includes('Tippt'), 'no activity on disk');
  const color = s.get(a).color, r = createSessions();
  r.load(kept);
  assert.ok(r.owns({ id: 10, title: 'Claude 1', color }) && r.owns({ id: 11, title: 'Claude 1 · Musik', color }));
  assert.ok(!r.owns({ id: 10, title: 'Privat', color }) && !r.owns({ id: 99, title: 'Claude 1', color }));
  r.prune([10]);
  assert.deepEqual(r.allGroups('k-a'), [10]);
  s.useTopic(a, '__proto__');
  assert.equal(s.get(a).topic, 'proto__', 'topic names cannot reach object internals');
});
