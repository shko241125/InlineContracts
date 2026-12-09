// Exercise the real extension/runner boundary; only VS Code UI and LM are fakes.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),Module=require('node:module');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){for(let i=0;i<250;i++){if(f())return;await wait(12);}assert.fail('timed out');}
test('editor lifecycle, stale fixes, trust and guarded model edits',async()=>{
  const root=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'uxc-editor-'));
  const file=path.join(root,'range.js'), saved=await fs.readFile('examples/range.js','utf8');
  await fs.writeFile(file,saved);
  await fs.copyFile('examples/range.js.contract.json',file+'.contract.json');
  let text=saved, diagnostics=[], actions, sends=0, edits=0, undoText, mutateDuringApply=false, badModel=false;
  const commands={}, listeners={}, log=[];
  const disposable={dispose(){}};
  const event=name=>fn=>{listeners[name]=fn;return disposable;};
  const uri=p=>({fsPath:p,scheme:'file',toString:()=>p});
  const lines=()=>text.split('\n');
  const doc={uri:uri(file),version:1,isClosed:false, getText:r=>r?text.slice(doc.offsetAt(r.start),doc.offsetAt(r.end)):text,
    lineAt:i=>({range:{start:{line:i,character:0},end:{line:i,character:lines()[i].length}}}),
    positionAt:offset=>{const prefix=text.slice(0,offset).split('\n');return {line:prefix.length-1,character:prefix.at(-1).length};},
    offsetAt:p=>lines().slice(0,p.line).reduce((a,l)=>a+l.length+1,0)+p.character};
  function change(t){text=t;doc.version++;listeners.change({document:doc,contentChanges:[{}]});}
  const ed={document:doc,selection:{isEmpty:true},edit:async(cb,opts)=>{
    assert.ok(opts.undoStopBefore && opts.undoStopAfter);
    cb({replace:(r,s)=>{undoText=text;edits++;change(text.slice(0,doc.offsetAt(r.start))+s+text.slice(doc.offsetAt(r.end)));}});return true;
  }};
  const status={...disposable,text:'',hide(){this.text='';},show(){}};
  let copied,pty,screen,revealed;
  const terminalApi = {
    EventEmitter:class {fire(value){screen=value;} dispose(){}},
    Selection:class {constructor(start,end){Object.assign(this,{start,end});}}
  };
  ed.revealRange=range=>{revealed=range.start.line;};
  const v={...terminalApi,env:{clipboard:{writeText:async value=>{copied=JSON.parse(value);}}},StatusBarAlignment:{Left:1},Range:class{constructor(start,end){Object.assign(this,{start,end});}},DiagnosticSeverity:{Error:0,Warning:1,Information:2},CodeActionKind:{QuickFix:'q'},
    Diagnostic:class{constructor(range,message,severity){Object.assign(this,{range,message,severity});}},CodeAction:class{constructor(title){this.title=title;}},
    CancellationTokenSource:class{token={};cancel(){}dispose(){}},LanguageModelChatMessage:{User:t=>t},
    RelativePattern:class{},Uri:{file:uri,parse:uri},
    lm:{selectChatModels:async()=>[{sendRequest:async()=>{sends++;return{text:[JSON.stringify({replacement:badModel?'  return false;':'  return n >= 0 && n < 10;'})]};}}]},
    window:{activeTextEditor:ed,
      createTerminal:options=>{pty=options.pty;return {show:pty.open,dispose:pty.close};},createStatusBarItem:()=>status,showTextDocument:async()=>ed,
      showInformationMessage:async(msg,opts,choice)=>{log.push(msg);if(choice==='적용'&&mutateDuringApply)change(text+'\n');return choice;},
      showWarningMessage:async(msg,opts,choice)=>{log.push(msg);return choice;}},
    workspace:{isTrusted:false,textDocuments:[doc],getWorkspaceFolder:()=>({}),getConfiguration:()=>({inspect:()=>({})}),
      registerTextDocumentContentProvider:()=>disposable,createFileSystemWatcher:()=>({...disposable,onDidChange(){},onDidDelete(){},onDidCreate(){}}),
      onDidChangeTextDocument:event('change'),onDidCloseTextDocument:event('close'),onDidChangeConfiguration:event('config')},
    commands:{registerCommand:(id,fn)=>{commands[id]=fn;return disposable;},executeCommand:async()=>{}},
    languages:{createDiagnosticCollection:()=>({...disposable,clear(){diagnostics=[];},set(u,d){diagnostics=d;}}),
      registerCodeActionsProvider:(sel,p)=>{actions=p;return disposable;}}};
  const orig=Module._load;
  try{Module._load=function(id,...rest){return id==='vscode'?v:orig.call(this,id,...rest);};require('../out/extension').activate({subscriptions:[]});}finally{Module._load=orig;}
  const cmd=(name,...args)=>commands['inlineContracts.'+name](...args);
  await cmd('start');assert.equal(status.text,'');
  v.workspace.isTrusted=true;
  try{
    await cmd('start');await until(()=>status.text.includes('통과'));
    change(text.replace('< 10','<= 10'));await until(()=>diagnostics.length);
    assert.match(diagnostics[0].message,/기대 false · 실제 true/);
    assert.equal(diagnostics[0].code,'contract-regression');
    assert.match(diagnostics[0].message,/신규 1/);
    await cmd('copyReport');
    assert.equal(copied.origin,'buffer');
    await cmd('terminal');
    assert.match(screen,/c5.*regression/);
    pty.handleInput('p');
    assert.match(screen,/고정/);
    pty.handleInput('\r');
    await until(()=>revealed===2);
    ed.selection={isEmpty:true};
    pty.handleInput('r');
    await until(()=>screen.includes('검사 대기') || screen.includes('검사 중'));
    await until(()=>diagnostics.length);
    await cmd('copyReport');
    assert.ok(screen.includes(copied.runId.slice(0,8)));
    assert.match(screen,/고정/);
    pty.close();
    assert.equal(copied.focus.caseId,'c5');
    assert.equal(copied.focus.status,'regression');
    assert.ok(!JSON.stringify(copied).includes('process.argv'));
    assert.ok(!('input' in copied.focus));
    const action=actions.provideCodeActions(doc,null,{diagnostics})[1];
    change(text+'\n');assert.equal(diagnostics.length,0);await cmd('fix',...action.command.arguments);assert.equal(sends,0);
    await until(()=>diagnostics.length);badModel=true;await cmd('fix');assert.equal(edits,0);
    badModel=false;mutateDuringApply=true;await cmd('fix');assert.equal(edits,0);
    mutateDuringApply=false;await until(()=>diagnostics.length);await cmd('fix');assert.equal(edits,1);
    await until(()=>status.text.includes('통과'));change(undoText);await until(()=>diagnostics.length);
    assert.equal(await fs.readFile(file,'utf8'),saved);
    change(saved.replace('>= 0','>= 0 && n !== 0'));
    await cmd('start');await until(()=>diagnostics.length);
    assert.equal(diagnostics[0].code,'contract-mismatch');
    change(text.replace('< 10','<= 10'));await until(()=>diagnostics.length);
    assert.match(diagnostics[0].message,/입력 "10".*신규 1 · 기존 1/);
    change(text.replace('>= 0','> 0'));await until(()=>status.text.includes('위치 불명'));
    assert.equal(diagnostics.length,0);
    assert.match(status.tooltip,/신규 1 · 기존 1/);
    change(saved);await until(()=>status.text.includes('해결 1'));
    listeners.close(doc);assert.equal(diagnostics.length,0);assert.equal(status.text,'');
    await fs.unlink(file+'.contract.json');
    await cmd('start');await until(()=>status.text.includes('계약 없음'));
    change('const n = (1 + );');await until(()=>diagnostics.some(d=>d.source==='Inline Contracts · node'));
    assert.equal(diagnostics[0].code,'SyntaxError');
    change(saved);assert.equal(diagnostics.length,0);await until(()=>status.text.includes('계약 없음'));
    await cmd('pause');doc.uri=uri(path.join(root,'typo.c'));
    const typo='int f(int count) { return counnt; }';
    change(typo);
    await cmd('start');await until(()=>status.text.includes('컴파일러 오류'));
    const [repair]=actions.provideCodeActions(doc,null,{diagnostics});
    assert.equal(repair.command.command,'inlineContracts.nativeFix');
    const before=sends;
    await cmd('nativeFix',...repair.command.arguments);
    assert.equal(sends,before);assert.equal(text,typo.replace('counnt','count'));
    await until(()=>status.text.includes('계약 없음'));
    await cmd('nativeFix',...repair.command.arguments);assert.equal(edits,2);
  }finally{await cmd('pause');await fs.rm(root,{recursive:true,force:true});}
});
