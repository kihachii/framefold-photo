const $=id=>document.getElementById(id), api=window.frame;
const palette=['transparent','#ef4545','#f5df35','#19cb65','#3855ef','#ed53c7','#51e4ed','#865329','#171717'];
const names=['Без кольору','Червоний','Жовтий','Зелений','Синій','Рожевий','Блакитний','Коричневий','Чорний'];
let tabs=[],tab=null,filter='all',reverse=false,selected=new Set(),anchor=null,view=null,visible=[],seq=0;
const el=(tag,cls,txt)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const status=s=>$('status').textContent=s;
function galleryTime(f){
 const time=f.captureTime??f.mtime;
 if(!Number.isFinite(time))return '';
 const date=new Date(time);
 return (f.captureTime==null?'Змінено · ':'')+date.toLocaleString('uk-UA',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
const lastFolderKey='framefold-last-folder';
function rememberFolder(t){if(!t)return;try{localStorage.setItem(lastFolderKey,JSON.stringify({root:t.root,recursive:t.recursive}))}catch{}}
async function restoreFolder(){try{let saved=JSON.parse(localStorage.getItem(lastFolderKey)||'null');if(!saved?.root)return;
 $('recursive').checked=!!saved.recursive;let ok=await openFolder(saved.root,!!saved.recursive,true);if(ok===false)status('Остання папка недоступна. Виберіть іншу папку.');
 }catch{}}

const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);loadThumb(e.target)}},{root:$('workspace'),rootMargin:'400px'});
let thumbQueue=[],thumbActive=0;
function loadThumb(node){thumbQueue.push(node);pumpThumbs()}
function pumpThumbs(){if(view)return;while(thumbActive<4&&thumbQueue.length){let node=thumbQueue.shift();if(!node.isConnected)continue;thumbActive++;
 (async()=>{let data=await api.preview(node.dataset.path,420);if(data&&node.isConnected){let im=el('img');im.decoding='async';im.src=data;node.replaceChildren(im)}})().catch(()=>{}).finally(()=>{thumbActive--;pumpThumbs()})}}

