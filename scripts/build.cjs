const fs = require('node:fs');
const {stripTypeScriptTypes} = require('node:module');
fs.mkdirSync('out', {recursive:true});
for (const file of fs.readdirSync('src').filter(name => name.endsWith('.ts'))) {
  const js = stripTypeScriptTypes(fs.readFileSync('src/' + file, 'utf8'));
  fs.writeFileSync('out/' + file.replace(/\.ts$/, '.js'), js);
}
