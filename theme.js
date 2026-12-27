(function(){
 const root=document.documentElement,key='framefold-theme';
 let theme='dark';try{let saved=localStorage.getItem(key);if(saved==='light'||saved==='dark')theme=saved}catch{}
 root.dataset.theme=theme;
 function sync(){let button=document.getElementById('themeToggle');if(!button)return;let light=root.dataset.theme==='light';button.setAttribute('aria-pressed',String(light));button.setAttribute('aria-label',light?'Увімкнути темну тему':'Увімкнути світлу тему');button.title=light?'Увімкнути темну тему':'Увімкнути світлу тему';document.getElementById('themeLabel').textContent=light?'Світла':'Темна'}
 document.addEventListener('DOMContentLoaded',()=>{sync();document.getElementById('themeToggle').addEventListener('click',()=>{root.dataset.theme=root.dataset.theme==='light'?'dark':'light';try{localStorage.setItem(key,root.dataset.theme)}catch{}sync()})});
})();