async function openFolder(root,recursive=$('recursive').checked,newTab=true){
 if(!root){let r=await api.choose('folder');if(!r.length)return;root=r[0]}
 let id=++seq;status('Читання папки…');try{let files=await api.scan(root,recursive);if(id!==seq)return;
 let t={root,files,recursive};if(newTab||!tab){tabs.push(t)}else{tabs[tabs.indexOf(tab)]=t}tab=t;rememberFolder(t);selected.clear();anchor=null;closeView();render();hydrate(files,id);status('Знайдено файлів: '+files.length);return true
 }catch(e){status('Помилка: '+e.message);return false}
}
async function hydrate(files,id){let cursor=0;async function worker(){while(cursor<files.length&&id===seq){let f=files[cursor++];if(f.captureTime!==undefined)continue;let m=await api.ratingInfo(f.path);if(id!==seq)break;for(let [k,v] of Object.entries(m))if(f[k]===undefined)f[k]=v;if(id===seq){let card=[...document.querySelectorAll('.card')].find(c=>c.dataset.path===f.path);if(card){let time=card.querySelector('.captureTime');if(time)time.textContent=galleryTime(f);let stars=card.querySelector('.stars');if(stars)stars.textContent='★'.repeat(f.rating||0)||'☆☆☆☆☆';if(f.color&&!card.querySelector('.dot')){let d=el('i','dot');d.style.background=palette[f.color];card.querySelector('.sub').append(d)}}}}}await Promise.all(Array.from({length:4},worker));if(id===seq&&(filter==='rated'||filter.startsWith('color')||$('sort').value==='rating'||$('sort').value==='color'||$('sort').value==='captureTime'))render()}
function renderTabs(){$('tabs').replaceChildren();tabs.forEach((t,i)=>{let b=el('button','tab'+(t===tab?' on':''),t.root.split(/[\\/]/).filter(Boolean).pop()||t.root);b.title=t.root;b.onclick=()=>{tab=t;rememberFolder(t);$('recursive').checked=t.recursive;selected.clear();closeView();render()};b.oncontextmenu=e=>{e.preventDefault();tabs.splice(i,1);if(tab===t)tab=tabs[Math.max(0,i-1)]||null;selected.clear();closeView();render()};$('tabs').append(b)})}
function render(){renderTabs();$('folder').textContent=tab?.root||'';$('total').textContent=tab?.files.length||0;
 let q=$('search').value.toLowerCase();visible=(tab?.files||[]).filter(f=>f.name.toLowerCase().includes(q)&&(filter==='all'||filter==='rated'&&f.rating>0||filter==='tagged'&&f.tagged||filter===f.kind||filter==='color'+f.color));
 let key=$('sort').value;visible.sort((a,b)=>{let x=key==='captureTime'?(a.captureTime??a.mtime):a[key]??(key==='name'?'':0),y=key==='captureTime'?(b.captureTime??b.mtime):b[key]??(key==='name'?'':0);return (typeof x==='string'?x.localeCompare(y,undefined,{numeric:true}):x-y)*(reverse?-1:1)||a.name.localeCompare(b.name,undefined,{numeric:true})});
 observer.disconnect();thumbQueue=[];let grid=$('grid');grid.replaceChildren();$('empty').hidden=!!visible.length;$('empty').querySelector('h2').textContent=tab?'Немає файлів для показу':'Робочий простір фотографа';
 for(const f of visible){let card=el('div','card'+(selected.has(f.path)?' selected':''));card.dataset.path=f.path;let thumb=el('div','thumb',f.kind==='video'?'▷ VIDEO':f.kind==='raw'?'RAW':'▧');thumb.dataset.path=f.path;let text=el('div','cardtext');text.append(el('div','filename',f.name));text.append(el('div','captureTime',galleryTime(f)));let sub=el('div','sub');sub.append(el('span','stars','★'.repeat(f.rating||0)||'☆☆☆☆☆'));if(f.color){let d=el('i','dot');d.style.background=palette[f.color];sub.append(d)}sub.append(el('span','',f.ext.toUpperCase()));text.append(sub);card.append(thumb,text);if(f.tagged)card.append(el('span','tag','⚑'));
 card.onclick=e=>select(f,e);card.ondblclick=()=>showView(f);grid.append(card);observer.observe(thumb)}
 document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter));document.querySelectorAll('[data-color]').forEach(b=>b.classList.toggle('active','color'+b.dataset.color===filter));status('Показано '+visible.length+' · Вибрано '+selected.size)
}
function select(f,e={}){if(e.shiftKey&&anchor){let a=visible.findIndex(x=>x.path===anchor),b=visible.indexOf(f);if(a>=0){if(!e.ctrlKey&&!e.metaKey)selected.clear();visible.slice(Math.min(a,b),Math.max(a,b)+1).forEach(x=>selected.add(x.path))}}else if(e.ctrlKey||e.metaKey){selected.has(f.path)?selected.delete(f.path):selected.add(f.path);anchor=f.path}else{selected=new Set([f.path]);anchor=f.path}
 document.querySelectorAll('.card').forEach(c=>c.classList.toggle('selected',selected.has(c.dataset.path)));status('Вибрано '+selected.size)}
