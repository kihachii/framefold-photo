const {app,BrowserWindow,ipcMain,dialog,shell,Menu,protocol,net}=require('electron');
const {pathToFileURL}=require('node:url');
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
let db={}, dbfile, cache, win, saveQueue=Promise.resolve();
function persist(){const data=JSON.stringify(db);saveQueue=saveQueue.catch(()=>{}).then(async()=>{await fs.writeFile(dbfile+'.tmp',data);await fs.rename(dbfile+'.tmp',dbfile)});return saveQueue}
function create(){const splash=new BrowserWindow({width:360,height:270,frame:false,resizable:false,alwaysOnTop:true,backgroundColor:'#17232b',icon:path.join(__dirname,'assets/icon.png'),webPreferences:{sandbox:true}});splash.loadFile('splash.html');win=new BrowserWindow({frame:false,show:false,icon:path.join(__dirname,'assets/icon.png'),width:1440,height:900,minWidth:850,minHeight:560,backgroundColor:'#15171c',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.once('ready-to-show',()=>{win.show();if(!splash.isDestroyed())splash.close()});win.loadFile('index.html');Menu.setApplicationMenu(null)}
app.whenReady().then(async()=>{protocol.handle('frame-preview',request=>{let key=new URL(request.url).pathname.slice(1);if(!/^[a-f0-9]{64}$/.test(key))return new Response('Invalid key',{status:400});return net.fetch(pathToFileURL(path.join(cache,key+'.jpg')).toString()).then(r=>{const headers=new Headers(r.headers);headers.set('Access-Control-Allow-Origin','*');return new Response(r.body,{status:r.status,headers})})});dbfile=path.join(app.getPath('userData'),'annotations.json');cache=path.join(app.getPath('userData'),'previews');await fs.mkdir(cache,{recursive:true});try{db=JSON.parse(await fs.readFile(dbfile,'utf8'))}catch{}await migrateColors();create();updater.setup();setTimeout(()=>updater.checkUpdates(),3000);setInterval(()=>updater.checkUpdates(),3600000).unref();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('will-quit',()=>{exiftool.end()});
ipcMain.handle('checkUpdates',()=>updater.checkUpdates(true));
ipcMain.handle('window-control',(event,action)=>{
 const window=BrowserWindow.fromWebContents(event.sender);if(!window)return;
 if(action==='minimize')window.minimize();
 if(action==='maximize')window.isMaximized()?window.unmaximize():window.maximize();
 if(action==='close')window.close();
 return window.isMaximized();
});
ipcMain.handle('choose',async(_,kind)=>{const r=await dialog.showOpenDialog(win,{properties:kind==='files'?['openFile','multiSelections']:['openDirectory']});return r.canceled?[]:r.filePaths});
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
ipcMain.handle('annotate',async(_,items,patch)=>{for(const p of items)db[p]={...db[p],...patch};await persist();return true});
ipcMain.handle('xmp',async(_,items,fields)=>{const errors=[];for(const p of items){try{const side=p.slice(0,-path.extname(p).length)+'.xmp';try{await fs.access(side)}catch{await fs.writeFile(side,'<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>')}await exiftool.write(side,fields,{writeArgs:['-overwrite_original']})}catch(e){errors.push(p+': '+e.message)}}return errors});
ipcMain.handle('files',async(_,op,items,dest)=>{const results=[];for(const p of items){try{let target=op==='rename'?path.join(path.dirname(p),dest[path.basename(p)]||path.basename(p)):path.join(dest,path.basename(p));if(path.resolve(target)===path.resolve(p))continue;if(op==='rename'&&path.dirname(target)!==path.dirname(p))throw Error('Invalid name');await fs.access(target).then(()=>{throw Error('Destination exists')},e=>{if(e.code!=='ENOENT')throw e});if(op==='copy')await fs.copyFile(p,target,require('node:fs').constants.COPYFILE_EXCL);else await fs.rename(p,target);
 const side=p.slice(0,-path.extname(p).length)+'.xmp',newside=target.slice(0,-path.extname(target).length)+'.xmp';if(side!==newside){try{await fs.access(side);await fs.copyFile(side,newside,require('node:fs').constants.COPYFILE_EXCL);if(op!=='copy')await fs.unlink(side)}catch(e){if(e.code!=='ENOENT')results.push({path:p,warning:'Sidecar: '+e.message})}}
 if(db[p]){db[target]={...db[p]};if(op!=='copy')delete db[p]}results.push({path:p,target})}catch(e){results.push({path:p,error:e.message})}}await persist();return results});
ipcMain.handle('trash',async(_,items)=>{const r=[];for(const p of items){try{await shell.trashItem(p);delete db[p];r.push({path:p})}catch(e){r.push({path:p,error:e.message})}}await persist();return r});
ipcMain.handle('reveal',(_,p)=>shell.showItemInFolder(p));
ipcMain.handle('ratingInfo',async(_,p)=>{try{let t=await exiftool.read(p);const side=p.slice(0,-path.extname(p).length)+'.xmp';try{await fs.access(side);t={...t,...await exiftool.read(side)}}catch{}let labels=['','red','yellow','green','blue','magenta','cyan','brown','black'];let label=String(t.Label||'').toLowerCase();if(label==='orange')label='yellow';if(label==='purple'||label==='pink')label='magenta';const date=t.DateTimeOriginal||t.CreateDate;let captureTime=typeof date?.toMillis==='function'?date.toMillis():null;if(!Number.isFinite(captureTime))captureTime=null;return {rating:Math.max(0,Math.min(5,Number(t.Rating)||0)),color:Math.max(0,labels.indexOf(label)),tagged:false,captureTime}}catch{return {captureTime:null}}});
ipcMain.handle('begin-update',()=>updater.beginUpdate());

async function migrateColors(){
 const marker=path.join(app.getPath('userData'),'color-classes-v2');
 try{await fs.access(marker);return}catch{}
 const mapping=[0,1,2,2,3,4,5,5];
 for(const entry of Object.values(db))if(Number.isInteger(entry.color))entry.color=mapping[entry.color]??0;
 await persist();await fs.writeFile(marker,'2');
}
