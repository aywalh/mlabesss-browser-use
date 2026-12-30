import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVisualFeedback } from '../../extension/visual-feedback.js';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('overlay never subscribes to the user mouse or pointer events',()=>{
  const registered=[];
  const source=readFileSync(new URL('../../extension/activity-overlay.js',import.meta.url),'utf8');
  const record=name=>registered.push(name);
  runInNewContext(source,{
    chrome:{storage:{local:{get:async()=>({})},onChanged:{addListener(){}}},runtime:{onMessage:{addListener(){}}}},
    addEventListener:record,document:{addEventListener:record}
  });
  assert.equal(registered.some(name=>/mouse|pointer|touch/i.test(name)),false);
});

function harness(overrides={}) {
  const messages=[],timers=new Set();
  const feedback=createVisualFeedback({
    send:async(tabId,msg)=>messages.push({tabId,...msg}),
    inject:async()=>{},
    interval:fn=>{timers.add(fn);return fn;},cancel:fn=>timers.delete(fn),...overrides
  });
  return {feedback,messages,timers};
}
test('indicator survives tool completion and thinking pauses until the work session releases it',async()=>{
  const {feedback,messages,timers}=harness();
  await feedback.begin(7,'one');await feedback.begin(7,'one');await feedback.begin(8,'two');
  assert.equal(timers.size,2);
  await feedback.end(7);
  assert.equal(messages.filter(m=>!m.active&&m.kind==='activity').length,0);
  await feedback.end(7);
  assert.equal(messages.at(-1).tabId,7);assert.equal(messages.at(-1).active,true);
  assert.equal(timers.size,2);
  await feedback.release(7,'one');assert.equal(messages.at(-1).kind,'hide');assert.equal(timers.size,1);
  feedback.forget(8);assert.equal(timers.size,0);
});
test('pointer feedback forwards only finite real event coordinates',async()=>{
  const {feedback,messages}=harness();
  feedback.pointer(7,{type:'mouseMoved',x:120,y:45});
  feedback.pointer(7,{type:'mousePressed',x:120,y:45});
  feedback.pointer(7,{type:'mouseMoved',x:NaN,y:45});
  await Promise.resolve();
  assert.equal(messages.length,2);
  assert.deepEqual(messages[1],{tabId:7,type:'bridge_visual',kind:'pointer',x:120,y:45,phase:'mousePressed'});
});
test('missing content script is injected once for concurrent feedback; protected pages do not fail tools',async()=>{
  let injected=false,attempts=0;
  const {feedback}=harness({send:async()=>{if(!injected)throw Error('No receiver');},inject:async()=>{attempts++;injected=true;}});
  await Promise.all([feedback.begin(7),feedback.begin(7)]);
  assert.equal(attempts,1);
  await feedback.end(7);await feedback.end(7);
  await feedback.release(7);
  const blocked=harness({send:async()=>{throw Error('Blocked');},inject:async()=>{throw Error('Protected URL');}});
  await blocked.feedback.begin(9);await blocked.feedback.end(9);
  await blocked.feedback.release(9);
  assert.equal(blocked.timers.size,0);
});
test('work-session heartbeat continues between actions, restores the pointer after navigation and stops on disconnect',async()=>{
  const {feedback,messages,timers}=harness();
  await feedback.begin(7);
  for(const timer of timers)timer();
  await Promise.resolve();
  assert.equal(messages.length,2);assert.equal(messages.at(-1).active,true);
  feedback.pointer(7,{x:14,y:25,type:'mouseMoved'});
  await feedback.end(7);assert.equal(timers.size,1);
  await feedback.restore(7);assert.deepEqual(messages.at(-1).point,{x:14,y:25});
  feedback.clear();assert.equal(timers.size,0);assert.equal(messages.at(-1).kind,'hide');
});
test('one client disconnecting cannot hide another client working on the same tab',async()=>{
  const {feedback,messages,timers}=harness();
  await feedback.begin(7,'one');await feedback.end(7);
  await feedback.begin(7,'two');await feedback.end(7);
  await feedback.releaseOwner('one');assert.equal(timers.size,1);assert.notEqual(messages.at(-1).kind,'hide');
  await feedback.releaseOwner('two');assert.equal(timers.size,0);assert.equal(messages.at(-1).kind,'hide');
});
test('release during an in-flight action waits for that action to finish',async()=>{
  const {feedback,messages,timers}=harness();
  await feedback.begin(7,'one');await feedback.releaseOwner('one');assert.equal(timers.size,1);
  await feedback.end(7);assert.equal(timers.size,0);assert.equal(messages.at(-1).kind,'hide');
});
