// Runs in the isolated, sandboxed renderer. No APIs are exposed to the page.
const {ipcRenderer}=require('electron');
if(process.isMainFrame&&location.origin==='https://noctaa.onrender.com'){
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
