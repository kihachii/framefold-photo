const $=id=>document.getElementById(id), api=window.frame;
const palette=['transparent','#ef4545','#f5df35','#19cb65','#3855ef','#ed53c7','#51e4ed','#865329','#171717'];
const names=['Без кольору','Червоний','Жовтий','Зелений','Синій','Рожевий','Блакитний','Коричневий','Чорний'];
const annotationRevision=new Map();
const pendingAnnotations=new Map(),indexedFiles=new WeakSet(),indexStates=new WeakMap(),cardNodes=new Map();
const countCache=new WeakMap();
const labelFilters={
 color:{enabled:true,values:new Set([0,1,2,3,4,5,6,7,8])},
 rating:{enabled:true,values:new Set([0,1,2,3,4,5])}
};
function matchesLabelFilters(f){
 const restricted=(labelFilters.color.enabled&&labelFilters.color.values.size<9)||
  (labelFilters.rating.enabled&&labelFilters.rating.values.size<6);
 if(restricted&&!indexedFiles.has(f))return false;
 return (!labelFilters.color.enabled||labelFilters.color.values.has(f.color||0))&&
  (!labelFilters.rating.enabled||labelFilters.rating.values.has(f.rating||0));
}
let tabs=[],tab=null,reverse=false,selected=new Set(),anchor=null,view=null,visible=[],seq=0;
const el=(tag,cls,txt)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const status=s=>$('status').textContent=s;
function updateCounters(){
 const files=tab?.files;
 let counts=files&&countCache.get(files);
 if(!counts){
  counts={colors:Array(9).fill(0),ratings:Array(6).fill(0),total:0,marked:0,flagged:0,paths:new Set()};
  const {colors,ratings,paths}=counts;
  for(const f of files||[]){
   if(f.kind==='video')continue;
   counts.total++;paths.add(f.path);
   const color=Number(f.color)||0,rating=Number(f.rating)||0;
   if(color>0&&color<colors.length)colors[color]++;
   if(rating>0&&rating<ratings.length)ratings[rating]++;
   if(f.tagged)counts.flagged++;
   if(color>0||rating>0||f.tagged)counts.marked++;
  }
  if(files)countCache.set(files,counts);
 }
 const {colors,ratings,total,marked,flagged,paths}=counts;
 let chosen=0;for(const p of selected)if(paths.has(p))chosen++;
 const colorWords=['','червоних','жовтих','зелених','синіх','рожевих','блакитних','коричневих','чорних'];
 const breakdown=[];
 for(let i=1;i<colors.length;i++)if(colors[i])breakdown.push(colors[i]+' '+colorWords[i]);
 for(let i=1;i<ratings.length;i++)if(ratings[i])breakdown.push(ratings[i]+' фото '+('★'.repeat(i)));
 if(flagged)breakdown.push('⚑ '+flagged);
 $('libraryCounts').textContent='Вибрано '+chosen+' · У папці '+total+' · Усього позначено '+marked+
  (breakdown.length?' | '+breakdown.join(', '):'');
}
api.version().then(v=>{$('appVersion').textContent='v'+v}).catch(()=>{});
function labelStrip(f){
 const strip=el('div','labelStrip');
 updateLabelStrip(strip,f);
 return strip;
}
function updateLabelStrip(strip,f){
 const color=Number(f.color)||0, rating=Math.max(0,Math.min(5,Number(f.rating)||0));
 strip.style.setProperty('--label-color',palette[color]||'transparent');
 strip.classList.toggle('hasColor',color>0);
 strip.classList.toggle('lightLabel',[2,3,6].includes(color));
 strip.title=names[color||0]+' · Рейтинг '+rating;
 strip.setAttribute('aria-label',strip.title);
 strip.replaceChildren();
 for(let i=1;i<=5;i++)strip.append(el('span',i<=rating?'ratingMark filled':'ratingMark',i<=rating?'★':'·'));
}
function galleryTime(f){
 const time=f.captureTime??f.mtime;
 if(!Number.isFinite(time))return '';
 const date=new Date(time);
 return (f.captureTime==null?'Змінено · ':'')+date.toLocaleString('uk-UA',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
const lastFolderKey='framefold-last-folder';
function rememberFolder(t){if(!t)return;try{localStorage.setItem(lastFolderKey,JSON.stringify({root:t.root,recursive:t.recursive}))}catch{}}
async function restoreFolder(){try{let saved=JSON.parse(localStorage.getItem(lastFolderKey)||'null');if(!saved?.root)return;
 let ok=await openFolder(saved.root,!!saved.recursive,true);if(ok===false)status('Остання папка недоступна. Виберіть іншу папку.');
 }catch{}}

let thumbSize=420;
const thumbPending=new WeakSet();
const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);loadThumb(e.target)}},{root:$('workspace'),rootMargin:'400px'});
let thumbQueue=[],thumbActive=0;
function loadThumb(node){
 if(thumbPending.has(node)||Number(node.dataset.loadedSize)>=thumbSize)return;
 thumbPending.add(node);thumbQueue.push(node);pumpThumbs();
}
function pumpThumbs(){if(view)return;while(thumbActive<4&&thumbQueue.length){let node=thumbQueue.shift();if(!node.isConnected)continue;thumbActive++;
 const size=thumbSize;
 (async()=>{let data=await api.preview(node.dataset.path,size);if(data&&node.isConnected){let im=el('img');im.decoding='async';im.src=data;node.replaceChildren(im);node.dataset.loadedSize=size}})().catch(()=>{}).finally(()=>{
  thumbPending.delete(node);thumbActive--;
  if(node.isConnected&&size<thumbSize)observer.observe(node);
  pumpThumbs();
 })}}

