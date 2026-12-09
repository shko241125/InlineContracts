const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path');
const {verify,runCases,builtins}=require('./runner');
const {contract}=require('./core');
const {runProcess}=require('./process');
const {specFor,checkNative,extensions,programs}=require('./native');
function defaultProfile(file:string) { return extensions[path.extname(file)]??null; }
function resolveProfile(id:string,custom?:Record<string,any>) {
  if (custom&&Object.hasOwn(custom,id)) return {legacy:require('./runner').validateProfile(custom[id])};
  if (Object.hasOwn(programs,id)) return {native:id};
  if (Object.hasOwn(builtins,id)) return {legacy:builtins[id]};
  throw Error('지원하지 않는 profile: '+id);
}
async function inspectLocal(text:string,filename:string,spec:any,profile:any,signal:AbortSignal,onNative?:(e:any)=>void) {
  let dir:string|undefined, native:any;
  try {
    signal.throwIfAborted();
    if(spec) contract(spec);
    if (Buffer.byteLength(text)>256*1024) throw Error('단일 파일 256 KiB 초과');
    if (profile.legacy) {
      if (!spec) throw Error('사용자 profile에 계약이 필요합니다.');
      return await verify(text,spec,profile.legacy,signal);
    }
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'inline-native-'));
    const tool=specFor(profile.native,filename,dir,Boolean(spec));
    await fs.writeFile(tool.file,text);
    native=await checkNative(profile.native,tool,dir,signal,text);
    signal.throwIfAborted();
    onNative?.(native);
    if (native.state!=='accepted') return {state:native.state==='rejected'?'rejected':'unknown',rows:[],native,reason:native.output};
    if (!spec) return {state:'checked',rows:[],native};
    if (!tool.run) throw Error('이 profile은 정적 검사만 지원합니다. 등록 계약 미실행');
    const [program,...args]=tool.run;
    return {...await runCases(spec,dir,signal,async(input:string,cwd:string,ms:number)=>{
      const r=await runProcess(program,args.map((a:string)=>a==='{input}'?input:a),cwd,signal,ms);
      if(r.code!==0) throw Error('종료 '+r.code+' '+r.stderr.slice(0,240));
      return r.stdout;
    }),native};
  } catch(e) {return {state:'unknown',rows:[],native,reason:String(e)};}
  finally {if(dir) await fs.rm(dir,{recursive:true,force:true});}
}
// This gate governs this verifier's local invocation only. It does not
// certify arbitrary compiler frontends as sandboxes.
async function inspect(text:string,filename:string,spec:any,profile:any,signal:AbortSignal,onNative?:(e:any)=>void) {
  const mode=profile.mode===undefined?'advise':profile.mode;
  const policy={rule:'local-runner-isolation',mode,boundary:'local-user',decision:'allow'};
  const incomplete=(reason:string)=>({state:'unknown',rows:[],reason,policy:{...policy,decision:'held'}});
  if(!['observe','advise','restrict','enforce'].includes(mode)) return incomplete('알 수 없는 실행 정책');
  if(mode==='enforce') return incomplete('검증된 OS 격리 provider가 필요합니다. 로컬 도구 호출 보류');
  if(mode==='restrict' && profile.legacy) return incomplete('사용자 정의·legacy 실행 보류');
  if(mode==='restrict' && spec) {
    const result=await inspectLocal(text,filename,null,profile,signal,onNative);
    return {...result,state:result.state==='checked'?'unknown':result.state,
      reason:[result.reason,'정적 검사만 허용 · 등록 계약 미실행'].filter(Boolean).join(' · '),
      policy:{...policy,decision:'contract-held'}};
  }
  const result=await inspectLocal(text,filename,spec,profile,signal,onNative);
  return {...result,policy:{...policy,decision:mode==='advise'?'advisory':'allow'}};
}
module.exports={inspect,defaultProfile,resolveProfile};
