const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml');
const [armDir,intelDir,outDir]=process.argv.slice(2);
fs.mkdirSync(outDir,{recursive:true});
const arm=yaml.load(fs.readFileSync(path.join(armDir,'latest-mac.yml'),'utf8'));
const intel=yaml.load(fs.readFileSync(path.join(intelDir,'latest-mac.yml'),'utf8'));
if(arm.version!==intel.version)throw Error('Version mismatch');
const files=[...intel.files,...arm.files];
if(new Set(files.map(f=>f.url)).size!==files.length)throw Error('Duplicate artifact names');
fs.writeFileSync(path.join(outDir,'latest-mac.yml'),yaml.dump({...intel,files}));