async function openFolder(root,recursive=false,newTab=true){
 if(!root){
  let last=tab?.root;
  if(!last)try{last=JSON.parse(localStorage.getItem(lastFolderKey)||'null')?.root}catch{}
  let r=await api.choose('folder',last);if(!r.length)return;root=r[0];
 }
 let id=++seq;status('Читання папки…');try{let files=await api.scan(root,recursive);if(id!==seq)return;
 let t={root,files,recursive};if(newTab||!tab){tabs.push(t)}else{tabs[tabs.indexOf(tab)]=t}tab=t;rememberFolder(t);selected.clear();anchor=null;closeView();render();
 const active=$('tabs').querySelector('.tab.on');if(active)$('tabs').scrollLeft+=active.getBoundingClientRect().right-$('tabs').getBoundingClientRect().right;
 hydrate(files,id);status('Знайдено файлів: '+files.length);return true
 }catch(e){status('Помилка: '+e.message);return false}
}
function labelFilterActive(){
 return (labelFilters.color.enabled&&labelFilters.color.values.size<9)||
  (labelFilters.rating.enabled&&labelFilters.rating.values.size<6);
}
function updateIndexStatus(){
 const state=tab&&indexStates.get(tab.files),out=$('indexStatus');
 if(out)out.textContent=state&&!state.labelsDone?'Індексація позначок '+state.count+'/'+tab.files.length:'';
}
function flushIndexCards(files,state){
 if(!state.changed.size)return;
 const changed=state.changed;state.changed=new Set();
 countCache.delete(files);
 if(tab?.files!==files)return;
 const key=$('sort').value;
 refreshMarkedCards(changed,['rating','color'].includes(key)?{[key]:true}:{});
}
function scheduleIndexRender(files,state){
 if(tab?.files!==files||state.timer)return;
 state.timer=setTimeout(()=>{state.timer=null;flushIndexCards(files,state)},700);
}
function hydrate(files){
 if(indexStates.has(files))return indexStates.get(files).done;
 const state={count:0,labelsDone:false,done:null,changed:new Set(),timer:null};indexStates.set(files,state);
 const alive=()=>tabs.some(t=>t.files===files);
 state.done=(async()=>{
  let cursor=0;
  async function labelsWorker(){
   while(cursor<files.length&&alive()){
    const f=files[cursor++];let m;
    try{
     let revision;
     do{
      revision=annotationRevision.get(f.path);
      if(pendingAnnotations.has(f.path))await pendingAnnotations.get(f.path).catch(()=>{});
      m=await api.ratingInfo(f.path,true);
     }while(revision!==annotationRevision.get(f.path)&&alive());
     if(!alive())break;
     if(m){f.color=m.color;f.rating=m.rating;f.tagged=m.tagged;}
    }catch(e){console.warn('Label index:',f.path,e)}
    indexedFiles.add(f);countCache.delete(files);state.count++;
    if(tab?.files===files){
     state.changed.add(f.path);
     scheduleIndexRender(files,state);
     if(state.count%20===0||state.count===files.length)updateIndexStatus();
    }
   }
  }
  await Promise.all(Array.from({length:6},labelsWorker));
  state.labelsDone=true;updateIndexStatus();
  if(state.timer){clearTimeout(state.timer);state.timer=null}
  flushIndexCards(files,state);
  // Capture dates are indexed separately so label filters never wait for RAW previews.
  cursor=0;
  async function datesWorker(){
   while(cursor<files.length&&alive()){
    const f=files[cursor++];
    try{
     const m=await api.ratingInfo(f.path);
     f.captureTime=m.captureTime;
     const card=tab?.files===files?cardNodes.get(f.path):null,time=card?.querySelector('.captureTime');
     if(time)time.textContent=galleryTime(f);
    }catch{}
   }
  }
  await Promise.all(Array.from({length:4},datesWorker));
 if(tab?.files===files&&$('sort').value==='captureTime')refreshMarkedCards(new Set(files.map(f=>f.path)),{captureTime:true});
 })();
 updateIndexStatus();return state.done;
}
function activateTab(t){
 if(!t||tab===t)return;
 tab=t;rememberFolder(t);
 selected.clear();anchor=null;closeView();render();
}
function closeTab(t){
 const index=tabs.indexOf(t);if(index<0)return;
 const wasActive=tab===t;tabs.splice(index,1);
 if(wasActive){
  tab=tabs[index]||tabs[index-1]||null;
  if(tab){rememberFolder(tab)}
  selected.clear();anchor=null;closeView();
 }
 render();
}
function renderTabs(){
 const list=$('tabs'),scroll=list.scrollLeft;list.replaceChildren();
 for(const t of tabs){
  const item=el('div','tab'+(t===tab?' on':''));
  const name=t.root.split(/[\\/]/).filter(Boolean).pop()||t.root;
  const open=el('button','tabName',name),close=el('button','tabClose');
  close.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
  open.title=t.root;open.setAttribute('aria-current',t===tab?'page':'false');
  close.title='Закрити '+name;close.setAttribute('aria-label',close.title);
  open.onclick=()=>activateTab(t);close.onclick=()=>closeTab(t);
  item.onauxclick=e=>{if(e.button===1){e.preventDefault();closeTab(t)}};
  item.append(open,close);list.append(item);
 }
 list.scrollLeft=scroll;
}
function matchesGallery(f){
 const q=$('search').value.toLowerCase();
 return f.name.toLowerCase().includes(q)&&matchesLabelFilters(f);
}
function compareGalleryFiles(a,b){
 const key=$('sort').value,x=key==='captureTime'?(a.captureTime??a.mtime):a[key]??(key==='name'?'':0);
 const y=key==='captureTime'?(b.captureTime??b.mtime):b[key]??(key==='name'?'':0);
 return (typeof x==='string'?x.localeCompare(y,undefined,{numeric:true}):x-y)*(reverse?-1:1)||a.name.localeCompare(b.name,undefined,{numeric:true});
}
function createCard(f){
 const card=el('div','card'+(selected.has(f.path)?' selected':''));
 card.dataset.path=f.path;
 const thumb=el('div','thumb',f.kind==='video'?'▷ VIDEO':f.kind==='raw'?'RAW':'▧');thumb.dataset.path=f.path;
 const text=el('div','cardtext');text.append(el('div','filename',f.name),el('div','captureTime',galleryTime(f)),labelStrip(f));
 card.append(thumb,text);if(f.tagged)card.append(el('span','tag','⚑'));
 cardNodes.set(f.path,card);card.setAttribute('aria-selected',String(selected.has(f.path)));
 card.onclick=e=>{window.getSelection()?.removeAllRanges();$('grid').focus({preventScroll:true});select(f,e)};
 card.ondblclick=()=>showView(f);observer.observe(thumb);
 return card;
}
function render(){filmKey=null;renderTabs();
 visible=(tab?.files||[]).filter(matchesGallery).sort(compareGalleryFiles);
 observer.disconnect();thumbQueue=[];cardNodes.clear();let grid=$('grid');grid.replaceChildren();$('empty').hidden=!!visible.length;$('empty').querySelector('h2').textContent=tab?'Немає файлів для показу':'Робочий простір фотографа';
 for(const f of visible)grid.append(createCard(f));
 syncLabelControls();updateIndexStatus();updateCounters();
 status('Показано '+visible.length+' · Вибрано '+selected.size)
}
function refreshSelection(){
 document.querySelectorAll('.card').forEach(c=>{
  const active=selected.has(c.dataset.path);
  c.classList.toggle('selected',active);c.setAttribute('aria-selected',String(active));
 });
 updateCounters();
}
function select(f,e={}){
 if(e.shiftKey&&anchor){
  let a=visible.findIndex(x=>x.path===anchor),b=visible.indexOf(f);
  if(a>=0&&b>=0){
   if(!e.ctrlKey&&!e.metaKey)selected.clear();
   visible.slice(Math.min(a,b),Math.max(a,b)+1).forEach(x=>selected.add(x.path));
  }else{selected=new Set([f.path]);anchor=f.path}
 }else if(e.ctrlKey||e.metaKey){
  selected.has(f.path)?selected.delete(f.path):selected.add(f.path);anchor=f.path;
 }else{selected=new Set([f.path]);anchor=f.path}
 refreshSelection();
}
function selectAllVisible(){
 window.getSelection()?.removeAllRanges();
 selected=new Set(visible.map(f=>f.path));anchor=visible[0]?.path||null;
 refreshSelection();
}
// Use the physical A key so the shortcut also works with Ukrainian layouts.
window.addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey||e.code!=='KeyA')return;
 if(document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
 if(view||!tab)return;
 e.preventDefault();e.stopImmediatePropagation();selectAllVisible();
},true);
function refreshMarkedCards(marked,patch){
 const affected=(tab?.files||[]).filter(f=>marked.has(f.path));
 const grid=$('grid'),key=$('sort').value;
 let membershipChanged=false;
 for(const f of affected){
  const card=cardNodes.get(f.path),show=matchesGallery(f);
  if(!!card!==show)membershipChanged=true;
  if(card&&show){
   const strip=card.querySelector('.labelStrip');if(strip)updateLabelStrip(strip,f);
   const tag=card.querySelector('.tag');
   if(f.tagged&&!tag)card.append(el('span','tag','⚑'));
   else if(!f.tagged&&tag)tag.remove();
  }
 }
 if(membershipChanged||Object.hasOwn(patch,key)){
  const next=(tab?.files||[]).filter(matchesGallery).sort(compareGalleryFiles);
  const nextPaths=new Set(next.map(f=>f.path));
  for(const f of affected){
   const card=cardNodes.get(f.path);
   if(card&&!nextPaths.has(f.path)){
    observer.unobserve(card.querySelector('.thumb'));card.remove();cardNodes.delete(f.path);
   }
  }
  let following=null;
  for(let i=next.length-1;i>=0;i--){
   const f=next[i];let card=cardNodes.get(f.path);
   if(marked.has(f.path)){
    if(!card)card=createCard(f);
    if(card.parentNode!==grid||card.nextElementSibling!==following)grid.insertBefore(card,following);
   }
   if(card)following=card;
  }
  visible=next;$('empty').hidden=!!visible.length;
  status('Показано '+visible.length+' · Вибрано '+selected.size);
 }
 syncLabelControls();updateCounters();
}
async function mark(patch,targets=selected){
 const paths=[...targets];if(!paths.length)return;
 const marked=new Set(paths);
 for(const p of paths)annotationRevision.set(p,(annotationRevision.get(p)||0)+1);
 const saving=api.annotate(paths,patch);
 for(const p of paths)pendingAnnotations.set(p,saving);
 for(const t of tabs){
  let changed=false;
  for(const f of t.files)if(marked.has(f.path)){Object.assign(f,patch);changed=true}
  if(changed)countCache.delete(t.files);
 }
 refreshMarkedCards(marked,patch);
 if(view){
  updateViewMeta();
  for(const button of $('filmstrip').children){
   const path=button.querySelector('img')?.dataset.path;
   if(!marked.has(path))continue;
   const item=filmFiles.find(f=>f.path===path),strip=button.querySelector('.labelStrip');
   if(item&&strip)updateLabelStrip(strip,item);
  }
 }
 try{
  const result=await saving;
  if(result?.errors?.length)status('Не вдалося записати XMP: '+result.errors.join(' | '));
 }catch(e){status('Помилка збереження XMP: '+e.message)}
 finally{for(const p of paths)if(pendingAnnotations.get(p)===saving)pendingAnnotations.delete(p)}
}
function updateViewMeta(){if(view)$('viewmeta').textContent=view.name+' · '+('★'.repeat(view.rating||0))+' · '+names[view.color||0]}
const photoMetadata=new Map();
function formatPhotoValue(value){
 if(value===undefined||value===null||value==='')return '';
 if(Array.isArray(value))return value.map(formatPhotoValue).join(', ');
 if(typeof value==='object')return value.rawValue||value.value||value.toISOString||'';
 return String(value);
}
async function showPhotoInfo(f){
 const body=$('photoInfoBody');body.textContent='Завантаження…';
 let job=photoMetadata.get(f.path);
 if(!job){job=api.meta(f.path).catch(()=>({}));photoMetadata.set(f.path,job);
  if(photoMetadata.size>200)photoMetadata.delete(photoMetadata.keys().next().value)}
 const m=await job;if(view!==f)return;
 const date=formatPhotoValue(m.DateTimeOriginal||m.CreateDate);
 const match=date.match(/(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}:\d{2}:\d{2})/);
 const rows=[
 ['Файл',f.name],['Дата',match?match[3]+'.'+match[2]+'.'+match[1]:date],['Час',match?match[4]:''],
 ['Камера',m.Model],['Серійний №',m.SerialNumber||m.InternalSerialNumber],['Прошивка',m.FirmwareVersion],
 ['Кадр',m.FileNumber||m.ImageNumber],
 ['Об’єктив',m.LensModel||m.LensID],['Фокусна відстань',m.FocalLength],['ISO',m.ISO],
 ['Діафрагма',m.FNumber?'f/'+m.FNumber:''],['Витримка',m.ExposureTime],
 ['Експокорекція',m.ExposureCompensation],['Спалах',m.Flash],['Режим',m.ExposureMode||m.ExposureProgram],
 ['Фокус',m.FocusMode||m.AFMode],['Баланс білого',m.WhiteBalance],['Колірний профіль',m.ProfileDescription||m.ColorSpace],
 ['Контраст',m.Contrast],['Різкість',m.Sharpness||m.Sharpening],
 ['Ширина',m.ImageWidth||m.ExifImageWidth],['Висота',m.ImageHeight||m.ExifImageHeight],
 ['Широта',m.GPSLatitude],['Довгота',m.GPSLongitude],['Формат',f.ext.toUpperCase()],['Розмір',Math.round(f.size/1024)+' КБ']
 ];
 const list=el('div','photoDetails');for(const [label,value] of rows){
  const text=formatPhotoValue(value);if(!text)continue;
  const row=el('div','photoDetailRow');row.append(el('span','detailLabel',label+': '),el('span','detailValue',text));list.append(row);
 }
 body.replaceChildren(list);
}
// Keep decoded images alive so adjacent frames can be displayed immediately.
const decoded=new Map(), pending=new Map();
let viewRequest=0,preloadQueue=[],preloadRunning=false,lastIndex=-1,galleryScroll=0;
const previewSize=()=>Math.min(4096,Math.max(1600,Math.ceil(Math.max($('workspace').clientWidth,$('workspace').clientHeight)*window.devicePixelRatio/256)*256));
const imageKey=(f,size)=>f.path+'|'+f.mtime+'|'+size;
function touch(key){let entry=decoded.get(key);if(entry){decoded.delete(key);decoded.set(key,entry)}return entry}
function trimDecoded(){let bytes=0;for(const im of decoded.values())bytes+=im.naturalWidth*im.naturalHeight*4;
 for(const [key,im] of decoded){if(bytes<=256*1024*1024&&decoded.size<=8)break;if(im===$('big'))continue;bytes-=im.naturalWidth*im.naturalHeight*4;decoded.delete(key)}}
