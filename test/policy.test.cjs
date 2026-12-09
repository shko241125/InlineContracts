const test=require('node:test'),assert=require('node:assert/strict');
const {inspect,resolveProfile}=require('../out/inspect');
const spec={profile:'node',anchor:'print',description:'true',cases:[{input:'x',expected:true}]};
const check=(mode,source,s=spec,p=resolveProfile('node'))=>inspect(source,'a.js',s,{...p,mode},new AbortController().signal);
for(const mode of ['observe','advise'])test(mode+' records policy and runs cases',async()=>{
 const r=await check(mode,'console.log(true)');assert.equal(r.state,'pass');assert.equal(r.policy.mode,mode);
});
test('restrict preserves static diagnostics and holds contracts',async()=>{
 const r=await check('restrict','process.exit(23)');
 assert.equal(r.state,'unknown');assert.equal(r.native.state,'accepted');assert.equal(r.rows.length,0);
 assert.equal((await check('restrict','let = ;')).state,'rejected');
 assert.equal((await check('restrict','process.exit(23)',null)).state,'checked');
});
test('legacy, unsupported isolation and invalid policy fail closed',async()=>{
 for(const mode of ['restrict','enforce','invalid']){
 const r=await check(mode,'',spec,{legacy:{program:'/does-not-exist',args:['{file}'],suffix:'.x'}});
 assert.equal(r.policy.decision,'held');assert.equal(r.state,'unknown');assert.doesNotMatch(r.reason,/ENOENT/);
 }
 assert.equal((await check('enforce','let = ;',null)).native,undefined);
});
