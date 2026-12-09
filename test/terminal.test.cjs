const test = require('node:test');
const assert = require('node:assert/strict');
const {VerificationTerminal} = require('../out/terminal');
const {buildReport} = require('../out/report');
const spec = require('../examples/range.js.contract.json');
function result(id,version,wrong) {
  const rows = spec.cases.map(({input,expected},i)=>({input,actual:wrong.includes(i)?!expected:expected}));
  return buildReport({spec,runId:id,version,origin:'buffer',result:{
    state:wrong.length?'fail':'pass',rows,policy:{mode:'advise',decision:'advisory'}
  }});
}
test('pin recovery, simultaneous failures, history limits and stale runs',()=>{
  const actions = [];
  const t = new VerificationTerminal({},(...args)=>actions.push(args));
  t.begin('first',1);
  t.finish(result('first',1,[4]));
  t.input('p');
  t.begin('second',2);
  t.input('r');
  t.finish(result('first',1,[]));
  assert.equal(t.report,undefined);
  t.finish(result('second',2,[1]));
  assert.match(t.lines().join('\n'),/fail 5\/5.*c2.*fail.*c5.*복구/s);
  t.input('h');
  t.input('\r');
  t.input('r\r');
  assert.deepEqual(actions,[]);
  t.input('\x1b');
  t.input('\r');
  assert.deepEqual(actions,[['jump','second']]);
  for (let i=0;i<1000;i++) {
    const id = 'run'+i;
    t.begin(id,2);
    t.finish(result('stale',2,[1]));
    t.finish(result(id,2,[]));
    t.finish(result(id,2,[1]));
    assert.equal(t.report.state,'pass');
    assert.equal(t.report.runId,id);
  }
  assert.equal(t.history.length,20);
  t.reset();
  assert.equal(t.history.length,0);
  assert.equal(t.pinned,null);
});
test('reopening a view only reads state and disposes its emitter',()=>{
  let live=0,view,screen;
  const api = {
    EventEmitter:class {
      constructor(){live++;}
      fire(s){screen=s;}
      dispose(){live--;}
    },
    window:{createTerminal({pty}){view=pty;return {show:pty.open,dispose:pty.close};}}
  };
  const t = new VerificationTerminal(api,()=>assert.fail('unexpected action'));
  t.begin('initial',1);
  t.finish(result('initial',1,[4]));
  for (let i=0;i<100;i++) {
    t.open();
    assert.match(screen,/c5/);
    assert.equal(live,1);
    const old = view;
    view.close();
    old.handleInput('r');
    assert.equal(live,0);
  }
  assert.equal(t.history.length,1);
});
test('all 15 interleavings publish only the latest requested run at each prefix',()=>{
  let schedules=0;
  function visit(events) {
    if (events.length<6) {
      for (let i=0;i<6;i++) {
        if (events.includes(i)) continue;
        if (i && !events.includes(i<3?i-1:i-3)) continue;
        visit([...events,i]);
      }
      return;
    }
    schedules++;
    const terminal = new VerificationTerminal({},()=>assert.fail());
    const seen = [];
    for (const event of events) {
      seen.push(event);
      const id=event%3;
      const version=id===0?1:2;
      if (event<3) terminal.begin('id'+id,version);
      else terminal.finish(result('id'+id,version,[]));
      const newest = Math.max(...seen.filter(value=>value<3));
      const expected = seen.includes(newest+3) ? 'id'+newest : undefined;
      assert.equal(terminal.report?.runId,expected);
    }
  }
  visit([]);
  assert.equal(schedules,15);
});