function getDecoded(f,size){const key=imageKey(f,size),hit=touch(key);if(hit)return Promise.resolve(hit);if(pending.has(key))return pending.get(key);
 const job=(async()=>{const url=await api.preview(f.path,size);if(!url)return null;const im=new Image();im.decoding='async';im.crossOrigin='anonymous';im.src=url;try{await im.decode()}catch{return null}decoded.set(key,im);trimDecoded();return im})().catch(()=>null).finally(()=>pending.delete(key));
 pending.set(key,job);return job
}
function scheduleNeighbors(index,size){
 const direction=lastIndex<0||index>=lastIndex?1:-1;lastIndex=index;
 preloadQueue=[1,-1,2,-2,3].map(n=>filmFiles[index+n*direction]).filter(Boolean).map(f=>({f,size}));
 if(!preloadRunning)runPreload()
}
async function runPreload(){preloadRunning=true;try{while(preloadQueue.length){let {f,size}=preloadQueue.shift();await getDecoded(f,size);await new Promise(r=>setTimeout(r,0))}}finally{preloadRunning=false}}
function displayImage(im){const old=$('big');if(old===im)return;im.id='big';old.removeAttribute('id');old.replaceWith(im);applyViewTransform();drawHistogram(im);if(view?.crop)requestAnimationFrame(()=>drawCrop({x:view.crop.x,y:view.crop.y},{x:view.crop.x+view.crop.width,y:view.crop.y+view.crop.height}))}
async function showView(f){
 if(!view){
  galleryScroll=$('workspace').scrollTop;
  $('workspace').classList.add('viewerOpen');$('workspace').scrollTop=0;
 }
 cropBox?.remove();cropBox=null;const request=++viewRequest,size=previewSize();view=f;select(f);$('viewer').hidden=false;$('viewname').textContent=f.name;updateViewMeta();
 syncLabelControls();syncViewModes();
 showPhotoInfo(f);renderFilmstrip(f);
 const hit=touch(imageKey(f,size));if(hit){displayImage(hit);scheduleNeighbors(filmFiles.indexOf(f),size);return}
 const loading=getDecoded(f,size);scheduleNeighbors(filmFiles.indexOf(f),size);
 // Keep the current frame visible until the replacement has been decoded.
 const im=await loading;if(request!==viewRequest||view!==f)return;
 if(im)displayImage(im);else{const old=$('big');old.removeAttribute('src');status('Прев’ю недоступне для цього файлу')}
}
function closeView(){
 const wasOpen=!!view;
 cropBox?.remove();cropBox=null;view=null;viewRequest++;preloadQueue=[];lastIndex=-1;
 $('viewer').hidden=true;$('workspace').classList.remove('viewerOpen');
 if(wasOpen)$('workspace').scrollTop=galleryScroll;
 syncLabelControls();syncViewModes();pumpThumbs();
}
function syncViewModes(){
 $('gridMode').classList.toggle('modeActive',!view);
 $('previewMode').classList.toggle('modeActive',!!view);
 $('gridMode').setAttribute('aria-pressed',String(!view));
 $('previewMode').setAttribute('aria-pressed',String(!!view));
}
function step(n){if(view){const f=filmFiles[filmFiles.indexOf(view)+n];if(f)showView(f);return}let idx=visible.indexOf(view);if(idx<0&&selected.size)idx=visible.findIndex(f=>selected.has(f.path));let f=visible[idx+n];if(f){if(view)showView(f);else{select(f);document.querySelectorAll('.card')[idx+n]?.scrollIntoView({block:'nearest'})}}}
function modal(title){let body=$('dialogbody');body.replaceChildren(el('h2','',title));$('dialog').showModal();return body}
function action(body,label,fn){let b=el('button','menuitem',label);b.type='button';b.onclick=async()=>{try{await fn()}catch(e){status('Помилка: '+e.message)}};body.append(b)}
function field(body,label,value=''){let l=el('label','',label),i=el('input');i.value=value;l.append(i);body.append(l);return i}
$('open').onclick=$('emptyOpen').onclick=()=>openFolder();


