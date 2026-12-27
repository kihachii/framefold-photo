const {app,dialog,BrowserWindow}=require('electron');
const {autoUpdater}=require('electron-updater');
const semver=require('semver'),path=require('node:path');
const repo='kihachii/framefold-photo';
let sparkle,available=null,downloading=false,checking=false;
function send(state){for(const win of BrowserWindow.getAllWindows())if(!win.isDestroyed())win.webContents.send('update-state',state)}
function fail(error){downloading=false;console.error('Update:',error.message);send({stage:'error',message:error.message})}
function setup(){
 if(!app.isPackaged)return;
 if(process.platform==='darwin'){
  const {updater}=require('electron-sparkle');sparkle=updater;
  updater.on('error',e=>{if(downloading)fail(e.error);else console.error('Sparkle:',e.error.message)});
  updater.on('update-downloaded',()=>{if(downloading){send({stage:'installing',percent:100});setTimeout(()=>app.quit(),1000)}});
  updater.on('update-not-available',()=>{if(downloading)fail(Error('Оновлення більше недоступне'))});
  updater.start().then(()=>{updater.setAutomaticallyChecksForUpdates(false);updater.setAutomaticallyDownloadsUpdates(false)}).catch(fail);
  return
 }
 autoUpdater.autoDownload=false;autoUpdater.autoInstallOnAppQuit=false;
 if(process.platform==='win32')autoUpdater.installDirectory=path.dirname(process.execPath);
 autoUpdater.on('error',e=>{if(downloading)fail(e);else console.error('Updater:',e.message)});
 autoUpdater.on('download-progress',p=>send({stage:'downloading',percent:Math.round(p.percent)}));
 autoUpdater.on('update-downloaded',()=>{if(!downloading)return;send({stage:'installing',percent:100});setTimeout(()=>autoUpdater.quitAndInstall(true,true),1000)});
}
async function checkUpdates(manual=false){
 if(!app.isPackaged||checking||downloading)return;
 checking=true;
 try{
  let version;
  if(process.platform==='darwin'){
   const r=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{headers:{'User-Agent':'Framefold'},signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error('GitHub HTTP '+r.status);
   version=semver.valid(semver.clean((await r.json()).tag_name)||'');
  }else{
   const r=await autoUpdater.checkForUpdates();version=r?.updateInfo?.version;
  }
  if(version&&semver.gt(version,app.getVersion())){available=version;send({stage:'available',version})}
  else if(manual)send({stage:'current'});
 }catch(e){console.error('Update check:',e.message);if(manual)send({stage:'error',message:e.message})}
 finally{checking=false}
}
async function beginUpdate(){
 if(!available||downloading)return false;
 downloading=true;send({stage:'downloading',percent:0});
 try{
  if(process.platform==='darwin'){
   if(!sparkle)throw Error('Sparkle не запущено');
   sparkle.setAutomaticallyDownloadsUpdates(true);
   sparkle.checkForUpdatesInBackground();
  }else await autoUpdater.downloadUpdate();
  return true
 }catch(e){fail(e);return false}
}
module.exports={setup,checkUpdates,beginUpdate};
