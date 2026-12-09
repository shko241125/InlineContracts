// Compare the same compiler arguments against the wrapper, with independent
// direct process invocation, alternating order and no changes to the sources.
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawnSync,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const {inspect,resolveProfile}=require('../out/inspect');
const {specFor}=require('../out/native');
const corpus=require('./corpus.cjs');

async function timed(invoke) {
  const start=performance.now(); const value=await invoke();
  return [value,performance.now()-start];
}
function percentiles(values) {
  values.sort((a,b)=>a-b);
  const p=q=>Number(values[Math.ceil(values.length*q)-1].toFixed(1));
  return {p50_ms:p(.5),p95_ms:p(.95)};
}
async function compare(item,repeats) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'inline-control-'));
  try {
    const tool=specFor(item.id,item.file,dir,false);
    const ver=spawnSync(tool.program,item.id==='java'?['-m','jdk.compiler/com.sun.tools.javac.Main','-version']:['--version'],{encoding:'utf8',timeout:5000});
    if(ver.error||ver.status!==0) return {id:item.id,availability:'unavailable',detail:ver.error?.code||ver.stderr?.trim()};
    const profile=resolveProfile(item.id);
    const check=(src,contract=null)=>inspect(src,item.file,contract,profile,new AbortController().signal);
    const direct=async()=>{
      try{await exec(tool.program,tool.args,{cwd:dir,env:{PATH:process.env.PATH,LANG:'C',HOME:dir,TMPDIR:dir,...tool.env},timeout:10000});return 0;}
      catch(e){if(typeof e.code!=='number')throw e;return e.code;}
    };
    const src=await fs.readFile(path.join('examples',item.file),'utf8');
    const profileRow={id:item.id,availability:'measured',version:(ver.stdout||ver.stderr).split('\n')[0],cases:[]};
    for(const [label,source] of [['clean',src],['native-error',item.bad],...(item.acceptedGap?[['runtime-only-gap',item.acceptedGap]]:[])]) {
      await fs.writeFile(tool.file,source);
      const native=[], wrapped=[];
      let result,exit,agree=true;
      for(let i=-1;i<repeats;i++) {
        let a,b;
        if(i%2===0){a=await timed(direct);b=await timed(()=>check(source));}
        else{b=await timed(()=>check(source));a=await timed(direct);}
        [exit]=a;[result]=b;
        const oracle=label==='native-error'?'rejected':'checked';
        agree &&= result.state===oracle && result.native?.code===exit && (exit!==0)===(oracle==='rejected');
        if(i>=0){native.push(a[1]);wrapped.push(b[1]);}
      }
      const diagnostics=result.native?.diagnostics||[];
      const located=label!=='native-error'||diagnostics.some(d=>d.line===item.line&&(!item.rule||d.code===item.rule));
      profileRow.cases.push({label,directExit:exit,wrapped:result.state,agree,located,diagnostics,
        direct:percentiles(native),wrapper:percentiles(wrapped)});
      if(!agree||!located)process.exitCode=1;
    }
    if(item.id!=='typescript') {
      const spec=JSON.parse(await fs.readFile(path.join('examples',item.file+'.contract.json')));
      const changed=src.replace('< 10','<= 10');
      const nativeFile=specFor(item.id,item.file,dir,true);
      await fs.writeFile(nativeFile.file,changed);
      const raw=spawnSync(nativeFile.program,nativeFile.args,{cwd:dir,encoding:'utf8',timeout:10000,
        env:{PATH:process.env.PATH,LANG:'C',HOME:dir,TMPDIR:dir,...nativeFile.env}});
      const good=await check(src,spec),bad=await check(changed,spec);
      profileRow.boundary={nativeExit:raw.status,original:good.state,changed:bad.state,
        failingInputs:bad.rows.filter(r=>!r.matches).map(r=>r.input)};
      if(raw.status!==0||good.state!=='pass'||bad.state!=='fail'||profileRow.boundary.failingInputs.join()!=='10')process.exitCode=1;
    }
    return profileRow;
  }finally{await fs.rm(dir,{recursive:true,force:true});}
}
async function main() {
  const repeats=Number(process.argv[2]??10);
  if(!Number.isInteger(repeats)||repeats<2||repeats>100)throw Error('use 2–100 repetitions');
  const rows=[];
  for(const item of corpus)rows.push(await compare(item,repeats));
  if(process.argv.includes('--require-all')&&rows.some(r=>r.availability!=='measured'))process.exitCode=2;
  console.log(JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,repeats,rows},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