$('search').oninput=render;$('sort').onchange=render;$('reverse').onclick=()=>{reverse=!reverse;$('reverse').textContent=reverse?'↓':'↑';render()};
function applyGalleryZoom(){
 const workspace=$('workspace'),grid=$('grid'),value=Number($('zoom').value);
 const available=Math.max(90,workspace.clientWidth-12);
 const tile=Math.round(90*Math.pow(available/90,value/100));
 const columns=Math.max(1,Math.floor((available+5)/(tile+5)));
 grid.style.setProperty('--tile',tile+'px');
 grid.style.setProperty('--single-height',Math.max(100,workspace.clientHeight-65)+'px');
 grid.classList.toggle('singleColumn',columns===1);
 $('zoomColumns').textContent=columns+' в ряд';
 const nextSize=Math.min(2048,Math.max(420,Math.ceil(tile*window.devicePixelRatio/420)*420));
 if(nextSize!==thumbSize){
  thumbSize=nextSize;
  grid.querySelectorAll('.thumb[data-loaded-size]').forEach(node=>{
   if(Number(node.dataset.loadedSize)<thumbSize)observer.observe(node);
  });
 }
}
try{
 const saved=localStorage.getItem('framefold-gallery-zoom');
 if(saved!==null&&Number(saved)>=0&&Number(saved)<=100)$('zoom').value=saved;
}catch{}
$('zoom').oninput=()=>{
 applyGalleryZoom();
 try{localStorage.setItem('framefold-gallery-zoom',$('zoom').value)}catch{}
};
new ResizeObserver(applyGalleryZoom).observe($('workspace'));
applyGalleryZoom();
$('gridMode').onclick=closeView;$('previewMode').onclick=()=>{if(view)return;let f=visible.find(f=>selected.has(f.path))||visible[0];if(f)showView(f)};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('closeView').onclick=closeView;
async function openMetadata(){let f=view||tab?.files.find(f=>selected.has(f.path));if(!f){status('Виберіть фотографію');return}let b=modal('Метадані · '+f.name);let pre=el('pre','','Завантаження…');b.append(pre);let m=await api.meta(f.path);pre.textContent=JSON.stringify(m,null,2);let fields={};for(let [k,l] of Object.entries({Title:'Назва',Description:'Опис',Subject:'Ключові слова (через кому)',Creator:'Автор',Copyright:'Авторське право',City:'Місто',Country:'Країна'}))fields[k]=field(b,l,Array.isArray(m[k])?m[k].join(', '):m[k]||'');
 action(b,'Зберегти поля в XMP для вибраних',async()=>{let data={};for(let [k,i] of Object.entries(fields))if(i.value)data[k]=['Subject','Creator'].includes(k)?i.value.split(',').map(s=>s.trim()):i.value;let errors=await api.xmp([...selected],data);status(errors.length?errors.join(' | '):'XMP збережено');$('dialog').close()})};
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();openFolder();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!view){e.preventDefault();selectAllVisible();return}
 if(e.shiftKey&&/^Digit[0-5]$/.test(e.code)){e.preventDefault();mark({rating:Number(e.code.slice(-1))});return}
 if(/^[0-8]$/.test(e.key)){e.preventDefault();mark({color:Number(e.key)});return}
 if(e.code==='Space'){e.preventDefault();if(view)closeView();else{let f=visible.find(f=>selected.has(f.path));if(f)showView(f)}return}
 if(e.key.toLowerCase()==='t'){let f=view||tab?.files.find(f=>selected.has(f.path));if(f)mark({tagged:!f.tagged});return}
 if(e.key==='Escape'){closeView();return}if(e.key==='Enter'&&!view){let f=visible.find(f=>selected.has(f.path));if(f)showView(f);return}
 if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key)){e.preventDefault();step(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)}
});
document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>{e.preventDefault();let f=e.dataTransfer.files[0];if(f){let p=api.droppedPath(f);if(p)openFolder(p)}});



