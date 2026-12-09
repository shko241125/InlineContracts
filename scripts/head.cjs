const {execFileSync} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const {contract} = require('../out/core');
const {sameExpectations} = require('../out/evidence');

function readHead(file) {
  const absolute = path.resolve(file);
  const cwd = fs.realpathSync(path.dirname(absolute));
  const env = {...process.env,GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0'};
  for (const name of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR']) delete env[name];
  function git(...args) {
    return execFileSync('git',['--literal-pathspecs','-c','core.fsmonitor=false',...args],
      {cwd,env,timeout:3000,maxBuffer:300*1024,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  }
  if (!fs.lstatSync(absolute).isFile()) throw Error('일반 파일만 비교할 수 있습니다.');
  const sha = git('rev-parse','--verify','HEAD^{commit}').trim();
  const name = path.basename(absolute);
  function blob(entry) {
    const match = /^100(?:644|755) (?:blob )?([0-9a-f]+)(?: 0)?\t/.exec(entry);
    if (!match) throw Error('기준 파일 또는 계약이 없거나 일반 파일이 아닙니다.');
    return git('cat-file','blob',match[1]);
  }
  const original = key=>blob(git('ls-tree','-z',sha,'--',key));
  const source = original(name);
  const side = name+'.contract.json';
  const spec = contract(JSON.parse(original(side)));
  const staged = git('ls-files','--stage','-z','--',side);
  let indexStatus = 'missing';
  if (staged) {
    try {
      const indexSpec = contract(JSON.parse(blob(staged)));
      indexStatus = sameExpectations(spec,indexSpec) ? 'same' : 'changed';
    } catch { indexStatus = 'invalid'; }
  }
  return {source,spec,sha,indexStatus};
}
module.exports = {readHead};
