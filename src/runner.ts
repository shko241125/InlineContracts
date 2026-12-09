const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {runProcess} = require('./process');
const {performance} = require('node:perf_hooks');
const {evaluate, contract} = require('./core');

type Profile = {program:string, args:string[], suffix:string};
const builtins = {
  node:{program:'node', args:['{file}','{input}'], suffix:'.cjs'},
  awk:{program:'awk', args:['-v','n={input}','-f','{file}'], suffix:'.awk'}
};
function validateProfile(p:Profile) {
  if (!p || typeof p.program !== 'string' || !p.program || p.program.includes('\0') ||
    !Array.isArray(p.args) || !p.args.every(a => typeof a === 'string' && !a.includes('\0')) ||
    !p.args.some(a => a.includes('{file}')) || !/^\.[a-zA-Z0-9]{1,12}$/.test(p.suffix)) throw Error('실행 profile 형식 오류');
  return p;
}
function execute(p:Profile, file:string, input:string, dir:string, signal:AbortSignal, ms:number):Promise<string> {
  signal.throwIfAborted();
  const args = p.args.map(a => a.replace(/\{file\}|\{input\}/g, key => key === '{file}' ? file : input));
  return runProcess(p.program,args,dir,signal,ms).then((result:any)=>{
    if (result.code !== 0) throw Error('종료 '+result.code+' '+result.stderr.slice(0,240));
    return result.stdout;
  });
}

async function runCases(spec:any,dir:string,signal:AbortSignal,run:Function) {
  const rows=[];
  try {
    const until = performance.now()+2000;
    for (const c of spec.cases) {
      signal.throwIfAborted();
      const cwd = await fs.mkdtemp(path.join(dir,'case-'));
      const ms = Math.floor(Math.min(1000,until-performance.now()));
      if (ms < 1) throw Error('묶음 시간 제한 초과');
      const out = await run(c.input,cwd,ms);
      rows.push({...c,...evaluate(out,c.expected)});
    }
    return {state:rows.every(r=>r.matches)?'pass':'fail',rows};
  } catch(e) {
    return {state:rows.some(r=>!r.matches)?'fail':'unknown',rows,reason:String(e)};
  }
}
async function verify(text:string, spec:any, profile:Profile, signal:AbortSignal) {
  const rows = [];
  let dir:string|undefined;
  try {
    contract(spec);
    validateProfile(profile);
    if (Buffer.byteLength(text) > 256*1024) throw Error('단일 파일 256 KiB 초과');
    signal.throwIfAborted();
    dir = await fs.mkdtemp(path.join(os.tmpdir(),'inline-contracts-'));
    return await runCases(spec,dir,signal,async(input:string,cwd:string,ms:number)=>{
      const file=path.join(cwd,'buffer'+profile.suffix);
      await fs.writeFile(file,text);
      return execute(profile,file,input,cwd,signal,ms);
    });
  } catch(e) {return {state:'unknown',rows,reason:String(e)};
  } finally {
    if (dir) await fs.rm(dir,{recursive:true,force:true});
  }
}
module.exports = {builtins,validateProfile,verify,runCases};
