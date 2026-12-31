const {contextBridge,ipcRenderer,webUtils}=require('electron');
const api={droppedPath:f=>webUtils.getPathForFile(f)};
for(const name of ['choose','scan','preview','meta','annotate','xmp','files','trash','reveal','ratingInfo','checkUpdates','openPhotos','saveAs','emailDraft','uploadPhotos','transferPhotos'])api[name]=(...args)=>ipcRenderer.invoke(name,...args);
api.onTransferProgress=fn=>{const listener=(_,state)=>fn(state);ipcRenderer.on('transfer-progress',listener);return ()=>ipcRenderer.removeListener('transfer-progress',listener)};
api.windowControl=action=>ipcRenderer.invoke('window-control',action);
api.version=()=>ipcRenderer.invoke('app-version');
contextBridge.exposeInMainWorld('frame',api);
contextBridge.exposeInMainWorld('updates', {platform:process.platform,begin:()=>ipcRenderer.invoke('begin-update'),onState:fn=>{const listener=(_,state)=>fn(state);ipcRenderer.on('update-state',listener);return ()=>ipcRenderer.removeListener('update-state',listener)}});
