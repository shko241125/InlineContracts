// Only locally generated identifiers and constrained report fields reach the PTY.
class VerificationTerminal {
  api:any;
  action:Function;
  screen:any;
  active:string|null = null;
  report:any;
  phase = '검증 시작 명령으로 세션을 여세요.';
  history:string[] = [];
  pinned:string|null = null;
  selected = 0;
  showHistory = false;
  showHelp = false;
  constructor(api:any,action:Function) {
    this.api = api;
    this.action = action;
  }
  reset() {
    this.active = null;
    this.report = undefined;
    this.history = [];
    this.pinned = null;
    this.showHistory = false;
    this.showHelp = false;
    this.phase = '검증 시작 명령으로 세션을 여세요.';
    this.draw();
  }
  begin(id:string,version:number) {
    this.active = id;
    this.report = undefined;
    this.phase = '버퍼 v'+version+' · 검사 대기';
    this.showHistory = false;
    this.showHelp = false;
    this.draw();
  }
  progress(id:string,phase:string) {
    if (this.active !== id || this.report) return;
    this.phase = phase;
    this.draw();
  }
  finish(report:any) {
    if (!this.active || this.active !== report.runId || this.report) return;
    this.report = report;
    this.selected = Math.max(0,report.rows.findIndex((r:any)=>r.caseId===report.focus?.caseId));
    this.history.unshift('v'+report.version+' '+report.runId.slice(0,8)+' '+report.state+
      ' '+report.observed+'/'+report.total);
    this.history.length = Math.min(this.history.length,20);
    this.draw();
  }
  lines() {
    const r = this.report;
    if (this.showHelp) return ['↑ ↓ 사례 선택 · Enter 코드 이동 · P 실패 고정/해제',
      'R 재검사 요청 · H 기록 · Esc 돌아가기'];
    if (this.showHistory) return ['과거 실행 · 읽기 전용 · Esc 돌아가기',...this.history];
    if (!r) return [this.phase];
    const lines = ['BUFFER v'+r.version+' · '+r.runId.slice(0,8)+' · '+r.policy.mode,
      'Native '+(r.native ?? '-')+' | '+r.state+' '+r.observed+'/'+r.total+' | '+r.policy.decision];
    if (r.baseline) lines.push('세션 기준 v'+r.baseline.ref);
    for (const [i,row] of r.rows.entries()) {
      const pin = row.caseId === this.pinned;
      const recovery = row.actual===null ? '미확인' : row.actual===row.expected ? '복구' : '실패';
      lines.push((i===this.selected?'> ':'  ')+row.caseId+'  기대 '+row.expected+
        '  실제 '+(row.actual ?? '-')+'  '+row.status+(pin?'  [고정 · '+recovery+']':''));
    }
    if (r.total && r.line===null) lines.push('계약 위치 미상');
    lines.push('Enter 이동 · P 고정 · R 재검사 요청 · H 기록 · ? 도움말');
    return lines;
  }
  draw() {
    const view = this.screen;
    if (!view?.ready) return;
    const lines = this.lines().map(line=>line.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'?'));
    view.write.fire('\x1b[2J\x1b[H'+lines.join('\r\n'));
  }
  input(key:string) {
    if (key==='\x1b') {
      this.showHistory = this.showHelp = false;
    } else if (key==='h' || key==='H') {
      this.showHelp = false;
      this.showHistory = !this.showHistory;
    } else if (key==='?') {
      this.showHelp = !this.showHelp;
    } else if (this.report && !this.showHelp && !this.showHistory) {
      const rows = this.report.rows;
      const row = rows[this.selected];
      if (key==='\x1b[A') this.selected = Math.max(0,this.selected-1);
      else if (key==='\x1b[B' && rows.length) this.selected = Math.min(rows.length-1,this.selected+1);
      else if ((key==='p' || key==='P') && row) {
        if (this.pinned===row.caseId) this.pinned = null;
        else if (row.actual!==null && row.actual!==row.expected) this.pinned = row.caseId;
      } else if (key==='\r' || key==='r' || key==='R') {
        return this.action(key==='\r'?'jump':'rerun',this.active);
      }
    }
    this.draw();
  }
  open() {
    if (!this.screen) {
      const write = new this.api.EventEmitter();
      const view:any = {write,ready:false};
      const pty = {
        onDidWrite:write.event,
        open:()=>{view.ready=true;this.draw();},
        close:()=>{
          if (this.screen===view) this.screen=undefined;
          write.dispose();
        },
        setDimensions:()=>this.draw(),
        handleInput:(key:string)=>{if (this.screen===view) this.input(key);}
      };
      this.screen = view;
      view.terminal = this.api.window.createTerminal({name:'Inline Contracts',pty});
    }
    this.screen.terminal.show();
  }
  dispose() {
    this.screen?.terminal.dispose();
  }
}
module.exports = {VerificationTerminal};
