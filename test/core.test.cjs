const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {contract, anchorLine, evaluate} = require('../out/core');
const {verify,builtins} = require('../out/runner');
for (const [file,id] of [['range.js','node'],['range.awk','awk']]) {
  test('unsaved regression and clean original '+id, async () => {
    const location = 'examples/'+file;
    const text = await fs.readFile(location,'utf8'), spec = JSON.parse(await fs.readFile(location+'.contract.json'));
    const check = source => verify(source,spec,builtins[id],new AbortController().signal);
    assert.equal((await check(text)).state,'pass');
    const broken = await check(text.replace('< 10','<= 10'));
    assert.equal(broken.state,'fail');
    assert.deepEqual(broken.rows.filter(r=>!r.matches).map(r=>r.input),['10']);
    assert.equal(await fs.readFile(location,'utf8'),text);
  });
}
test('ambiguous anchor and invalid oracle',()=>{
  assert.equal(anchorLine('abc\nabc','abc'),-1);
  assert.throws(()=>contract({}));
  assert.throws(()=>evaluate('false\ntrue',true));
});
