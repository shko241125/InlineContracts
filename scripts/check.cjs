const fs = require('node:fs/promises');
const path = require('node:path');
const {performance} = require('node:perf_hooks');
const {inspect,resolveProfile,defaultProfile} = require('../out/inspect');
const {contract} = require('../out/core');
const {compareCases,sameExpectations} = require('../out/evidence');

async function readSpec(file) {
  try {
    return contract(JSON.parse(await fs.readFile(file+'.contract.json','utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function main() {
  const [file, option, baseline, ...extra] = process.argv.slice(2);
  const comparing = option === '--baseline';
  const n = comparing ? 1 : Number(option ?? '1');
  if (!file || extra.length || (comparing ? !baseline : baseline !== undefined) ||
      !Number.isInteger(n) || n < 1 || n > 100) {
    throw Error('usage: node scripts/check.cjs FILE [1..100 | --baseline FILE]');
  }
  const text = await fs.readFile(file,'utf8');
  const current = await readSpec(file);
  const spec = comparing ? await readSpec(baseline) : current;
  if (comparing && !spec) throw Error('기준 파일의 계약이 필요합니다.');
  if (comparing && (path.extname(file) !== path.extname(baseline) ||
      await fs.realpath(file) === await fs.realpath(baseline))) {
    throw Error('같은 확장자의 독립된 기준 파일이 필요합니다.');
  }
  const profile = resolveProfile(spec?.profile ?? defaultProfile(file));
  profile.mode = process.env.INLINE_CONTRACTS_MODE;
  const signal = new AbortController().signal;
  // Use the target filename on both sides, including for Java class names.
  const before = comparing ? await inspect(await fs.readFile(baseline,'utf8'),file,spec,profile,signal) : null;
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
    report.comparison = {baseline,baselineState:before.state,baselineReason:before.reason,
      contractStatus,...comparison};
    if (process.exitCode === 0 && (contractStatus !== 'same' || comparison.counts.unverified)) {
      process.exitCode = 2;
    }
  }
  console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=2;});