async function mark(patch){if(!selected.size&&view)selected.add(view.path);if(!selected.size)return;let paths=[...selected];await api.annotate(paths,patch);for(let t of tabs)for(let f of t.files)if(selected.has(f.path))Object.assign(f,patch);render();if(view)updateViewMeta()}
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
 ['Об’єктив',m.LensModel||m.LensID],['Фокусна відстань',m.FocalLength],['ISO',m.ISO],
 ['Діафрагма',m.FNumber?'f/'+m.FNumber:''],['Витримка',m.ExposureTime],
 ['Експокорекція',m.ExposureCompensation],['Спалах',m.Flash],['Режим',m.ExposureMode||m.ExposureProgram],
 ['Фокус',m.FocusMode||m.AFMode],['Баланс білого',m.WhiteBalance],['Колірний профіль',m.ProfileDescription||m.ColorSpace],
 ['Ширина',m.ImageWidth||m.ExifImageWidth],['Висота',m.ImageHeight||m.ExifImageHeight],
 ['Широта',m.GPSLatitude],['Довгота',m.GPSLongitude],['Формат',f.ext.toUpperCase()],['Розмір',Math.round(f.size/1024)+' КБ']
 ];
 const list=el('dl','photoDetails');for(const [label,value] of rows){const text=formatPhotoValue(value);if(!text)continue;list.append(el('dt','',label),el('dd','',text))}
 body.replaceChildren(list);
}
// Keep decoded images alive so adjacent frames can be displayed immediately.
const decoded=new Map(), pending=new Map();
let viewRequest=0,preloadQueue=[],preloadRunning=false,lastIndex=-1;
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
 preloadQueue=[1,-1,2,-2,3].map(n=>visible[index+n*direction]).filter(Boolean).map(f=>({f,size}));
 if(!preloadRunning)runPreload()
}
async function runPreload(){preloadRunning=true;try{while(preloadQueue.length){let {f,size}=preloadQueue.shift();await getDecoded(f,size);await new Promise(r=>setTimeout(r,0))}}finally{preloadRunning=false}}
function displayImage(im){const old=$('big');if(old===im)return;im.id='big';old.removeAttribute('id');old.replaceWith(im);drawHistogram(im);if(view?.crop)requestAnimationFrame(()=>drawCrop({x:view.crop.x,y:view.crop.y},{x:view.crop.x+view.crop.width,y:view.crop.y+view.crop.height}))}
async function showView(f){
 cropBox?.remove();cropBox=null;const request=++viewRequest,size=previewSize();view=f;select(f);$('viewer').hidden=false;$('viewname').textContent=f.name;updateViewMeta();
 showPhotoInfo(f);renderFilmstrip(f);
 const hit=touch(imageKey(f,size));if(hit){displayImage(hit);scheduleNeighbors(visible.indexOf(f),size);return}
 const loading=getDecoded(f,size);scheduleNeighbors(visible.indexOf(f),size);
 // Keep the current frame visible until the replacement has been decoded.
 const im=await loading;if(request!==viewRequest||view!==f)return;
 if(im)displayImage(im);else{const old=$('big');old.removeAttribute('src');status('Прев’ю недоступне для цього файлу')}
}
function closeView(){cropBox?.remove();cropBox=null;view=null;viewRequest++;preloadQueue=[];lastIndex=-1;$('viewer').hidden=true;pumpThumbs()}
function step(n){let idx=visible.indexOf(view);if(idx<0&&selected.size)idx=visible.findIndex(f=>selected.has(f.path));let f=visible[idx+n];if(f){if(view)showView(f);else{select(f);document.querySelectorAll('.card')[idx+n]?.scrollIntoView({block:'nearest'})}}}
function modal(title){let body=$('dialogbody');body.replaceChildren(el('h2','',title));$('dialog').showModal();return body}
function action(body,label,fn){let b=el('button','menuitem',label);b.type='button';b.onclick=async()=>{try{await fn()}catch(e){status('Помилка: '+e.message)}};body.append(b)}
function field(body,label,value=''){let l=el('label','',label),i=el('input');i.value=value;l.append(i);body.append(l);return i}
$('open').onclick=$('browse').onclick=$('emptyOpen').onclick=()=>openFolder();
$('refresh').onclick=()=>tab&&openFolder(tab.root,tab.recursive,false);
$('recursive').onchange=()=>tab&&openFolder(tab.root,$('recursive').checked,false);
$('search').oninput=render;$('sort').onchange=render;$('reverse').onclick=()=>{reverse=!reverse;$('reverse').textContent=reverse?'↓':'↑';render()};
$('zoom').oninput=()=>$('grid').style.setProperty('--tile',$('zoom').value+'px');
$('gridMode').onclick=closeView;$('previewMode').onclick=()=>{let f=visible.find(f=>selected.has(f.path))||visible[0];if(f)showView(f)};
$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('closeView').onclick=closeView;
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});
palette.forEach((c,i)=>{let b=el('button','',names[i]);b.dataset.color=i;let d=el('i','dot');d.style.background=c;b.prepend(d);b.onclick=()=>{filter='color'+i;render()};$('colors').append(b)});
$('info').onclick=async()=>{let f=view||tab?.files.find(f=>selected.has(f.path));if(!f){status('Виберіть фотографію');return}let b=modal('Метадані · '+f.name);let pre=el('pre','','Завантаження…');b.append(pre);let m=await api.meta(f.path);pre.textContent=JSON.stringify(m,null,2);let fields={};for(let [k,l] of Object.entries({Title:'Назва',Description:'Опис',Subject:'Ключові слова (через кому)',Creator:'Автор',Copyright:'Авторське право',City:'Місто',Country:'Країна'}))fields[k]=field(b,l,Array.isArray(m[k])?m[k].join(', '):m[k]||'');
 action(b,'Зберегти поля в XMP для вибраних',async()=>{let data={};for(let [k,i] of Object.entries(fields))if(i.value)data[k]=['Subject','Creator'].includes(k)?i.value.split(',').map(s=>s.trim()):i.value;let errors=await api.xmp([...selected],data);status(errors.length?errors.join(' | '):'XMP збережено');$('dialog').close()})};
