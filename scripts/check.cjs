const fs = require('node:fs/promises');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {inspect,resolveProfile,defaultProfile} = require('../out/inspect');
const {readHead} = require('./head.cjs');
const {buildReport} = require('../out/report');
const {contract,anchorLine} = require('../out/core');
const {compareCases,sameExpectations} = require('../out/evidence');

async function readSpec(file) {
  try {
    return contract(JSON.parse(await fs.readFile(file+'.contract.json','utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

let compact = false;
async function main() {
  const [file,...args] = process.argv.slice(2);
  let baseline, againstHead = false, staticOnly = false, count;
  for (let i=0; i<args.length; i++) {
    const arg = args[i];
    if (arg === '--report-v1') compact = true;
    else if (arg === '--static') staticOnly = true;
    else if (arg === '--against-head') againstHead = true;
    else if (arg === '--baseline' && !baseline && args[i+1] && !args[i+1].startsWith('--')) baseline = args[++i];
    else if (count === undefined) count = Number(arg);
    else throw Error('잘못된 인자');
  }
  const n = count ?? 1;
  const comparing = againstHead || !!baseline;
  if (!file || (againstHead && baseline) || (comparing && count !== undefined) ||
      !Number.isInteger(n) || n < 1 || n > 100 || (compact && n !== 1)) {
    throw Error('usage: node scripts/check.cjs FILE [1..100 | --baseline FILE | --against-head] [--static] [--report-v1]');
  }
  let mode = process.env.INLINE_CONTRACTS_MODE ?? 'advise';
  if (staticOnly && ['advise','observe'].includes(mode)) mode = 'restrict';
  if (againstHead && !['advise','observe','restrict'].includes(mode)) {
    throw Error('실행 정책으로 Git 비교 보류');
  }
  const head = againstHead ? readHead(file) : null;
  const text = await fs.readFile(file,'utf8');
  const current = await readSpec(file);
  const spec = head ? head.spec : baseline ? await readSpec(baseline) : current;
  if (comparing && !spec) throw Error('기준 파일의 계약이 필요합니다.');
  if (baseline && (path.extname(file) !== path.extname(baseline) ||
      await fs.realpath(file) === await fs.realpath(baseline))) {
    throw Error('같은 확장자의 독립된 기준 파일이 필요합니다.');
  }
  const profile = resolveProfile(spec?.profile ?? defaultProfile(file));
  profile.mode = mode;
  const signal = new AbortController().signal;
  // Use the target filename on both sides, including for Java class names.
  const before = comparing ? await inspect(head?.source ?? await fs.readFile(baseline,'utf8'),file,spec,profile,signal) : null;
  const timings = [];
  let result;
  for (let i=0; i<n; i++) {
    const start = performance.now();
    result = await inspect(text,file,spec,profile,signal);
    timings.push(Math.round(performance.now()-start));
  }
  timings.sort((a,b)=>a-b);
  const report = {result,samples:n,p50_ms:timings[Math.ceil(n*.5)-1],p95_ms:timings[Math.ceil(n*.95)-1]};
  process.exitCode = ({pass:0,checked:0,rejected:1,fail:1,unknown:2})[result.state];
  if (before) {
    const comparison = compareCases(spec,before.rows,result.rows);
    const contractStatus = !current ? 'missing' : sameExpectations(spec,current) ? 'same' : 'changed';
    report.comparison = {baseline:head?.sha ?? baseline,indexStatus:head?.indexStatus,baselineState:before.state,baselineReason:before.reason,
      contractStatus,...comparison};
    if (process.exitCode === 0 && (contractStatus !== 'same' || (head && head.indexStatus !== 'same') || comparison.counts.unverified)) {
      process.exitCode = 2;
    }
  }
  if (compact) {
    const line = spec ? anchorLine(text,spec.anchor) : -1;
    const base = before ? {kind:head?'head':'explicit',ref:head?.sha ?? null,state:before.state,rows:before.rows} : null;
    const summary = buildReport({spec,result,baseline:base,origin:'disk',line:line<0?null:line+1,
      contractStatus:report.comparison?.contractStatus,indexStatus:head?.indexStatus,exitCode:process.exitCode});
    console.log(JSON.stringify(summary));
  } else console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{
  if (compact || process.argv.slice(3).includes('--report-v1')) {
    console.log(JSON.stringify({schema:'inline-contracts/report/1',origin:'disk',state:'unknown',
      error:'check-unavailable',exitCode:2}));
  } else console.error(error.message);
  process.exitCode=2;
});
