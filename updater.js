const {app,dialog,powerMonitor}=require('electron');
const {autoUpdater}=require('electron-updater');
const semver=require('semver'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises'),{Readable}=require('node:stream'),{spawn}=require('node:child_process');
const repo='kihachii/framefold-photo';
let busy=false,sparkleStart,restartTimer;
function restartWhenIdle(install){
 if(restartTimer)return;
 restartTimer=setInterval(()=>{
  try{
   if(powerMonitor.getSystemIdleTime()<60)return;
   clearInterval(restartTimer);restartTimer=null;install();
  }catch(e){console.error('Automatic restart:',e.message)}
 },15000);
 restartTimer.unref?.();
}
const portable=()=>process.platform==='win32'&&!!process.env.PORTABLE_EXECUTABLE_FILE;
function setup(){
 if(process.platform==='darwin'&&app.isPackaged){
  const {updater}=require('electron-sparkle');
  updater.on('error',e=>console.error('Sparkle:',e.error.message));
  updater.on('update-downloaded',()=>restartWhenIdle(()=>app.quit()));
  sparkleStart=updater.start().then(()=>{updater.setAutomaticallyChecksForUpdates(true);updater.setAutomaticallyDownloadsUpdates(true);return updater}).catch(e=>{console.error('Sparkle startup:',e.message);return null});return
 }
 if(process.platform==='win32'&&app.isPackaged&&!portable()){
  // Keep updates in the current folder even when the user has moved it.
  autoUpdater.installDirectory=path.dirname(process.execPath);
 }
 autoUpdater.autoDownload=!portable();autoUpdater.autoInstallOnAppQuit=!portable();
 autoUpdater.on('error',e=>console.error('Updater:',e.message));
 if(!portable())autoUpdater.on('update-downloaded',()=>restartWhenIdle(()=>autoUpdater.quitAndInstall(true,true)));
}
async function message(options){return dialog.showMessageBox(options)}
async function portableRelease(){
 const r=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'Framefold'},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('GitHub HTTP '+r.status);let release=await r.json(),version=semver.valid(semver.clean(release.tag_name)||'');
 if(!version||!semver.gt(version,app.getVersion()))return null;
 let asset=release.assets.find(a=>a.name==='Framefold-'+version+'-portable.exe');
 if(!asset||!/^sha256:[a-f0-9]{64}$/.test(asset.digest||''))throw Error('Реліз не містить перевіреного portable-файлу');
 return {version,asset}
}
async function downloadPortable(asset,version){
 const url=new URL(asset.browser_download_url);
 if(url.protocol!=='https:'||url.hostname!=='github.com'||!url.pathname.startsWith('/'+repo+'/releases/download/'))throw Error('Некоректна адреса релізу');
 const dir=path.join(app.getPath('userData'),'updates');await fs.mkdir(dir,{recursive:true});
 const file=path.join(dir,'Framefold-'+version+'-'+crypto.randomUUID()+'.exe');
 try{const r=await fetch(url,{signal:AbortSignal.timeout(300000)});if(!r.ok||!r.body)throw Error('Помилка завантаження');
 await pipeline(Readable.fromWeb(r.body),require('node:fs').createWriteStream(file,{flags:'wx'}));
 const h=crypto.createHash('sha256');for await(const chunk of require('node:fs').createReadStream(file))h.update(chunk);
 if(h.digest('hex')!==asset.digest.slice(7))throw Error('Контрольна сума не збігається');return file
 }catch(e){await fs.unlink(file).catch(()=>{});throw e}
}
function installPortable(file){
 const target=process.env.PORTABLE_EXECUTABLE_FILE;
 // Paths are passed as environment variables, never interpolated into shell code.
 const command=`$ErrorActionPreference='Stop'; $src=$env:FRAMEFOLD_UPDATE; $dst=$env:FRAMEFOLD_TARGET; $stage=$dst+'.new-'+[guid]::NewGuid().ToString(); $backup=$dst+'.backup-'+[guid]::NewGuid().ToString(); for($i=0;$i -lt 120;$i++){try{ if (!(Test-Path -LiteralPath $stage)){Copy-Item -LiteralPath $src -Destination $stage}; Move-Item -LiteralPath $dst -Destination $backup; try{Move-Item -LiteralPath $stage -Destination $dst} catch{Move-Item -LiteralPath $backup -Destination $dst; throw}; Start-Process -FilePath $dst; exit 0 }catch{Start-Sleep -Milliseconds 500}}; exit 1`;
 const proc=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{detached:true,windowsHide:true,stdio:'ignore',env:{...process.env,FRAMEFOLD_UPDATE:file,FRAMEFOLD_TARGET:target}});proc.unref();app.quit()
}
async function checkUpdates(manual=false){
 if(busy)return;if(!app.isPackaged){if(manual)await message({type:'info',message:'Оновлення доступні в упакованій версії.'});return}
 if(process.platform==='darwin'){
  const sparkle=await sparkleStart;
  if(sparkle){if(manual)sparkle.checkForUpdates();else sparkle.checkForUpdatesInBackground()}
  else if(manual)await message({type:'error',message:'Не вдалося запустити Sparkle.'});
  return
 }
 if(process.platform==='win32'&&!portable()){
  busy=true;try{
   const result=await autoUpdater.checkForUpdates();
   if(manual&&(!result?.updateInfo||!semver.gt(result.updateInfo.version,app.getVersion())))
    await message({type:'info',message:'Встановлено актуальну версію.'});
  }catch(e){console.error('Update failed:',e.message);if(manual)await message({type:'error',message:'Не вдалося перевірити оновлення',detail:e.message})}
  finally{busy=false}return
 }
 busy=true;try{
 let version,asset;
 if(portable()){let release=await portableRelease();if(release){version=release.version;asset=release.asset}}
 else{let result=await autoUpdater.checkForUpdates();if(result?.updateInfo&&semver.gt(result.updateInfo.version,app.getVersion()))version=result.updateInfo.version}
 if(!version){if(manual)await message({type:'info',message:'Встановлено актуальну версію.'});return}
 const answer=await message({type:'info',title:'Оновлення Framefold',message:'Доступна версія '+version,detail:'Завантажити й встановити оновлення?',buttons:['Оновити','Пізніше'],defaultId:0,cancelId:1});
 if(answer.response!==0)return;
 if(portable()){let file=await downloadPortable(asset,version);let ready=await message({type:'info',message:'Оновлення завантажено',detail:'Програма закриється та запуститься знову.',buttons:['Перезапустити','Пізніше'],cancelId:1});if(ready.response===0)installPortable(file)}
 else{await autoUpdater.downloadUpdate();let ready=await message({type:'info',message:'Оновлення завантажено',detail:'Перезапустити програму зараз?',buttons:['Перезапустити','Пізніше'],cancelId:1});if(ready.response===0)autoUpdater.quitAndInstall()}
 }catch(e){console.error('Update failed:',e.message);if(manual)await message({type:'error',message:'Не вдалося перевірити або встановити оновлення',detail:e.message})}finally{busy=false}
}
module.exports={setup,checkUpdates};