$('minWindow').onclick=()=>api.windowControl('minimize');
$('maxWindow').onclick=()=>api.windowControl('maximize');
$('closeWindow').onclick=()=>api.windowControl('close');


const updateDialog=$('updateDialog');
window.updates.onState(state=>{
 if(state.stage==='current')return;
 if(!updateDialog.open)updateDialog.showModal();
 $('updateButtons').hidden=state.stage!=='available';
 $('updateProgressArea').hidden=!['downloading','installing'].includes(state.stage);
 $('dismissUpdate').hidden=state.stage!=='error';
 updateDialog.oncancel=e=>{if(state.stage==='downloading'||state.stage==='installing')e.preventDefault()};
 if(state.stage==='available'){$('updateTitle').textContent='Доступне оновлення';$('updateText').textContent='Версія '+state.version+' готова до встановлення.'}
 if(state.stage==='downloading'){$('updateTitle').textContent='Оновлення Framefold';$('updateText').textContent='Завантаження оновлення…';
  if(window.updates.platform==='darwin'){$('updateProgress').removeAttribute('value');$('updatePercent').textContent='Підготовка'}
  else{$('updateProgress').value=state.percent||0;$('updatePercent').textContent=(state.percent||0)+'%'}}
 if(state.stage==='installing'){$('updateTitle').textContent='Встановлення';$('updateText').textContent='Framefold автоматично перезапуститься.';$('updateProgress').value=100;$('updatePercent').textContent='100%'}
 if(state.stage==='error'){$('updateTitle').textContent='Не вдалося оновити';$('updateText').textContent=state.message}
});
$('beginUpdate').onclick=()=>window.updates.begin();
$('laterUpdate').onclick=$('dismissUpdate').onclick=()=>updateDialog.close();

