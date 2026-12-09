const test=require('node:test'), assert=require('node:assert/strict');
const {verify,builtins}=require('../out/runner');
const {WorkQueue,Revision}=require('../out/session');
const s={profile:'node',anchor:'result',description:'boolean',cases:[{input:'a',expected:true}]};
const check=(text,spec=s,profile=builtins.node,signal=new AbortController().signal)=>verify(text,spec,profile,signal);
for(const [name,text,reason] of [
 ['invalid boolean','console.log(42)','boolean'],
 ['syntax error','(()','종료'],
 ['output flood',"console.log('x'.repeat(70000))",'출력'],
 ['timeout','setInterval(()=>{},5000)','시간'],
]) test(name,async()=>{const r=await check(text);assert.equal(r.state,'unknown');assert.match(r.reason,new RegExp(reason));});
test('missing executable is inconclusive',async()=>{
  const r=await check('',s,{...builtins.node,program:'/nonexistent/uxc-tool'});assert.equal(r.state,'unknown');
});
test('cancel active child and reap same process group',async()=>{
  const fs=require('node:fs/promises'), os=require('node:os'),path=require('node:path');
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'uxc-pid-'));
  const file=path.join(tmp,'pid'),ctrl=new AbortController();
  try{
    const promise=check("require('fs').writeFileSync(process.argv[2],String(process.pid));setInterval(()=>{},1000)",{...s,cases:[{input:file,expected:true}]},builtins.node,ctrl.signal);
    let pid;
    for(let i=0;i<100&&!pid;i++){await new Promise(r=>setTimeout(r,5));try{pid=Number(await fs.readFile(file));}catch{}}
    ctrl.abort();
    assert.equal((await promise).state,'unknown');assert.ok(pid);
    assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
  }finally{ctrl.abort();await fs.rm(tmp,{recursive:true,force:true});}
});
test('partial results retain confirmed violation',async()=>{
  const r=await check("console.log(process.argv[2]==='a'?'false':'oops')",{...s,cases:[...s.cases,{input:'b',expected:true}]});
  assert.equal(r.state,'fail');assert.equal(r.rows.length,1);assert.ok(r.reason);
});
test('case isolation and literal argument boundaries',async()=>{
  const input=' $HOME & {file} " {input}';
  const r=await check("const f=require('fs');console.log(!f.existsSync('mark') && process.argv.length===3);f.writeFileSync('mark','')",{...s,cases:[{input,expected:true},{input:'b',expected:true}]});
  assert.equal(r.state,'pass');
});
test('queued obsolete work never executes',async()=>{
  const q=new WorkQueue(), v=new Revision(), list=[];
  let finish;const block=new Promise(r=>finish=r);
  const first=q.run(v.controller.signal,async()=>{list.push('first');await block;});
  await Promise.resolve();
  const jobs=[];
  for(let i=0;i<20;i++){const signal=v.renew();jobs.push(q.run(signal,async()=>list.push(i)).catch(()=>{}));}
  finish();await Promise.all([first,...jobs]);assert.deepEqual(list,['first',19]);
});
