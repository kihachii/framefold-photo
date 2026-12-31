const fs=require('node:fs/promises'),nativeFs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const raw=new Set('arw cr2 cr3 crw nef nrw raf orf rw2 dng pef srw raw 3fr fff iiq kdc dcr mos erf mef x3f rwl'.split(' '));
const jpeg=new Set(['jpg','jpeg']);
const sidecarExtensions=new Set(['xmp','dop','pp3','cos','acr']);
const extension=p=>path.extname(p).slice(1).toLowerCase();
const stem=p=>path.basename(p,path.extname(p));
const key=p=>path.resolve(p).toLowerCase();
function safeName(s){
 if(typeof s!=='string'||!s.trim()||s==='.'||s==='..'||/[\\/:*?"<>|\x00-\x1f]/.test(s)||/[. ]$/.test(s))throw Error('Некоректна назва: '+s);
 return s.trim();
}
async function exists(p){try{await fs.access(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
async function sha256(p){
 const hash=crypto.createHash('sha256');
 for await(const chunk of nativeFs.createReadStream(p))hash.update(chunk);
 return hash.digest('hex');
}
async function transferPhotos(paths,options={},progress=()=>{},applyTemplate){
 const mode=options.destinationMode||'subfolder',collision=options.collision||'rename';
 if(!['original','subfolder','existing'].includes(mode)||!['rename','skip'].includes(collision))throw Error('Некоректні параметри');
 const affix=String(options.duplicateAffix||'-копія'),affixPosition=options.affixPosition==='prefix'?'prefix':'suffix';
 if(!affix.trim()||/[\\/:*?"<>|\x00-\x1f]/.test(affix))throw Error('Некоректна приставка');
 const duplicateName=(base,n)=>safeName((affixPosition==='prefix'?affix+base:base+affix)+(n>1?' '+n:''));
 if(!Array.isArray(paths)||!paths.length)throw Error('Немає вибраних фото');
 const groups=new Map(),directories=new Map();
 async function entries(dir){
  if(!directories.has(dir))directories.set(dir,await fs.readdir(dir,{withFileTypes:true}));
  return directories.get(dir);
 }
 for(const p of paths){
  const abs=path.resolve(p),dir=path.dirname(abs),base=stem(abs),id=key(path.join(dir,base));
  if(!groups.has(id))groups.set(id,{dir,base,files:new Set()});
  groups.get(id).files.add(abs);
 }
 for(const group of groups.values()){
  const allEntries=await entries(group.dir);
  const siblings=allEntries.filter(e=>e.isFile()&&e.name.slice(0,-path.extname(e.name).length).toLowerCase()===group.base.toLowerCase());
  if(options.rawJpeg==='both'||!options.rawJpeg){
   const hasImage=[...group.files].some(p=>raw.has(extension(p))||jpeg.has(extension(p)));
   if(hasImage)for(const e of siblings)if(raw.has(extension(e.name))||jpeg.has(extension(e.name)))group.files.add(path.join(group.dir,e.name));
  }
  for(const e of siblings)if(sidecarExtensions.has(extension(e.name))||(options.includeAudio!==false&&extension(e.name)==='wav'))group.files.add(path.join(group.dir,e.name));
  // Some editors use names such as IMG.CR3.xmp instead of IMG.xmp.
  const qualifiers=new Set([...group.files].map(p=>extension(p)));
  for(const e of allEntries){
   if(!e.isFile()||!sidecarExtensions.has(extension(e.name)))continue;
   const withoutSidecar=stem(e.name),qualifier=extension(withoutSidecar);
   if(stem(withoutSidecar).toLowerCase()===group.base.toLowerCase()&&qualifiers.has(qualifier))
    group.files.add(path.join(group.dir,e.name));
  }
 }
 const sources=new Set([...groups.values()].flatMap(g=>[...g.files].map(key))),reserved=new Set(),plan=[],skipped=[];
 let number=0;
 for(const g of groups.values()){
  number++;
  let dest=mode==='original'?g.dir:mode==='subfolder'?path.join(g.dir,safeName(options.subfolder||'')):path.resolve(options.destination||'');
  if(mode==='existing'&&!options.destination)throw Error('Виберіть папку призначення');
  if(mode==='existing'&&!(await fs.stat(dest)).isDirectory())throw Error('Папка призначення недоступна');
  if(mode==='subfolder')await fs.mkdir(dest,{recursive:true});
  let base=options.renamePattern?safeName(options.renamePattern.replaceAll('{name}',g.base).replaceAll('{n}',String(number).padStart(4,'0'))):g.base;
  let candidates=null;
  for(let suffix=0;suffix<100000;suffix++){
   const name=mode==='original'?duplicateName(base,suffix+1):(suffix?duplicateName(base,suffix):base);
   const trial=[...g.files].map(src=>({src,dest:path.join(dest,name+path.basename(src).slice(g.base.length))}));
   const keys=trial.map(x=>key(x.dest));
   const conflict=new Set(keys).size!==keys.length||keys.some(k=>sources.has(k)||reserved.has(k))||
    (await Promise.all(trial.map(x=>exists(x.dest)))).some(Boolean);
   if(!conflict){candidates=trial;break}
   if(collision==='skip'&&mode!=='original')break;
  }
  if(!candidates){skipped.push(g.base);continue}
  for(const item of candidates){reserved.add(key(item.dest));plan.push(item)}
 }
 const completed=[],errors=[];
 for(let i=0;i<plan.length;i++){
  const item=plan[i],tmp=path.join(path.dirname(item.dest),'.framefold-'+crypto.randomUUID()+'.tmp');let createdTemp=false;
  progress({index:i,total:plan.length,name:path.basename(item.src),stage:'copy'});
  try{
   const stat=await fs.stat(item.src);
   if(!stat.isFile())throw Error('Джерело не є файлом');
   await fs.copyFile(item.src,tmp,nativeFs.constants.COPYFILE_EXCL);createdTemp=true;
   progress({index:i,total:plan.length,name:path.basename(item.src),stage:'verify'});
   const [sourceHash,tempHash]=await Promise.all([sha256(item.src),sha256(tmp)]);
   if(sourceHash!==tempHash)throw Error('Контрольна сума джерела і копії відрізняється');
   await fs.utimes(tmp,stat.atime,stat.mtime);
   try{await fs.link(tmp,item.dest)}
   catch(e){
    if(!['EPERM','ENOTSUP','EOPNOTSUPP','EXDEV','EACCES'].includes(e.code))throw e;
    await fs.copyFile(tmp,item.dest,nativeFs.constants.COPYFILE_EXCL);
   }
   if(await sha256(item.dest)!==sourceHash)throw Error('Контрольна сума файлу призначення відрізняється');
   await fs.utimes(item.dest,stat.atime,stat.mtime);
   completed.push({...item,sha256:sourceHash});
  }catch(e){errors.push({path:item.src,error:e.message})}
  finally{if(createdTemp)try{await fs.unlink(tmp)}catch(e){if(e.code!=='ENOENT')errors.push({path:tmp,error:e.message})}}
 }
 // Optional templates modify only copied XMP sidecars, after byte verification.
 if(options.template&&applyTemplate&&errors.length===0){
  const images=completed.filter(x=>!sidecarExtensions.has(extension(x.dest))&&extension(x.dest)!=='wav');
  for(const item of images)try{await applyTemplate(item.dest,options.template)}catch(e){errors.push({path:item.dest,error:'XMP: '+e.message})}
 }
 progress({index:plan.length,total:plan.length,stage:'done'});
 return {completed,errors,skipped,destinations:[...new Set(completed.map(x=>path.dirname(x.dest)))]};
}
module.exports={transferPhotos,sha256};
