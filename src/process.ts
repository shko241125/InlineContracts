const {spawn} = require('node:child_process');
function runProcess(program:string, args:string[], dir:string, signal:AbortSignal, ms:number, env:Record<string,string> = {}):Promise<{code:number,stdout:string,stderr:string}> {
  signal.throwIfAborted();
  return new Promise((resolve,reject) => {
    const group = process.platform !== 'win32';
    const child = spawn(program,args,{cwd:dir, detached:group, shell:false,
      env:{PATH:process.env.PATH, LANG:'C', HOME:dir, TMPDIR:dir, ...env},stdio:['ignore','pipe','pipe']});
    let failure = '', bytes = 0;
    const stdout:Buffer[] = [], stderr:Buffer[] = [];
    function killGroup() {
      if (!child.pid) return;
      try { if (group) process.kill(-child.pid,'SIGKILL'); else child.kill('SIGKILL'); } catch {}
    }
    function stop(reason:string) {
      if (!failure) failure = reason;
      killGroup();
    }
    const cancel = () => stop('취소됨');
    const timer = setTimeout(() => stop('시간 제한 초과'),ms);
    signal.addEventListener('abort',cancel,{once:true});
    if (signal.aborted) cancel();
    for (const [stream,target] of [[child.stdout,stdout],[child.stderr,stderr]]) {
      stream.on('data', (chunk:Buffer) => {
        bytes += chunk.length;
        if (bytes > 65536) stop('출력 제한 초과');
        else target.push(chunk);
      });
    }
    child.once('error', (e:Error) => { failure = e.message; });
    child.once('close', (code:number|null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      killGroup();
      if (failure || code === null) reject(Error(failure || '프로세스가 신호로 종료되었습니다.'));
      else resolve({code,stdout:Buffer.concat(stdout).toString(),stderr:Buffer.concat(stderr).toString()});
    });
  });
}
module.exports = {runProcess};
