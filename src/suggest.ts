// Accept one unambiguous, local compiler edit. Never interpret a diagnostic
// message as a command or use prose to guess a source replacement.
function offsetFromBytes(text:string, start:number, end:number) {
  const bytes=Buffer.from(text);
  if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>bytes.length) return null;
  if ([start,end].some(n=>n<bytes.length&&(bytes[n]&0xc0)===0x80)) return null;
  return {start:bytes.subarray(0,start).toString().length,end:bytes.subarray(0,end).toString().length};
}
function singleCompilerEdit(id:string,file:string,text:string,stderr:string) {
  if (id==='c'||id==='cpp') {
    const fixes=stderr.split('\n').filter(s=>s.startsWith('fix-it:'));
    if(fixes.length!==1) return null;
    // Identifier replacements only; skip escaped paths and compound edits.
    const m=fixes[0].match(/^fix-it:"([^"\\]+)":\{(\d+):(\d+)-(\d+):(\d+)\}:"([A-Za-z_]\w*)"$/);
    if(!m||m[1]!==file||m[2]!==m[4])return null;
    const lines=text.split('\n'),i=Number(m[2])-1;
    if(i<0||i>=lines.length)return null;
    const offsets=offsetFromBytes(lines[i],Number(m[3])-1,Number(m[5])-1);
    if(!offsets||!/^\w+$/.test(lines[i].slice(offsets.start,offsets.end)))return null;
    const prefix=lines.slice(0,i).reduce((n,s)=>n+s.length+1,0);
    return {start:prefix+offsets.start,end:prefix+offsets.end,replacement:m[6]};
  }
  if(id==='rust') {
    const suggestions=[];
    for (const line of stderr.trim().split('\n')) {
      let root;try{root=JSON.parse(line);}catch{continue;}
      for(const item of [root,...(root.children||[])]) {
        for(const s of item.spans||[])if(typeof s.suggested_replacement==='string')suggestions.push(s);
      }
    }
    if(suggestions.length!==1)return null;
    const s=suggestions[0];
    if(s.file_name!==file||s.suggestion_applicability!=='MachineApplicable'||s.suggested_replacement.length>1000)return null;
    const offsets=offsetFromBytes(text,s.byte_start,s.byte_end);
    return offsets?{...offsets,replacement:s.suggested_replacement}:null;
  }
  return null;
}
module.exports={singleCompilerEdit,offsetFromBytes};
