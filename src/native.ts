// Fixed tool invocations for a standalone translation unit. Profiles never
// infer repository build flags or execute user scripts to discover them.
const path = require('node:path');
const os = require('node:os');
const {runProcess} = require('./process');
const {singleCompilerEdit,offsetFromBytes}=require('./suggest');
const pythonCheck = [
  'import json, pathlib, sys',
  'p=sys.argv[1]',
  'try: compile(pathlib.Path(p).read_bytes(),p,"exec")',
  'except SyntaxError as e:',
  ' print(json.dumps(dict(line=e.lineno, message=e.msg)))',
  ' sys.exit(1)'
].join('\n');
const extensions:Record<string,string> = {
  '.c':'c','.cpp':'cpp','.cxx':'cpp','.cc':'cpp','.java':'java',
  '.js':'node','.cjs':'node','.mjs':'node','.py':'python','.rs':'rust','.ts':'typescript'
};
const programs:Record<string,string> = {c:'gcc',cpp:'g++',java:'java',node:'node',python:'python3',rust:'rustc',typescript:'tsc'};
function specFor(id:string, filename:string, dir:string, emit:boolean) {
  const requested=path.basename(filename);
  // Explicit profiles may be used for extensionless source files.
  const fallback:Record<string,string>={node:'.cjs',python:'.py',rust:'.rs',typescript:'.ts'};
  const name=(id in fallback && extensions[path.extname(requested)]!==id)?'buffer'+fallback[id]:requested;
  const file=path.join(dir,name), binary=path.join(dir,'checked-program');
  const program=programs[id];
  let args:string[], run:string[]|undefined, env:Record<string,string>={};
  switch (id) {
    case 'c':
    case 'cpp':
      args=['-x',id==='c'?'c':'c++',id==='c'?'-std=c17':'-std=c++17','-Wall','-Wextra','-Wpedantic',
        '-fdiagnostics-color=never','-fdiagnostics-parseable-fixits','-fmessage-length=0',...(emit?[file,'-o',binary]:['-fsyntax-only',file])];
      run=[binary,'{input}'];break;
    case 'java':
      args=['-m','jdk.compiler/com.sun.tools.javac.Main','-proc:none','-encoding','UTF-8','-Xlint:all','-d',dir,file];
      run=['java','-cp',dir,path.basename(name,'.java'),'{input}'];break;
    case 'rust':
      args=['--edition=2021','--error-format=json','--crate-name','inline_buffer',
        ...(emit?['-o',binary]:['--crate-type=lib','--emit=metadata','--out-dir',dir]),file];
      env={RUSTUP_HOME:process.env.RUSTUP_HOME||path.join(os.homedir(),'.rustup')};
      run=[binary,'{input}'];break;
    case 'python':
      args=['-I','-c',pythonCheck,file];run=['python3','-I',file,'{input}'];break;
    case 'node':
      args=['--check',file];run=['node',file,'{input}'];break;
    case 'typescript':
      args=['--noEmit','--strict','--pretty','false','--target','ES2022',file];break;
    default: throw Error('네이티브 검사 profile 없음');
  }
  return {program,args,run,env,file};
}
type ByteSpan={start:number,end:number};
type Finding={line:number,level:string,message:string,code?:string,notes:string[],bytes?:ByteSpan};
function editorSpan(text:string, bytes?:ByteSpan) {
  if (!bytes) return null;
  const offsets=offsetFromBytes(text,bytes.start,bytes.end);
  return offsets?[offsets.start,offsets.end]:null;
}
function parseDiagnostics(id:string, file:string, stdout:string, stderr:string):Finding[] {
  const diagnostics:Finding[]=[];
  const own=(name:string)=>name===file||name===path.basename(file);
  function add(line:number,level:string,message:string,code='',notes:string[]=[],bytes?:ByteSpan) {
    if (Number.isInteger(line)&&line>0) diagnostics.push({line,level,message,code,notes,bytes});
  }
  if (id==='rust') {
    for (const line of stderr.split('\n').filter(Boolean)) {
      let d;try{d=JSON.parse(line);}catch{continue;}
      const primary=d.spans?.find((s:any)=>s.is_primary&&own(s.file_name));
      if (!primary) continue;
      const notes=(d.spans||[]).filter((s:any)=>s.label&&own(s.file_name)).map((s:any)=>s.line_start+'행 · '+s.label);
      for (const child of d.children||[]) {
        notes.push(child.level+': '+child.message);
        for(const alternative of child.spans||[]) {
          if(own(alternative.file_name)&&typeof alternative.suggested_replacement==='string') {
            notes.push(alternative.line_start+'행 · '+JSON.stringify(alternative.suggested_replacement)+' ('+alternative.suggestion_applicability+')');
          }
        }
      }
      add(primary.line_start,d.level,d.message,d.code?.code,notes,{start:primary.byte_start,end:primary.byte_end});
    }
  } else if (id==='python') {
    try{const d=JSON.parse(stdout);add(d.line,'error',d.message,'SyntaxError');}catch{}
  } else if (id==='node') {
    const lines=stderr.split('\n'), at=lines.findIndex((l:string)=>l.startsWith(file+':'));
    const message=lines.find((l:string)=>l.startsWith('SyntaxError:'));
    if (at>=0&&message) add(Number(lines[at].slice(file.length+1)),'error',message,'SyntaxError');
  } else {
    for (const line of (stdout+'\n'+stderr).split('\n')) {
      const m=line.match(/^(.+?):(\d+):(?:\d+:)?\s*(fatal error|error|warning|note):\s*(.+)$/);
      if(m&&own(m[1])) {
        if(m[3]==='note'&&diagnostics.length) diagnostics.at(-1)!.notes.push(m[2]+'행 · '+m[4]);
        else add(+m[2],m[3]==='fatal error'?'error':m[3],m[4],m[4].match(/\[(-W[^\]]+)\]$/)?.[1]);
        continue;
      }
      const ts=line.match(/^(.+)\((\d+),\d+\): (error|warning) (TS\d+): (.+)$/);
      if(ts&&own(ts[1])) add(+ts[2],ts[3],ts[5],ts[4]);
      else if(id==='java' && diagnostics.length && /^\s+(symbol|location|required|found|reason):/.test(line)) diagnostics.at(-1)!.notes.push(line.trim());
    }
  }
  return diagnostics;
}
async function checkNative(id:string, tool:any, dir:string, signal:AbortSignal, text:string) {
  const {code,stdout,stderr}=await runProcess(tool.program,tool.args,dir,signal,10000,tool.env);
  const diagnostics=parseDiagnostics(id,tool.file,stdout,stderr);
  // Standalone snapshots cannot resolve workspace modules/headers. Preserve the
  // tool's rejection while declining to attribute a project-dependent failure.
  const projectContextMissing=diagnostics.some(d=>
    ['E0583','E0463','TS2307','TS2792','TS7016'].includes(d.code??'') ||
    /No such file or directory|file not found|package [\w.]+ does not exist/.test(d.message));
  const localError=diagnostics.some(d=>d.level==='error');
  const state=code===0?'accepted':localError&&!projectContextMissing?'rejected':'inconclusive';
  const edit=state==='rejected'?singleCompilerEdit(id,tool.file,text,stderr):null;
  return {tool:tool.program,code,state,diagnostics,edit,output:(stderr||stdout).trim().slice(0,6000)};
}
module.exports={extensions,programs,specFor,parseDiagnostics,checkNative,editorSpan};