$('actions').onclick=()=>{let b=modal('Дії з вибраними');action(b,'Позначити рейтингом ★',async()=>{$('dialog').close();await mark({rating:1})});action(b,'Очистити рейтинг і колір',async()=>{$('dialog').close();await mark({rating:0,color:0,tagged:false})});
 for(let i=0;i<=5;i++)action(b,'Рейтинг '+i,async()=>{$('dialog').close();await mark({rating:i})});
 for(let i=0;i<palette.length;i++)action(b,'Колір · '+names[i],async()=>{$('dialog').close();await mark({color:i})});
 action(b,'Записати рейтинги й кольори в XMP',async()=>{let errors=[];for(let f of (tab?.files||[]).filter(f=>selected.has(f.path))){let labels=['','Red','Yellow','Green','Blue','Magenta','Cyan','Brown','Black'];errors.push(...await api.xmp([f.path],{Rating:f.rating||0,Label:labels[f.color||0]}))}$('dialog').close();status(errors.length?errors.join(' | '):'XMP збережено')});
 for(let op of ['copy','move'])action(b,op==='copy'?'Копіювати до папки':'Перемістити до папки',async()=>{let r=await api.choose('folder');if(!r.length)return;let res=await api.files(op,[...selected],r[0]);$('dialog').close();status(JSON.stringify(res.filter(x=>x.error||x.warning))||'Готово');if(op==='move'&&tab)openFolder(tab.root,tab.recursive,false)});
 action(b,'Перейменувати за шаблоном',async()=>{let d=modal; b.replaceChildren(el('h2','','Перейменування'));let pattern=field(b,'Шаблон ({n} — номер, {name} — назва)','Photo_{n}');action(b,'Застосувати',async()=>{let map={},n=0;for(let f of tab.files.filter(f=>selected.has(f.path)))map[f.name]=pattern.value.replaceAll('{n}',String(++n).padStart(4,'0')).replaceAll('{name}',f.name.slice(0,-f.ext.length-1))+'.'+f.ext;let r=await api.files('rename',[...selected],map);$('dialog').close();if(tab)await openFolder(tab.root,tab.recursive,false);status(r.some(x=>x.error)?JSON.stringify(r.filter(x=>x.error)):'Перейменовано')})});
 action(b,'До кошика…',async()=>{b.replaceChildren(el('h2','','Перемістити вибрані файли до кошика?'));action(b,'Підтвердити',async()=>{let r=await api.trash([...selected]);$('dialog').close();if(tab)await openFolder(tab.root,tab.recursive,false);status(r.some(x=>x.error)?JSON.stringify(r.filter(x=>x.error)):'Готово')})});
 action(b,'Показати у файловому менеджері',async()=>{let p=[...selected][0];if(p)await api.reveal(p);$('dialog').close()})};
