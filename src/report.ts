const {randomUUID} = require('node:crypto');
const {compareCases} = require('./evidence');

// Exports deliberately omit paths, raw inputs, compiler output and source.
function buildReport({spec,result,baseline,origin,version=null,runId=randomUUID(),line=null,
                      contractStatus='unchecked',indexStatus='unchecked',exitCode}:any) {
  const comparison = spec && baseline ? compareCases(spec,baseline.rows,result.rows) : null;
  const observed = new Map(result.rows.map((row:any)=>[row.input,row.actual]));
  const rows = (spec?.cases ?? []).map((item:any,index:number)=>{
    const actual = observed.get(item.input) ?? null;
    const previous = comparison?.cases[index]?.previous ?? null;
    const status = comparison?.cases[index]?.status ??
      (actual === null ? 'unverified' : actual === item.expected ? 'pass' : 'fail');
    return {caseId:'c'+(index+1),expected:item.expected,actual,previous,status};
  });
  const focus = rows.find((row:any)=>row.status==='regression') ??
    rows.find((row:any)=>row.actual!==null && row.actual!==row.expected) ?? null;
  return {
    schema:'inline-contracts/report/1',origin,version,runId,line,
    baseline:baseline ? {kind:baseline.kind,ref:baseline.ref,state:baseline.state} : null,
    state:result.state,native:result.native?.state ?? null,
    policy:{mode:result.policy.mode,decision:result.policy.decision},
    contractStatus,indexStatus,exitCode,observed:result.rows.length,total:rows.length,
    evidence:{tool:!!result.native,observed:result.rows.length>0,
      absent:rows.length>result.rows.length || result.state==='unknown'},
    rows,focus
  };
}
module.exports={buildReport};
