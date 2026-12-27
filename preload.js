const {contextBridge,ipcRenderer,webUtils}=require('electron');
const api={droppedPath:f=>webUtils.getPathForFile(f)};
for(const name of ['choose','scan','preview','meta','annotate','xmp','files','trash','reveal','ratingInfo','checkUpdates'])api[name]=(...args)=>ipcRenderer.invoke(name,...args);
api.windowControl=action=>ipcRenderer.invoke('window-control',action);
contextBridge.exposeInMainWorld('frame',api);
