// Real VS Code Extension Host smoke test. The operator approves the local profile once.
const v=require('vscode'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
async function until(check){
  const deadline=Date.now()+6000;
  while(!check()){if(Date.now()>deadline)throw Error('Timed out waiting for diagnostics');await new Promise(r=>setTimeout(r,30));}
}
exports.run=async()=>{
  assert.ok(v.workspace.isTrusted,'Open a trusted example folder');
  const uri=v.Uri.joinPath(v.workspace.workspaceFolders[0].uri,'range.js');
  const disk=await fs.readFile(uri.fsPath,'utf8');
  const doc=await v.workspace.openTextDocument(uri), editor=await v.window.showTextDocument(doc);
  assert.equal(doc.getText(),disk);
  const at=disk.indexOf('< 10');assert.ok(at>=0);
  const findings=()=>v.languages.getDiagnostics(uri).filter(d=>d.source==='Inline Contracts');
  await v.commands.executeCommand('inlineContracts.start');
  try{
    assert.ok(await editor.edit(b=>b.insert(doc.positionAt(at+1),'=')));
    await until(()=>findings().some(d=>d.message.includes('실제 true')));
    const actions=await v.commands.executeCommand('vscode.executeCodeActionProvider',uri,findings()[0].range);
    assert.ok(actions.some(a=>a.title.includes('수정 후보')));
    assert.equal(await fs.readFile(uri.fsPath,'utf8'),disk);
    await v.commands.executeCommand('undo');
    await until(()=>doc.getText()===disk && findings().length===0);
  }finally{await v.commands.executeCommand('inlineContracts.pause');}
};
