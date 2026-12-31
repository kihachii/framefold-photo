const fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve(__dirname,'..','dist');
(async()=>{let entries;try{entries=await fs.readdir(root,{withFileTypes:true})}catch(e){if(e.code==='ENOENT')return;throw e}
 for(const entry of entries){
  if(!/^(Framefold[- ]\d+\.\d+\.\d+.*\.(exe|dmg|zip)(\.blockmap)?|framefold-\d+\.\d+\.\d+-x64\.nsis\.7z|win-unpacked|mac|mac-arm64|mac-x64|latest(-mac)?\.yml|builder-debug\.yml|builder-effective-config\.yaml)$/i.test(entry.name))continue;
  const target=path.resolve(root,entry.name);if(path.dirname(target)!==root||entry.isSymbolicLink())continue;
  try{await fs.rm(target,{recursive:entry.isDirectory(),force:true});console.log('Cleaned',entry.name)}catch(e){console.warn('Skipped',entry.name,e.message)}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
