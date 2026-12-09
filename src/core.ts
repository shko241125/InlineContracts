type Case = {input:string, expected:boolean};
type Contract = {profile:string, anchor:string, description:string, cases:Case[]};

function contract(raw:Contract): Contract {
  if (!raw || ![raw.profile,raw.anchor,raw.description].every(x => typeof x === 'string' && x.trim() && x.length <= 1000)
      || /[\r\n]/.test(raw.anchor) || !Array.isArray(raw.cases) || raw.cases.length < 1 || raw.cases.length > 5)
    throw Error('profile, 단일 줄 anchor, description, 사례 1~5개가 필요합니다.');
  const seen = new Set();
  for (const c of raw.cases) {
    if (!c || typeof c.input !== 'string' || c.input.length > 256 || c.input.includes('\0') || typeof c.expected !== 'boolean' || seen.has(c.input))
      throw Error('사례에는 고유한 문자열 input과 boolean expected가 필요합니다.');
    seen.add(c.input);
  }
  return raw;
}
function anchorLine(text:string, anchor:string) {
  const lines = text.split(/\r?\n/);
  const matches = lines.flatMap((line,i) => line.includes(anchor) ? [i] : []);
  return matches.length === 1 ? matches[0] : -1;
}
function evaluate(output:string, expected:boolean) {
  const token = output.trim();
  if (token !== 'true' && token !== 'false') throw Error('stdout에 단일 boolean 값이 필요합니다.');
  const actual = token === 'true';
  return {actual, matches:actual === expected};
}
module.exports = {contract, anchorLine, evaluate};