let zoomFactor=1,rotation=0,compare=false,filmGeneration=0,panX=0,panY=0;
function applyViewTransform(){
 const image=$('big');if(!image)return;
 if(zoomFactor<=1){panX=0;panY=0}
 const stage=document.querySelector('.viewimage'),turned=rotation%180!==0;
 const width=(turned?image.offsetHeight:image.offsetWidth)*zoomFactor;
 const height=(turned?image.offsetWidth:image.offsetHeight)*zoomFactor;
 const limitX=Math.max(0,(width-stage.clientWidth)/2),limitY=Math.max(0,(height-stage.clientHeight)/2);
 panX=Math.max(-limitX,Math.min(limitX,panX));panY=Math.max(-limitY,Math.min(limitY,panY));
 image.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoomFactor+') rotate('+rotation+'deg)';
}
let filmFiles=[],filmKey=null,filmQueue=[],filmActive=0;
const filmObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){filmObserver.unobserve(e.target);filmQueue.push(e.target)}
 pumpFilm();
},{root:$('filmstrip'),rootMargin:'300px'});
function pumpFilm(){
 while(filmActive<4&&filmQueue.length){
  const im=filmQueue.shift();if(!im.isConnected)continue;
  filmActive++;
  api.preview(im.dataset.path,180).then(url=>{if(url&&im.isConnected)im.src=url})
   .catch(()=>{}).finally(()=>{filmActive--;pumpFilm()});
 }
}
function folderFilmFiles(){
 const key=$('sort').value;
 return [...(tab?.files||[])].filter(f=>f.kind!=='video'||f===view).sort((a,b)=>{
  const x=key==='captureTime'?(a.captureTime??a.mtime):a[key]??(key==='name'?'':0);
  const y=key==='captureTime'?(b.captureTime??b.mtime):b[key]??(key==='name'?'':0);
  return (typeof x==='string'?x.localeCompare(y,undefined,{numeric:true}):x-y)*(reverse?-1:1)||a.name.localeCompare(b.name,undefined,{numeric:true});
 });
}
function renderFilmstrip(f){
 const strip=$('filmstrip'),key=[tab,$('sort').value,reverse,tab?.files.length].map((v,i)=>i===0?String(v?.root):String(v)).join('|');
 if(filmKey!==key||!strip.children.length){
  filmKey=key;filmFiles=folderFilmFiles();filmObserver.disconnect();filmQueue=[];strip.replaceChildren();
  const fragment=document.createDocumentFragment();
  for(const item of filmFiles){
   const b=el('button','filmItem'),im=el('img');b.title=item.name;im.dataset.path=item.path;im.alt='';
   b.append(im,el('span','filmName',item.name),labelStrip(item));b.onclick=()=>showView(item);fragment.append(b);
  }
  strip.append(fragment);
  strip.querySelectorAll('img').forEach(im=>filmObserver.observe(im));
 }
 for(let i=0;i<strip.children.length;i++)strip.children[i].classList.toggle('active',filmFiles[i]===f);
 const active=strip.querySelector('.active');
 if(active){
  const r=active.getBoundingClientRect(),sr=strip.getBoundingClientRect();
  if(r.left<sr.left||r.right>sr.right)strip.scrollLeft+=r.left-sr.left-(sr.width-r.width)/2;
 }
 zoomFactor=1;rotation=0;panX=0;panY=0;applyViewTransform();
 if(compare)updateCompare(f);
}
$('filmstrip').addEventListener('wheel',e=>{
 if(e.ctrlKey)return;
 e.preventDefault();e.stopPropagation();
 const unit=e.deltaMode===1?16:e.deltaMode===2?$('filmstrip').clientWidth:1;
 $('filmstrip').scrollLeft+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*unit;
},{passive:false});
document.querySelector('.viewimage').addEventListener('wheel',e=>{
 e.preventDefault();e.stopPropagation();if(!view||cropActive)return;
 const stage=e.currentTarget,r=stage.getBoundingClientRect();
 const unit=e.deltaMode===1?16:e.deltaMode===2?r.height:1;
 const next=Math.max(1,Math.min(5,zoomFactor*Math.exp(-e.deltaY*unit*0.002)));
 const ratio=next/zoomFactor,x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
 panX=x-(x-panX)*ratio;panY=y-(y-panY)*ratio;zoomFactor=next;
 applyViewTransform();
},{passive:false});
async function updateCompare(f){
 let image=$('compareImage');if(!compare){image?.remove();return}
 if(!image){image=el('img','compareImage');image.id='compareImage';document.querySelector('.viewimage').append(image)}
 const next=filmFiles[filmFiles.indexOf(f)+1]||filmFiles[filmFiles.indexOf(f)-1];
 if(next){let url=await api.preview(next.path,2400);if(compare&&view===f&&url)image.src=url}
}
$('zoomIn').onclick=()=>{zoomFactor=Math.min(5,zoomFactor+.25);applyViewTransform()};
$('zoomOut').onclick=()=>{zoomFactor=Math.max(1,zoomFactor-.25);applyViewTransform()};
$('fitView').onclick=()=>{zoomFactor=1;rotation=0;applyViewTransform()};
$('rotateView').onclick=()=>{rotation=(rotation+90)%360;applyViewTransform()};
$('compareView').onclick=()=>{compare=!compare;$('compareView').classList.toggle('active',compare);$('previewSingleMode')?.classList.toggle('active',!compare);if(view)updateCompare(view)};
function syncLabelControls(){
 const preview=!!view;
 for(const kind of ['color','rating']){
  const state=labelFilters[kind],checkbox=$(kind+'FilterEnabled');
  $(kind+'Group').classList.toggle('assignMode',preview);
  checkbox.checked=state.enabled;
  for(const button of $(kind+'Keys').children){
   const n=Number(button.dataset.value);
   const active=preview?(view[kind]||0)===n:state.enabled&&state.values.has(n);
   button.classList.toggle('keyActive',active);
   button.setAttribute('aria-pressed',String(active));
   button.disabled=!preview&&!state.enabled;
  }
 }
}
function changeLabelFilter(){
 selected.clear();anchor=null;render();
}
for(const kind of ['rating','color']){
 const checkbox=$(kind+'FilterEnabled');
 checkbox.onchange=()=>{labelFilters[kind].enabled=checkbox.checked;changeLabelFilter()};
 const values=kind==='color'?[1,2,3,4,5,6,7,8,0]:[0,1,2,3,4,5];
 for(const n of values){
  const b=el('button',kind==='color'?'colorKey':'ratingKey',kind==='rating'?n+'★':'');
  b.type='button';b.dataset.value=n;
  b.title=kind==='color'?names[n]+' ('+n+')':'Рейтинг '+n;
  b.setAttribute('aria-label',b.title);
  if(kind==='color')b.style.setProperty('--swatch',palette[n]);
  b.onclick=()=>{
   if(view){mark({[kind]:n},[view.path]).catch(e=>status('Помилка: '+e.message));return}
   const values=labelFilters[kind].values;
   values.has(n)?values.delete(n):values.add(n);changeLabelFilter();
  };
  $(kind+'Keys').append(b);
 }
}
$('previewInfo').onclick=()=>{
 const panel=document.querySelector('.photoInfo');panel.hidden=!panel.hidden;
 $('previewInfo').classList.toggle('active',!panel.hidden);
 $('previewInfo').setAttribute('aria-pressed',String(!panel.hidden));
};
$('previewCopy').onclick=async()=>{if(!view)return;let r=await api.choose('folder');if(r.length){let result=await api.files('copy',[view.path],r[0]);status(result.some(x=>x.error)?result[0].error:'Скопійовано')}};
$('previewTrash').onclick=()=>{if(!view)return;let f=view,b=modal('Перемістити фото до кошика?');b.append(el('p','',f.name));action(b,'До кошика',async()=>{let r=await api.trash([f.path]);$('dialog').close();if(r.some(x=>x.error)){status(r[0].error);return}closeView();if(tab)await openFolder(tab.root,tab.recursive,false)})};
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(e.key==='['||e.key===']'){if(view){rotation=(rotation+(e.key===']'?90:270))%360;applyViewTransform()}}
 if(e.key.toLowerCase()==='f'&&view){if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{})}
});

