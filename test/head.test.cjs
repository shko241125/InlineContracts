const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync,spawnSync} = require('node:child_process');

test('fixed HEAD, staged-only changes, missing cases and static policy',t=>{
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'ic-head-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const git = (...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const file = path.join(cwd,'sub dir','range [1].js');
  fs.mkdirSync(path.dirname(file));
  const source = fs.readFileSync('examples/range.js','utf8');
  const spec = JSON.parse(fs.readFileSync('examples/range.js.contract.json','utf8'));
  const original = JSON.stringify(spec);
  fs.writeFileSync(file,source);
  const side = file+'.contract.json';
  fs.writeFileSync(side,original);
  const run = (code,mode='advise',...flags)=>{
    const p = spawnSync(process.execPath,['scripts/check.cjs',file,'--against-head','--report-v1',...flags],
      {encoding:'utf8',env:{...process.env,INLINE_CONTRACTS_MODE:mode}});
    assert.equal(p.status,code,p.stdout+p.stderr);
    assert.ok(!p.stdout.includes('range [1]') && !p.stdout.includes('"input"'));
    return JSON.parse(p.stdout);
  };
  git('init','-q');
  assert.equal(run(2).state,'unknown');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
  assert.equal(run(0).baseline.ref,git('rev-parse','HEAD'));
  spec.cases.at(-1).expected = true;
  fs.writeFileSync(side,JSON.stringify(spec));
  git('add','.');
  fs.writeFileSync(side,original);
  assert.equal(run(2).indexStatus,'changed');
  fs.writeFileSync(file,source.replace('< 10','<= 10'));
  fs.writeFileSync(side,JSON.stringify(spec));
  const failure = run(1);
  assert.equal(failure.focus.status,'regression');
  assert.equal(failure.focus.caseId,'c5');
  assert.equal(failure.contractStatus,'changed');
  assert.equal(run(2,'advise','--static').observed,0);
  assert.equal(run(2,'enforce','--static').state,'unknown');
  fs.unlinkSync(side);
  assert.equal(run(1).contractStatus,'missing');
});
