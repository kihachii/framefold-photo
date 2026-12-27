const {spawn}=require('child_process'),fs=require('fs/promises'),os=require('os'),path=require('path'),sharp=require('sharp');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let dir=await fs.mkdtemp(path.join(os.tmpdir(),'framefold-nav-')),child,ws;try{
 let photos=path.join(dir,'photos');await fs.mkdir(photos);
 for(let i=0;i<5;i++)await sharp({create:{width:2200,height:1500,channels:3,background:{r:i*45,g:90,b:120}}}).jpeg().toFile(path.join(photos,'0'+i+'.jpg'));
 child=spawn(require('electron'),['.','--remote-debugging-port=19355','--user-data-dir='+path.join(dir,'profile')],{windowsHide:true,stdio:'ignore'});
 let pages;for(let i=0;i<100;i++){try{pages=await (await fetch('http://127.0.0.1:19355/json')).json();if(pages.find(p=>p.type==='page'))break}catch{}await sleep(200)}
 let page=pages?.find(p=>p.type==='page');if(!page)throw Error('No Electron page');
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let n=0,wait=new Map();ws.onmessage=e=>{let m=JSON.parse(e.data);if(wait.has(m.id)){let [r,j]=wait.get(m.id);wait.delete(m.id);m.error?j(Error(m.error.message)):r(m.result)}};
 function send(method,params){return new Promise((r,j)=>{let id=++n;wait.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}))})}
 async function evalJS(expression){let r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 for(let i=0;i<100;i++){if(await evalJS("typeof openFolder === 'function'"))break;await sleep(100)}
 let result=await evalJS(`(async()=>{await openFolder(${JSON.stringify(photos)});await showView(visible[0]);await new Promise(r=>setTimeout(r,5000));let cached=decoded.size;let t=performance.now();await showView(visible[1]);let ms=performance.now()-t;return {cached,ms,src:document.getElementById('big').src,width:document.getElementById('big').naturalWidth,name:view.name}})()`);
 console.log(result);if(result.cached<2||!result.src.startsWith('frame-preview:')||!result.width||result.name!=='01.jpg')throw Error('Navigation verification failed');
 }finally{ws?.close();if(child){child.kill();await sleep(1000)}await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:300})}})().catch(e=>{console.error(e);process.exitCode=1});
