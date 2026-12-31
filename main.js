const {app,BrowserWindow,ipcMain,dialog,shell,Menu,protocol,net}=require('electron');
const {pathToFileURL}=require('node:url');
const smoke=process.argv.includes('--framefold-smoke');
if(smoke){
 const os=require('node:os'),nativeFs=require('node:fs');
 app.setPath('userData',nativeFs.mkdtempSync(require('node:path').join(os.tmpdir(),'framefold-smoke-')));
}
protocol.registerSchemesAsPrivileged([{scheme:'frame-preview',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const fs=require('node:fs/promises'), path=require('node:path'), crypto=require('node:crypto');
const {exiftool}=require('exiftool-vendored');
const sharp=require('sharp');
const updater=require('./updater');
const RAW=new Set('arw cr2 cr3 crw nef nrw raf orf rw2 dng pef srw raw 3fr fff iiq kdc dcr mos erf mef x3f rwl'.split(' '));
const IMG=new Set('jpg jpeg png webp tif tiff gif avif heic heif bmp'.split(' '));
const VIDEO=new Set('mov mp4 m4v avi mts mxf'.split(' '));
const ext=p=>path.extname(p).slice(1).toLowerCase();
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const xmpLabels=['','Red','Yellow','Green','Blue','Magenta','Cyan','Brown','Black'];
const sidecarPath=p=>p.slice(0,p.length-path.extname(p).length)+'.xmp';
const sidecarQueues=new Map();
function writeSidecar(p,fields,initialFields={}){
 const side=sidecarPath(p);
 const previous=sidecarQueues.get(side)||Promise.resolve();
 const job=previous.catch(()=>{}).then(async()=>{
  const template='<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
  let created=false;
  try{await fs.writeFile(side,template,{flag:'wx'});created=true}catch(e){if(e.code!=='EEXIST')throw e}
  let seed={};
  if(created&&(!('Rating' in {...initialFields,...fields})||!('Label' in {...initialFields,...fields}))){
   try{
    const original=await exiftool.read(p);
    if(original.Rating!==undefined)seed.Rating=original.Rating;
    if(original.Label!==undefined)seed.Label=original.Label;
   }catch{}
  }
  await exiftool.write(side,created?{...seed,...initialFields,...fields}:fields,{writeArgs:['-overwrite_original']});
 });
 sidecarQueues.set(side,job);
 return job.finally(()=>{if(sidecarQueues.get(side)===job)sidecarQueues.delete(side)});
}
let db={}, dbfile, cache, win, saveTask=null, dirty=false;
function persist(){
 dirty=true;
 if(!saveTask)saveTask=(async()=>{
  while(dirty){
   dirty=false;
   try{
    await fs.writeFile(dbfile+'.tmp',JSON.stringify(db));
    await fs.rename(dbfile+'.tmp',dbfile);
   }catch(e){dirty=true;throw e}
  }
 })().finally(()=>{saveTask=null});
 return saveTask;
}
function create(){const splash=new BrowserWindow({width:360,height:270,frame:false,resizable:false,alwaysOnTop:true,backgroundColor:'#171717',icon:path.join(__dirname,'assets/icon.png'),webPreferences:{sandbox:true}});splash.loadFile('splash.html');win=new BrowserWindow({frame:false,show:false,icon:path.join(__dirname,'assets/icon.png'),width:1440,height:900,minWidth:850,minHeight:560,backgroundColor:'#171717',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.once('ready-to-show',()=>{win.maximize();win.show();if(!splash.isDestroyed())splash.close()});win.loadFile('index.html');Menu.setApplicationMenu(null)}
app.whenReady().then(async()=>{protocol.handle('frame-preview',request=>{let key=new URL(request.url).pathname.slice(1);if(!/^[a-f0-9]{64}$/.test(key))return new Response('Invalid key',{status:400});return net.fetch(pathToFileURL(path.join(cache,key+'.jpg')).toString()).then(r=>{const headers=new Headers(r.headers);headers.set('Access-Control-Allow-Origin','*');return new Response(r.body,{status:r.status,headers})})});dbfile=path.join(app.getPath('userData'),'annotations.json');cache=path.join(app.getPath('userData'),'previews');await fs.mkdir(cache,{recursive:true});try{db=JSON.parse(await fs.readFile(dbfile,'utf8'))}catch{}await migrateColors();create();
 if(smoke){
  const timeout=setTimeout(()=>app.exit(1),45000);
  win.webContents.once('did-fail-load',()=>app.exit(1));
  win.webContents.once('did-finish-load',async()=>{
   try{
    await sharp({create:{width:16,height:16,channels:3,background:'#888'}}).jpeg().toBuffer();
    await exiftool.version();
    const ok=await win.webContents.executeJavaScript("typeof window.frame?.scan === 'function' && !!document.getElementById('grid')");
    if(!ok)throw Error('Renderer bridge unavailable');
    console.log('Framefold packaged smoke OK');clearTimeout(timeout);await exiftool.end();app.exit(0);
   }catch(e){console.error(e);app.exit(1)}
  });
  return;
 }
 updater.setup();setTimeout(()=>updater.checkUpdates(),3000);setInterval(()=>updater.checkUpdates(),3600000).unref();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('will-quit',()=>{exiftool.end()});
ipcMain.handle('checkUpdates',()=>updater.checkUpdates(true));
ipcMain.handle('app-version',()=>app.getVersion());
ipcMain.handle('window-control',(event,action)=>{
 const window=BrowserWindow.fromWebContents(event.sender);if(!window)return;
 if(action==='minimize')window.minimize();
 if(action==='maximize')window.isMaximized()?window.unmaximize():window.maximize();
 if(action==='fullscreen')window.setFullScreen(!window.isFullScreen());
 if(action==='close')window.close();
 return window.isMaximized();
});
ipcMain.handle('choose',async(_,kind,initialPath)=>{
 const options={properties:kind==='files'?['openFile','multiSelections']:['openDirectory']};
 if(typeof initialPath==='string'&&initialPath){
  try{if((await fs.stat(initialPath)).isDirectory())options.defaultPath=initialPath}catch{}
 }
 const r=await dialog.showOpenDialog(win,options);return r.canceled?[]:r.filePaths;
});
ipcMain.handle('scan',async(_,root,recursive=false)=>{
 const out=[];async function walk(dir){let entries;try{entries=await fs.readdir(dir,{withFileTypes:true})}catch(e){if(dir===root)throw e;return}
 for(const e of entries){const p=path.join(dir,e.name);if(e.isDirectory()&&recursive){await walk(p)}else if(e.isFile()&&(RAW.has(ext(p))||IMG.has(ext(p))||VIDEO.has(ext(p)))){try{const s=await fs.stat(p);out.push({path:p,name:e.name,ext:ext(p),size:s.size,mtime:s.mtimeMs,kind:RAW.has(ext(p))?'raw':VIDEO.has(ext(p))?'video':'image',...db[p]})}catch{}}}}
 await walk(root);return out
});
const previewJobs=new Map();
ipcMain.handle('preview',async(_,p,size=360)=>{
 try{
 size=Math.max(100,Math.min(4096,Number(size)||360));
 const stat=await fs.stat(p),key=hash('v2'+p+stat.mtimeMs+stat.size+size),dest=path.join(cache,key+'.jpg'),url='frame-preview://cache/'+key;
 try{await fs.access(dest);return url}catch{}
 if(previewJobs.has(key))return await previewJobs.get(key);
 const job=(async()=>{
 if(VIDEO.has(ext(p)))return null;
 let input=p;
 if(RAW.has(ext(p))||['heic','heif'].includes(ext(p))){let buf;for(const tag of ['JpgFromRaw','PreviewImage','ThumbnailImage']){try{buf=await exiftool.extractBinaryTagToBuffer(tag,p);if(buf.length>100)break}catch{}}if(!buf?.length)return null;input=buf}
 const buf=await sharp(input,{limitInputPixels:268402689,failOn:'none'}).rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true,fastShrinkOnLoad:true}).jpeg({quality:88}).toBuffer();
 const tmp=dest+'.tmp';await fs.writeFile(tmp,buf);await fs.rename(tmp,dest);return url;
 })();previewJobs.set(key,job);try{return await job}finally{previewJobs.delete(key)}
 }catch{return null}
});
ipcMain.handle('meta',async(_,p)=>{try{let t=await exiftool.read(p);const side=p.slice(0,-path.extname(p).length)+'.xmp';try{const x=await exiftool.read(side);t={...t,...x}}catch{}return JSON.parse(JSON.stringify(t))}catch{return {}}});
ipcMain.handle('annotate',async(_,items,patch)=>{
 const previous=new Map(items.map(p=>[p,{...db[p]}]));
 for(const p of items)db[p]={...db[p],...patch};
 const fields={};
 if(Number.isInteger(patch.rating)&&patch.rating>=0&&patch.rating<=5)fields.Rating=patch.rating;
 if(Number.isInteger(patch.color)&&patch.color>=0&&patch.color<xmpLabels.length)fields.Label=xmpLabels[patch.color];
 const writes=Object.keys(fields).length?items.map(async p=>{
  const old=previous.get(p),initial={};
  if(Number.isInteger(old.rating))initial.Rating=old.rating;
  if(Number.isInteger(old.color)&&old.color>=0&&old.color<xmpLabels.length)initial.Label=xmpLabels[old.color];
  try{await writeSidecar(p,fields,initial);return null}catch(e){return p+': '+e.message}
 }):[];
 await persist();
 return {errors:(await Promise.all(writes)).filter(Boolean)};
});
ipcMain.handle('xmp',async(_,items,fields)=>{
 const errors=[];
 for(const p of items){try{await writeSidecar(p,fields)}catch(e){errors.push(p+': '+e.message)}}
 return errors;
});
ipcMain.handle('files',async(_,op,items,dest)=>{const results=[];for(const p of items){try{let target=op==='rename'?path.join(path.dirname(p),dest[path.basename(p)]||path.basename(p)):path.join(dest,path.basename(p));if(path.resolve(target)===path.resolve(p))continue;if(op==='rename'&&path.dirname(target)!==path.dirname(p))throw Error('Invalid name');await fs.access(target).then(()=>{throw Error('Destination exists')},e=>{if(e.code!=='ENOENT')throw e});if(op==='copy')await fs.copyFile(p,target,require('node:fs').constants.COPYFILE_EXCL);else await fs.rename(p,target);
 const side=p.slice(0,-path.extname(p).length)+'.xmp',newside=target.slice(0,-path.extname(target).length)+'.xmp';if(side!==newside){try{await fs.access(side);await fs.copyFile(side,newside,require('node:fs').constants.COPYFILE_EXCL);if(op!=='copy')await fs.unlink(side)}catch(e){if(e.code!=='ENOENT')results.push({path:p,warning:'Sidecar: '+e.message})}}
 if(db[p]){db[target]={...db[p]};if(op!=='copy')delete db[p]}results.push({path:p,target})}catch(e){results.push({path:p,error:e.message})}}await persist();return results});
ipcMain.handle('trash',async(_,items)=>{const r=[];for(const p of items){try{await shell.trashItem(p);delete db[p];r.push({path:p})}catch(e){r.push({path:p,error:e.message})}}await persist();return r});
ipcMain.handle('reveal',(_,p)=>shell.showItemInFolder(p));
ipcMain.handle('transferPhotos',async(event,paths,options)=>{
 const {transferPhotos}=require('./transfer.cjs');
 const allowed=new Set(['Title','Description','Subject','Creator','Copyright','City','Country']);
 const template=Object.fromEntries(Object.entries(options.template||{}).filter(([k])=>allowed.has(k)));
 options={...options,template:Object.keys(template).length?template:null};
 return transferPhotos(paths,options,state=>{if(!event.sender.isDestroyed())event.sender.send('transfer-progress',state)},
  (p,fields)=>writeSidecar(p,fields));
});
ipcMain.handle('openPhotos',async(_,items)=>{
 const errors=[];for(const p of items){const error=await shell.openPath(p);if(error)errors.push(p+': '+error)}return errors;
});
ipcMain.handle('emailDraft',async(_,items)=>{
 const nodefs=require('node:fs'),file=path.join(app.getPath('temp'),'Framefold-'+crypto.randomUUID()+'.eml');
 const out=await fs.open(file,'wx'),boundary='framefold_'+crypto.randomUUID();
 try{
  await out.writeFile('X-Unsent: 1\r\nSubject: Framefold photos\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="'+boundary+'"\r\n\r\n--'+boundary+'\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nPhotos attached.\r\n');
  for(const p of items){
   const name=path.basename(p),safe=name.replace(/[^a-zA-Z0-9._-]/g,'_');
   await out.writeFile('--'+boundary+'\r\nContent-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="'+safe+'"; filename*=UTF-8\'\''+encodeURIComponent(name)+'\r\nContent-Transfer-Encoding: base64\r\n\r\n');
   let carry=Buffer.alloc(0);
   for await(const chunk of nodefs.createReadStream(p)){
    const data=Buffer.concat([carry,chunk]),len=data.length-data.length%57;
    const lines=data.subarray(0,len).toString('base64').match(/.{1,76}/g)||[];
    if(lines.length)await out.writeFile(lines.join('\r\n')+'\r\n');
    carry=data.subarray(len);
   }
   if(carry.length)await out.writeFile(carry.toString('base64')+'\r\n');
  }
  await out.writeFile('--'+boundary+'--\r\n');
 }finally{await out.close()}
 return {file,error:await shell.openPath(file)};
});
ipcMain.handle('uploadPhotos',async(_,items,destination,credentials={})=>{
 const {spawn}=require('node:child_process'),base=new URL(destination);
 if(!['https:','ftps:','ftp:'].includes(base.protocol)||base.username||base.password)throw Error('Unsupported destination');
 const results=[];
 for(const p of items){
  const url=new URL(base);url.pathname=url.pathname.replace(/\/?$/,'/')+encodeURIComponent(path.basename(p));
  const quote=s=>String(s||'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n]/g,'');
  const result=await new Promise(resolve=>{
   const child=spawn('curl',['--config','-'],{windowsHide:true});let err='';
   child.stderr.on('data',b=>err+=b.toString());child.on('error',e=>resolve(e.message));
   child.on('close',code=>resolve(code===0?null:err||'curl exit '+code));
   child.stdin.on('error',()=>{});
   child.stdin.end('fail\nsilent\nshow-error\nurl = "'+quote(url.toString())+'"\nupload-file = "'+quote(p)+'"\n'+
    (credentials.user?'user = "'+quote(credentials.user)+':'+quote(credentials.password)+'"\n':''));
  });
  results.push({path:p,error:result});
 }
 return results;
});
ipcMain.handle('saveAs',async(_,p)=>{
 const r=await dialog.showSaveDialog(win,{defaultPath:p});
 if(r.canceled||!r.filePath)return {canceled:true};
 const dest=r.filePath;if(path.resolve(dest)===path.resolve(p))return {canceled:true};
 if(path.extname(dest).toLowerCase()!==path.extname(p).toLowerCase())throw Error('Збережіть початкове розширення файлу');
 const {transferPhotos}=require('./transfer.cjs');
 const result=await transferPhotos([p],{destinationMode:'existing',destination:path.dirname(dest),
  renamePattern:path.basename(dest,path.extname(dest)),collision:'skip',rawJpeg:'selected',includeAudio:false});
 if(result.errors.length||result.skipped.length)return {warning:result.errors.map(x=>x.error).join(' | ')||'Назва вже зайнята'};
 return {dest:result.completed[0]?.dest};
});
ipcMain.handle('ratingInfo',async(_,p,labelsOnly=false)=>{
 let original={},side={},hasSidecar=false;
 try{await fs.access(sidecarPath(p));side=await exiftool.read(sidecarPath(p));hasSidecar=true}catch{}
 if(!labelsOnly||(!hasSidecar&&(db[p]?.rating===undefined||db[p]?.color===undefined))){
  try{original=await exiftool.read(p)}catch{}
 }
 const meta={...original,...side},local=db[p]||{};
 const labels=xmpLabels.map(x=>x.toLowerCase());
 let label=String((hasSidecar?side.Label:original.Label)||'').toLowerCase();
 if(label==='orange')label='yellow';
 if(label==='purple'||label==='pink')label='magenta';
 const rating=hasSidecar?side.Rating:(local.rating??original.Rating);
 const color=hasSidecar?Math.max(0,labels.indexOf(label)):(local.color??Math.max(0,labels.indexOf(label)));
 const date=meta.DateTimeOriginal||meta.CreateDate;
 let captureTime=typeof date?.toMillis==='function'?date.toMillis():null;
 if(!Number.isFinite(captureTime))captureTime=null;
 return {rating:Math.max(0,Math.min(5,Number(rating)||0)),color,tagged:!!local.tagged,
  ...(!labelsOnly?{captureTime}:{}),hasSidecar};
});
ipcMain.handle('begin-update',()=>updater.beginUpdate());

async function migrateColors(){
 const marker=path.join(app.getPath('userData'),'color-classes-v2');
 try{await fs.access(marker);return}catch{}
 const mapping=[0,1,2,2,3,4,5,5];
 for(const entry of Object.values(db))if(Number.isInteger(entry.color))entry.color=mapping[entry.color]??0;
 await persist();await fs.writeFile(marker,'2');
}
