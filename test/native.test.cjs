const test=require('node:test'), assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {inspect,resolveProfile,defaultProfile}=require('../out/inspect');
const {specFor,parseDiagnostics,editorSpan}=require('../out/native');
const corpus=require('../scripts/corpus.cjs');

for (const item of corpus) {
  const spec=specFor(item.id,item.file,os.tmpdir(),false);
  const available=spawnSync(spec.program,item.id==='java'?['-m','jdk.compiler/com.sun.tools.javac.Main','-version']:['--version']).status===0;
  test('native location and valid source: '+item.id,{skip:available?false:'toolchain unavailable'},async()=>{
    const check=(text,policy)=>inspect(text,item.file,policy,resolveProfile(item.id),new AbortController().signal);
    const source=await fs.readFile(path.join('examples',item.file),'utf8');
    assert.equal((await check(source,null)).state,'checked');
    const broken=await check(item.bad,null);
    assert.equal(broken.state,'rejected');
    assert.ok(broken.native.diagnostics.some(d=>d.line===item.line&&(!item.rule||d.code===item.rule)));
    if(item.id==='typescript') return;
    const policy=JSON.parse(await fs.readFile(path.join('examples',item.file+'.contract.json')));
    assert.equal((await check(source,policy)).state,'pass');
    const regression=await check(source.replace('< 10','<= 10'),policy);
    assert.equal(regression.native.state,'accepted');
    assert.deepEqual(regression.rows.filter(r=>!r.matches).map(r=>r.input),['10']);
  });
}
test('rustc labels, child help, unicode UTF-8 offsets, and unrelated paths',()=>{
  const src='// 🦀\nlet n = value;', file='/tmp/probe.rs';
  const at=Buffer.from(src).indexOf('value');
  const span={file_name:file,line_start:2,byte_start:at,byte_end:at+5,label:'first use',is_primary:true};
  const base={level:'error',code:{code:'E0382'},message:'use after move',spans:[span],children:[{message:'borrow instead',level:'help',spans:[{...span,suggested_replacement:'&value',suggestion_applicability:'MaybeIncorrect'}]}]};
  const ds=parseDiagnostics('rust',file,'',JSON.stringify(base)+'\n'+JSON.stringify({...base,spans:[{...span,file_name:'/other/path.rs'}]}));
  assert.equal(ds.length,1);assert.equal(ds[0].code,'E0382');
  assert.deepEqual(editorSpan(src,ds[0].bytes),[src.indexOf('value'),src.indexOf('value')+5]);
  assert.ok(ds[0].notes.some(s=>s.includes('MaybeIncorrect')));
  assert.equal(editorSpan(src,{start:4,end:5}),null);
});
test('TypeScript code retains native diagnostic identity',()=>{
  const [d]=parseDiagnostics('typescript','/tmp/range.ts',"range.ts(2,3): error TS2322: Type 'string' is not assignable to type 'number'.",'');
  assert.equal(d.code,'TS2322');assert.equal(d.line,2);
});
test('C warning is reported without changing native acceptance',async()=>{
  const r=await inspect('void f(void){ int unused; }','x.c',null,resolveProfile('c'),new AbortController().signal);
  assert.equal(r.state,'checked');assert.ok(r.native.diagnostics.some(d=>d.code==='-Wunused-variable'));
});
test('static-only Python never invokes top-level code',async()=>{
  const r=await inspect("raise SystemExit(91)",'job.py',null,resolveProfile('python'),new AbortController().signal);
  assert.equal(r.state,'checked');assert.deepEqual(r.rows,[]);
});
test('unknown file and missing executable cannot pass',async()=>{
  assert.equal(defaultProfile('unknown.xyz'),null);
  const r=await inspect('','a.xyz',{profile:'tool',description:'case',anchor:'x',cases:[{input:'x',expected:true}]},
    resolveProfile('tool',{tool:{program:'/missing-tool',args:['{file}'],suffix:'.txt'}}),new AbortController().signal);
  assert.equal(r.state,'unknown');
});
test('workspace-only headers do not produce a standalone defect verdict',async()=>{
  const r=await inspect('#include "project_settings.h"','x.c',null,resolveProfile('c'),new AbortController().signal);
  assert.equal(r.state,'unknown');assert.notEqual(r.native.code,0);assert.equal(r.native.diagnostics[0].line,1);
});
test('publish static evidence before any fixture verdict',async()=>{
  const events=[];
  const policy={profile:'python',anchor:'print',description:'truth',cases:[{input:'x',expected:true}]};
  const r=await inspect('print("false")','job.py',policy,resolveProfile('python'),new AbortController().signal,
    native=>events.push(native.state));
  events.push(r.state);assert.deepEqual(events,['accepted','fail']);
});
test('GCC single identifier fix can be replayed and accepted',async()=>{
  const src='int f(int count) {\n  /* 한글 */ return counnt;\n}';
  const check=text=>inspect(text,'f.c',null,resolveProfile('c'),new AbortController().signal);
  const r=await check(src);
  const e=r.native.edit;
  assert.ok(e, r.native.output);
  assert.equal(src.slice(e.start,e.end),'counnt');assert.equal(e.replacement,'count');
  assert.equal((await check(src.slice(0,e.start)+e.replacement+src.slice(e.end))).state,'checked');
});
test('multi-edit and speculative Rust suggestions cannot be applied',()=>{
  const {singleCompilerEdit}=require('../out/suggest');
  const s={file_name:'f.rs',byte_start:0,byte_end:1,suggested_replacement:'x',suggestion_applicability:'MachineApplicable'};
  const parse=spans=>singleCompilerEdit('rust','f.rs','z',JSON.stringify({children:[{spans}]}));
  assert.deepEqual(parse([s]),{start:0,end:1,replacement:'x'});
  assert.equal(parse([s,s]),null);assert.equal(parse([{...s,suggestion_applicability:'MaybeIncorrect'}]),null);
});
