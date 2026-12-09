// Each probe states a checkable expectation. The negative controls for dynamic
// languages explicitly accept a program whose runtime name lookup would fail.
module.exports=[
  {id:'c',file:'range.c',bad:'int f(void) {\n  return missing;\n}',line:2,kind:'undeclared name'},
  {id:'cpp',file:'range.cpp',bad:'int f() {\n  return "text";\n}',line:2,kind:'incompatible return type'},
  {id:'java',file:'Range.java',bad:'public class Range {\n  int f() { return "text"; }\n}',line:2,kind:'incompatible return type'},
  {id:'python',file:'range.py',bad:'def f():\n    return (1 + )\n',line:2,kind:'invalid expression',
    acceptedGap:'def f():\n    return missing\n'},
  {id:'node',file:'range.js',bad:'function f() {\n  return (1 + );\n}',line:2,kind:'invalid expression',
    acceptedGap:'function f() { return missing; }'},
  {id:'rust',file:'range.rs',bad:'pub fn size() -> usize {\n    let owner = String::from("x");\n    let moved = owner;\n    owner.len() + moved.len()\n}',line:4,rule:'E0382',kind:'borrow after move'},
  {id:'typescript',file:'range.ts',bad:'export function f(): number {\n  return "text";\n}',line:2,rule:'TS2322',kind:'incompatible return type'}
];
