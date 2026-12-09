// Both observations must come from the same pinned contract.
type Observation = {input:string, actual:boolean};
function compareCases(spec:any, before:Observation[], after:Observation[]) {
  const base = new Map(before.map(row => [row.input, row.actual]));
  const current = new Map(after.map(row => [row.input, row.actual]));
  const counts = {regression:0, existing:0, fixed:0, unchanged:0, unverified:0};
  const cases = spec.cases.map(({input,expected}:{input:string,expected:boolean}) => {
    const previous = base.get(input);
    const actual = current.get(input);
    let status:keyof typeof counts;
    if (previous === undefined || actual === undefined) status = 'unverified';
    else if (actual !== expected) status = previous === expected ? 'regression' : 'existing';
    else status = previous === expected ? 'unchanged' : 'fixed';
    counts[status]++;
    return {input, expected, previous:previous ?? null, actual:actual ?? null, status};
  });
  return {counts, cases};
}

function sameExpectations(base:any, current:any) {
  if (!current || base.profile !== current.profile || base.cases.length !== current.cases.length) return false;
  const expected = new Map(base.cases.map((c:any) => [c.input,c.expected]));
  return current.cases.every((c:any) => expected.get(c.input) === c.expected);
}
module.exports = {compareCases,sameExpectations};
