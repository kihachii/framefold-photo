const {spawn}=require('child_process'),fs=require('fs/promises'),os=require('os'),path=require('path'),sharp=require('sharp');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'framefold-index-'));let child,ws;
 try{
  const photos=path.join(dir,'photos');await fs.mkdir(photos);
  const jpeg=await sharp({create:{width:80,height:60,channels:3,background:'#556677'}}).jpeg().toBuffer();
  for(let i=0;i<80;i++){
   const base=String(i).padStart(3,'0');await fs.writeFile(path.join(photos,base+'.jpg'),jpeg);
   if(i>=78)await fs.writeFile(path.join(photos,base+'.xmp'),'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Label="Red" xmp:Rating="4"/></rdf:RDF></x:xmpmeta>');
  }
  child=spawn(require('electron'),['.','--remote-debugging-port=19356','--user-data-dir='+path.join(dir,'profile')],{windowsHide:true,stdio:'ignore'});
  let pages;
  for(let i=0;i<100;i++){try{pages=await (await fetch('http://127.0.0.1:19356/json')).json();if(pages.find(p=>p.type==='page'))break}catch{}await sleep(200)}
  const page=pages?.find(p=>p.type==='page');if(!page)throw Error('No Electron page');
  ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let n=0;const wait=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(wait.has(m.id)){const [r,j]=wait.get(m.id);wait.delete(m.id);m.error?j(Error(m.error.message)):r(m.result)}};
  function send(method,params){return new Promise((r,j)=>{const id=++n;wait.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}))})}
  async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
  for(let i=0;i<100;i++){if(await evaluate("typeof openFolder === 'function'"))break;await sleep(100)}
  const result=await evaluate(`(async()=>{
   await openFolder(${JSON.stringify(photos)});
   const last=tab.files.find(f=>f.name==='079.jpg');
   const thumbnailInitiallyLoaded=!!cardNodes.get(last.path)?.querySelector('img');
   document.querySelectorAll('#colorKeys [data-value]').forEach(b=>{if(b.dataset.value!=='1')b.click()});
   for(let i=0;i<1500&&!indexStates.get(tab.files)?.labelsDone;i++)await new Promise(r=>setTimeout(r,20));
   const zoom=document.getElementById('zoom'),grid=document.getElementById('grid');
   zoom.value=0;zoom.dispatchEvent(new Event('input'));
   const compactColumns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
   zoom.value=100;zoom.dispatchEvent(new Event('input'));
   const largeColumns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
   const single=grid.classList.contains('singleColumn');
   const done=indexStates.get(tab.files)?.labelsDone,names=visible.map(f=>f.name).sort(),first=tab;
   select(visible[0]);
   const counts=document.getElementById('libraryCounts').textContent;
   const correctCounts=counts.includes('Вибрано 1')&&counts.includes('У папці 80')&&counts.includes('Усього позначено 2')&&counts.includes('2 червоних')&&counts.includes('2 фото ★★★★')&&!counts.includes('зелених');
   await openFolder(${JSON.stringify(photos)},false,true);
   const twoTabs=document.querySelectorAll('.tabList .tab').length===2;
   document.querySelector('.tabList .tab.on .tabClose').click();
   const closedActive=tab===first&&document.querySelectorAll('.tabList .tab').length===1;
   labelFilters.color.values=new Set([0,1,2,3,4,5,6,7,8]);render();
   const workspace=document.getElementById('workspace');workspace.scrollTop=500;
   const beforeScroll=workspace.scrollTop,modeX=document.getElementById('gridMode').getBoundingClientRect().x;
   workspace.scrollTop=0;
   const target=visible[0],card=cardNodes.get(target.path),other=cardNodes.get(visible[1].path);
   for(let i=0;i<500&&!card.querySelector('img')?.naturalWidth;i++)await new Promise(r=>setTimeout(r,20));
   const image=card.querySelector('img'),source=image?.src;
   let mutations=0;const watch=new MutationObserver(records=>mutations+=records.length);
   watch.observe(document.getElementById('grid'),{childList:true});
   select(target);await mark({color:2});await new Promise(r=>setTimeout(r,20));watch.disconnect();
   const stableImages=!!image&&cardNodes.get(target.path)===card&&card.querySelector('img')===image&&image.src===source&&cardNodes.get(visible[1].path)===other&&mutations===0;
   select(target);select(visible[1],{ctrlKey:true});
   card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:100}));
   const menuOpened=!!galleryMenu&&selected.size===2;
   galleryMenu.querySelectorAll('button')[1].click();
   galleryFlyout.querySelectorAll('button')[3].click();
   for(let i=0;i<500&&(target.color!==3||visible[1].color!==3);i++)await new Promise(r=>setTimeout(r,20));
   const bulkMenu=target.color===3&&visible[1].color===3&&visible[2].color!==3&&!galleryMenu;
   workspace.scrollTop=beforeScroll;
   await showView(visible[0]);
   const locked=workspace.scrollTop===0&&getComputedStyle(workspace).overflowY==='hidden'&&getComputedStyle(document.getElementById('grid')).display==='none';
   const fixedModes=modeX===document.getElementById('gridMode').getBoundingClientRect().x;
   const previewToolbar=getComputedStyle(document.querySelector('.tools')).display==='none'&&!!document.querySelector('#previewSingleMode svg');
   document.getElementById('previewInfo').click();
   const infoHidden=document.querySelector('.photoInfo').hidden;
   document.getElementById('previewInfo').click();closeView();
   const restoredScroll=workspace.scrollTop===beforeScroll;
   await pendingAnnotations.get(target.path);
   openTransferDialog([target.path]);
   const transfer=document.querySelector('.transferDialog'),mode=transfer.querySelector('select');
   mode.value='original';mode.dispatchEvent(new Event('change'));
   const affix=[...transfer.querySelectorAll('label')].find(l=>l.textContent.includes('Приставка')).querySelector('input');
   const defaultAffix=affix.value==='-копія';affix.value='-відбір';
   transfer.querySelector('.transferButtons button:last-child').click();
   for(let i=0;i<1000&&!transfer.querySelector('.transferButtons button:last-child').hidden;i++)await new Promise(r=>setTimeout(r,20));
   const transferDone=transfer.querySelector('.transferButtons button:last-child').hidden;
   transfer.querySelector('.transferButtons button:first-child').click();
   const galleryToolbar=getComputedStyle(document.querySelector('.tools')).display!=='none';
   return {done,names,correctCounts,stableImages,menuOpened,bulkMenu,defaultAffix,transferDone,thumbnailInitiallyLoaded,compactColumns,largeColumns,single,twoTabs,closedActive,previewToolbar,infoHidden,galleryToolbar,locked,fixedModes,restoredScroll,beforeScroll};
  })()`);
  console.log(result);
  if(!result.defaultAffix||!result.transferDone||!(await fs.readFile(path.join(photos,'000-відбір.jpg'))).equals(await fs.readFile(path.join(photos,'000.jpg'))))throw Error('Transfer UI failed');
  if(!result.menuOpened||!result.bulkMenu||!result.stableImages||!result.correctCounts||!result.done||!result.twoTabs||!result.closedActive||!result.previewToolbar||!result.infoHidden||!result.galleryToolbar||!result.locked||!result.fixedModes||!result.restoredScroll||result.beforeScroll<=0||result.thumbnailInitiallyLoaded||result.compactColumns<=1||result.largeColumns!==1||!result.single||JSON.stringify(result.names)!==JSON.stringify(['078.jpg','079.jpg']))throw Error('Folder-wide filter, tabs or toolbar failed');
 }finally{ws?.close();if(child){child.kill();await sleep(1000)}await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:300})}
})().catch(e=>{console.error(e);process.exitCode=1});
