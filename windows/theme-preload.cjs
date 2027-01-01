// Runs in the isolated, sandboxed renderer. No APIs are exposed to the page.
const {ipcRenderer,contextBridge}=require('electron');
if(process.isMainFrame&&location.origin==='https://noctaa.onrender.com'){
 contextBridge.exposeInMainWorld('noctaaDiscord',Object.freeze({
  getMode:()=>ipcRenderer.invoke('noctaa:discord-mode'),
  status:()=>ipcRenderer.invoke('noctaa:discord-status'),
  setMode:value=>ipcRenderer.invoke('noctaa:discord-set-mode',value),
  update:track=>ipcRenderer.send('noctaa:discord-track',track)
 }));
 contextBridge.exposeInMainWorld('noctaaNotices',Object.freeze({
  setEnabled:value=>ipcRenderer.invoke('noctaa:desktop-notices-set',value),
  send:(id,body)=>ipcRenderer.send('noctaa:desktop-notice',id,body),
  onPoll:fn=>{if(typeof fn==='function')ipcRenderer.on('noctaa:desktop-notice-poll',()=>fn())}
 }));
 contextBridge.exposeInMainWorld('noctaaUpdater',Object.freeze({status:()=>ipcRenderer.invoke('noctaa:update-status'),check:()=>ipcRenderer.invoke('noctaa:update-check')}));
 let previous='';
 function watchTheme(){
  const root=document.documentElement;
  const meta=document.querySelector('meta[name="theme-color"]');
  function publish(){
   const value=meta?.content?.trim();
   if(!value||!/^#[0-9a-f]{6}$/i.test(value)||value===previous)return;
   previous=value;
   ipcRenderer.send('noctaa:title-theme',value);
  }
  publish();
  if(meta)new MutationObserver(publish).observe(meta,{attributes:true,attributeFilter:['content']});
  if(root)new MutationObserver(publish).observe(root,{attributes:true,attributeFilter:['data-tone']});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchTheme,{once:true});
 else watchTheme();
}
