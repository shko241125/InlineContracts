const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compareCases,sameExpectations} = require('../out/evidence');
const spec = require('../examples/range.js.contract.json');

test('evidence is keyed by input and missing observations stay unknown',()=>{
  const before = spec.cases.map(({input},i)=>({input,actual:[false,false,false,true,false][i]}));
  const after = spec.cases.slice(0,4).map(({input},i)=>({input,actual:[true,false,true,true][i]}));
  const result = compareCases(spec,before.reverse(),after);
  assert.deepEqual(result.cases.map(c=>c.status),['regression','existing','fixed','unchanged','unverified']);
  assert.equal(result.cases[4].actual,null);
  assert.ok(sameExpectations(spec,{...spec,cases:[...spec.cases].reverse()}));
  assert.equal(sameExpectations(spec,{...spec,profile:'python'}),false);
});

test('CLI pins the original expectations even if code and contract change together',async t=>{
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'ic-evidence-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const base = path.join(dir,'base.js');
  const current = path.join(dir,'current.js');
  const source = await fs.readFile('examples/range.js','utf8');
  const changed = source.replace('< 10','<= 10');
  const side = current+'.contract.json';
  const run = (mode='advise')=>{
    const p = spawnSync(process.execPath,['scripts/check.cjs',current,'--baseline',base],
      {encoding:'utf8',env:{...process.env,INLINE_CONTRACTS_MODE:mode}});
    assert.ok(p.stdout,p.stderr);
    return {exit:p.status,...JSON.parse(p.stdout)};
  };
  await fs.writeFile(base,source);
  await fs.writeFile(base+'.contract.json',JSON.stringify(spec));
  await fs.writeFile(current,changed);
  const modified = structuredClone(spec);
  modified.cases.at(-1).expected = true;
  await fs.writeFile(side,JSON.stringify(modified));
  const bad = run();
  assert.equal(bad.exit,1);
  assert.equal(bad.comparison.contractStatus,'changed');
  assert.equal(bad.comparison.counts.regression,1);
  assert.equal(bad.comparison.cases.at(-1).input,'10');
  await fs.writeFile(current,source);
  assert.equal(run().exit,2);
  await fs.unlink(side);
  assert.equal(run().comparison.contractStatus,'missing');
  await fs.writeFile(side,JSON.stringify(spec));
  await fs.writeFile(base,changed);
  const fixed = run();
  assert.equal(fixed.exit,0);
  assert.equal(fixed.comparison.counts.fixed,1);
  for (const mode of ['restrict','enforce']) {
    const held = run(mode);
    assert.equal(held.exit,2);
    assert.equal(held.comparison.counts.unverified,5);
  }
  await fs.writeFile(base,'let = ;');
  const invalid = run();
  assert.equal(invalid.exit,2);
  assert.equal(invalid.comparison.baselineState,'rejected');
  await fs.writeFile(current,'let = ;');
  assert.equal(run().exit,1);
});
