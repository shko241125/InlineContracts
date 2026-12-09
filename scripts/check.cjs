const fs = require('node:fs/promises');
const {performance} = require('node:perf_hooks');
const {inspect,resolveProfile,defaultProfile} = require('../out/inspect');
async function main() {
  const [, , file, count='1'] = process.argv;
  const n=Number(count);
  if (!file || !Number.isInteger(n) || n<1 || n>100) throw Error('usage: node scripts/check.cjs FILE [1..100]');
  const text=await fs.readFile(file,'utf8');
  let spec=null;
  try { spec=JSON.parse(await fs.readFile(file+'.contract.json','utf8')); if(!spec) throw Error('잘못된 계약'); }
  catch(e) { if(e.code!=='ENOENT') throw e; }
  const profile=resolveProfile(spec?.profile??defaultProfile(file));
  profile.mode=process.env.INLINE_CONTRACTS_MODE;
  const timings=[]; let result;
  for(let i=0;i<n;i++){
    const start=performance.now();
    result=await inspect(text,file,spec,profile,new AbortController().signal);
    timings.push(Math.round(performance.now()-start));
  }
  timings.sort((a,b)=>a-b);
  console.log(JSON.stringify({result,samples:n,p50_ms:timings[Math.ceil(n*.5)-1],p95_ms:timings[Math.ceil(n*.95)-1]},null,2));
  process.exitCode=({pass:0,checked:0,rejected:1,fail:1,unknown:2})[result.state];
}
main().catch(e=>{console.error(e.message);process.exitCode=2;});