function drawHistogram(image){
 try{
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,128,128);
  const data=ctx.getImageData(0,0,128,128).data,bins=new Array(256).fill(0);
  for(let i=0;i<data.length;i+=4)bins[Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])]++;
  const out=$('histogram'),c=out.getContext('2d'),max=Math.max(...bins.slice(1,255),1);c.clearRect(0,0,out.width,out.height);c.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  bins.forEach((n,i)=>{let h=Math.min(out.height,n/max*out.height);c.fillRect(i*out.width/256,out.height-h,1,h)});
 }catch{}
}
window.addEventListener('framefold-theme-change',()=>{if(view&&$('big').naturalWidth)drawHistogram($('big'))});
let cropActive=false,cropStart=null,cropBox=null;
function cropPoint(e){
 const r=$('big').getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}
}
function drawCrop(a,b){
 const stage=document.querySelector('.viewimage'),r=$('big').getBoundingClientRect(),s=stage.getBoundingClientRect();
 if(!cropBox){cropBox=el('div','cropBox');stage.append(cropBox)}
 Object.assign(cropBox.style,{left:r.left-s.left+Math.min(a.x,b.x)*r.width+'px',top:r.top-s.top+Math.min(a.y,b.y)*r.height+'px',width:Math.abs(a.x-b.x)*r.width+'px',height:Math.abs(a.y-b.y)*r.height+'px'});
}
$('cropView').onclick=()=>{
 cropActive=!cropActive;$('cropView').classList.toggle('active',cropActive);
 if(!cropActive){cropBox?.remove();cropBox=null;cropStart=null}
 else status('Протягніть по фото для кадрування');
};
const stage=document.querySelector('.viewimage');
stage.addEventListener('pointerdown',e=>{if(!cropActive||!view||e.target!==$('big'))return;cropStart=cropPoint(e);stage.setPointerCapture(e.pointerId);drawCrop(cropStart,cropStart)});
stage.addEventListener('pointermove',e=>{if(cropStart)drawCrop(cropStart,cropPoint(e))});
stage.addEventListener('pointerup',async e=>{
 if(!cropStart||!view)return;let a=cropStart,b=cropPoint(e);cropStart=null;cropActive=false;$('cropView').classList.remove('active');
 let crop={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};
 cropBox?.remove();cropBox=null;if(crop.width<.02||crop.height<.02)return;
 await api.annotate([view.path],{crop});view.crop=crop;drawCrop({x:crop.x,y:crop.y},{x:crop.x+crop.width,y:crop.y+crop.height});status('Рамку кадрування збережено локально');
});
function setupPreviewToolbar(){
 const icons={
  prev:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  next:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  zoomIn:'<path d="M5 12h14m-7-7v14"/>',
  zoomOut:'<path d="M5 12h14"/>',
  left:'<path d="M4 10h10a6 6 0 0 1 0 12M4 10l5-5M4 10l5 5"/>',
  right:'<path d="M20 10H10a6 6 0 0 0 0 12m10-12-5-5m5 5-5 5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5H5v11"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7"/>',
  grid:'<path d="M4 5h16v14H4zM4 10h16M4 15h16M9 5v14m6-14v14"/>',
  single:'<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14"/>',
  compare:'<rect x="3" y="5" width="8" height="14"/><rect x="13" y="5" width="8" height="14"/>',
  crop:'<path d="M7 3v14h14M3 7h14v14"/>',
  fit:'<path d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/>',
  full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>'
 };
 const bar=document.querySelector('.viewbar'),make=(id,title)=>{
  const b=el('button');b.id=id;b.title=title;b.type='button';bar.append(b);return b;
 };
 make('rotateLeft','Повернути ліворуч').onclick=()=>{rotation=(rotation+270)%360;applyViewTransform()};
 make('previewSingleMode','Одне фото').onclick=()=>{compare=false;$('compareView').classList.remove('active');$('previewSingleMode').classList.add('active');if(view)updateCompare(view)};
 make('fullView','На весь екран').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>{})};
 $('closeView').title='Контактний аркуш';
 const mapping={prev:'prev',next:'next',zoomIn:'zoomIn',zoomOut:'zoomOut',rotateLeft:'left',rotateView:'right',
  previewInfo:'info',previewCopy:'copy',previewTrash:'trash',closeView:'grid',previewSingleMode:'single',
  compareView:'compare',cropView:'crop',fitView:'fit',fullView:'full',gridMode:'grid',previewMode:'single'};
 const ns='http://www.w3.org/2000/svg';
 for(const [id,icon] of Object.entries(mapping)){
  const b=$(id),svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML=icons[icon];
  if(!b.title)b.title=id==='next'?'Наступне фото':id==='gridMode'?'Галерея':'Перегляд фото';
  b.setAttribute('aria-label',b.title);b.replaceChildren(svg);
 }
 const order=['prev','next','zoomIn','zoomOut','rotateLeft','rotateView','previewInfo','previewCopy','previewTrash',
  'closeView','previewSingleMode','compareView','cropView','fitView','fullView'];
 for(const id of order)bar.append($(id));
 bar.append($('viewname'));
 $('previewInfo').title='Показати або сховати інформацію про фото';
 $('previewInfo').setAttribute('aria-label',$('previewInfo').title);
 $('previewSingleMode').classList.toggle('active',!compare);
 $('previewInfo').classList.add('active');$('previewInfo').setAttribute('aria-pressed','true');
}
setupPreviewToolbar();
syncViewModes();
render();
restoreFolder();