$('ingest').onclick=async()=>{let b=modal('Імпорт з папки або карти');let src='',dst='';let s=el('p','','Джерело не вибрано'),d=el('p','','Призначення не вибрано');b.append(s);action(b,'Вибрати джерело',async()=>{let r=await api.choose('folder');if(r.length){src=r[0];s.textContent=src}});b.append(d);action(b,'Вибрати призначення',async()=>{let r=await api.choose('folder');if(r.length){dst=r[0];d.textContent=dst}});action(b,'Копіювати файли',async()=>{if(!src||!dst){status('Виберіть обидві папки');return}let files=await api.scan(src,true);let r=await api.files('copy',files.map(f=>f.path),dst);$('dialog').close();await openFolder(dst);status('Імпортовано '+r.filter(x=>x.target).length+' · Помилок '+r.filter(x=>x.error).length)})};
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();openFolder();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();selected=new Set(visible.map(f=>f.path));render();return}
 if(e.shiftKey&&/^Digit[0-5]$/.test(e.code)){e.preventDefault();mark({rating:Number(e.code.slice(-1))});return}
 if(/^[0-8]$/.test(e.key)){e.preventDefault();mark({color:Number(e.key)});return}
 if(e.code==='Space'){e.preventDefault();if(view)closeView();else{let f=visible.find(f=>selected.has(f.path));if(f)showView(f)}return}
 if(e.key.toLowerCase()==='t'){let f=view||tab?.files.find(f=>selected.has(f.path));if(f)mark({tagged:!f.tagged});return}
 if(e.key==='Escape'){closeView();return}if(e.key==='Enter'&&!view){let f=visible.find(f=>selected.has(f.path));if(f)showView(f);return}
 if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key)){e.preventDefault();step(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)}
});
document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>{e.preventDefault();let f=e.dataTransfer.files[0];if(f){let p=api.droppedPath(f);if(p)openFolder(p)}});
render();
restoreFolder();



$('minWindow').onclick=()=>api.windowControl('minimize');
$('maxWindow').onclick=()=>api.windowControl('maximize');
$('closeWindow').onclick=()=>api.windowControl('close');

$('settings').onclick=()=>$('settingsDialog').showModal();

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

let zoomFactor=1,rotation=0,compare=false,filmGeneration=0;
function applyViewTransform(){
 const image=$('big');if(image){image.style.transform='scale('+zoomFactor+') rotate('+rotation+'deg)'}
}
function renderFilmstrip(f){
 const strip=$('filmstrip'),generation=++filmGeneration,index=visible.indexOf(f);
 strip.replaceChildren();
 for(let i=Math.max(0,index-12);i<Math.min(visible.length,index+13);i++){
  const item=visible[i],b=el('button','filmItem'+(item===f?' active':'')),im=el('img');b.title=item.name;b.append(im,el('span','',item.name));b.onclick=()=>showView(item);strip.append(b);
  api.preview(item.path,180).then(url=>{if(url&&generation===filmGeneration)im.src=url}).catch(()=>{});
 }
 strip.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'center'});
 zoomFactor=1;rotation=0;applyViewTransform();
 if(compare)updateCompare(f);
}
async function updateCompare(f){
 let image=$('compareImage');if(!compare){image?.remove();return}
 if(!image){image=el('img','compareImage');image.id='compareImage';document.querySelector('.viewimage').append(image)}
 const next=visible[visible.indexOf(f)+1]||visible[visible.indexOf(f)-1];
 if(next){let url=await api.preview(next.path,2400);if(compare&&view===f&&url)image.src=url}
}
$('zoomIn').onclick=()=>{zoomFactor=Math.min(5,zoomFactor+.25);applyViewTransform()};
$('zoomOut').onclick=()=>{zoomFactor=Math.max(.5,zoomFactor-.25);applyViewTransform()};
$('fitView').onclick=()=>{zoomFactor=1;rotation=0;applyViewTransform()};
$('rotateView').onclick=()=>{rotation=(rotation+90)%360;applyViewTransform()};
$('compareView').onclick=()=>{compare=!compare;$('compareView').classList.toggle('active',compare);if(view)updateCompare(view)};
palette.forEach((color,i)=>{
 const b=el('button','colorKey',String(i));b.title=names[i]+' ('+i+')';b.style.setProperty('--swatch',color);b.onclick=()=>mark({color:i});$('colorKeys').append(b)
});
for(let i=0;i<=5;i++){const b=el('button','ratingKey',i?'★'.repeat(i):'☆');b.title='Рейтинг '+i;b.onclick=()=>mark({rating:i});$('ratingKeys').append(b)}

$('previewInfo').onclick=()=>$('info').click();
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
  const out=$('histogram'),c=out.getContext('2d'),max=Math.max(...bins.slice(1,255),1);c.clearRect(0,0,out.width,out.height);c.fillStyle='#79ddbc';
  bins.forEach((n,i)=>{let h=Math.min(out.height,n/max*out.height);c.fillRect(i*out.width/256,out.height-h,1,h)});
 }catch{}
}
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
