// Local Discord IPC. No Discord credentials or external API needed.
const net=require('node:net');
const {randomUUID}=require('node:crypto');
const CLIENT_ID='1582893906952196210';
const HOME='https://noctaa.onrender.com';
const validMode=m=>['off','general','songs'].includes(m);
function text(value,fallback){const s=typeof value==='string'?Array.from(value.trim()).slice(0,120).join(''):'';return s.length>=2?s:fallback}
function activityFor(mode,track,opened){
 if(mode==='off')return null;
 const base={type:0,details:'Usando noctaa',timestamps:{start:opened},buttons:[{label:'Abrir noctaa',url:HOME}]};
 if(mode!=='songs'||!track)return base;
 const activity={...base, type:track.playing?2:0,details:text(track.title,'Escuchando música'),state:text(track.artist,'noctaa')};
 if(track.playing&&Number.isFinite(track.start)&&track.start>0)activity.timestamps={start:track.start};
 else {delete activity.timestamps;activity.state=text(track.artist,'noctaa').slice(0,110)+' · En pausa'}
 return activity;
}
function packet(op,data){const body=Buffer.from(JSON.stringify(data));const header=Buffer.alloc(8);header.writeUInt32LE(op,0);header.writeUInt32LE(body.length,4);return Buffer.concat([header,body])}
class DiscordPresence{
 constructor({connect=net.createConnection,mode='general',platform=process.platform}={}){
  this.connect=connect;this.mode=validMode(mode)?mode:'general';this.platform=platform;this.opened=Date.now();this.index=0;this.track=null;this.socket=null;this.ready=false;this.closed=false;this.last='';this.timer=null;
 }
 start(){if(this.platform==='win32'&&this.mode!=='off'&&!this.socket&&!this.timer)this.tryConnect()}
 tryConnect(){
  if(this.closed||this.mode==='off'||this.socket)return;
  let sock;try{sock=this.connect('\\\\?\\pipe\\discord-ipc-'+this.index)}catch{this.retry();return}
  this.socket=sock;this.ready=false;this.last='';let buffer=Buffer.alloc(0);let timeout=setTimeout(()=>sock.destroy(),5000);timeout.unref?.();
  sock.on('connect',()=>{if(this.socket===sock)sock.write(packet(0,{v:1,client_id:CLIENT_ID}))});
  sock.on('data',chunk=>{
   if(this.socket!==sock)return;
   buffer=Buffer.concat([buffer,chunk]);while(buffer.length>=8){
    const op=buffer.readUInt32LE(0),size=buffer.readUInt32LE(4);if(size>1024*1024){sock.destroy();return}if(buffer.length<8+size)return;
    let value;try{value=JSON.parse(buffer.subarray(8,size+8).toString())}catch{sock.destroy();return}buffer=buffer.subarray(8+size);
    if(op===3){sock.write(packet(4,value));continue}
    if(op===2){sock.destroy();return}
    if(op===1&&value.evt==='READY'){clearTimeout(timeout);this.ready=true;this.index=0;this.publish(true)}
   }
  });
  sock.on('error',()=>{});sock.on('close',()=>{clearTimeout(timeout);if(this.socket!==sock)return;this.socket=null;this.ready=false;this.last='';this.retry()});
 }
 retry(){if(this.closed||this.mode==='off')return;this.index=(this.index+1)%10;this.timer=setTimeout(()=>{this.timer=null;this.tryConnect()},this.index===0?10000:250);this.timer.unref?.()}
 publish(force=false){
  if(!this.socket||!this.ready||this.socket.destroyed)return;
  const activity=activityFor(this.mode,this.track,this.opened),key=JSON.stringify(activity);
  if(!force&&key===this.last)return;this.last=key;
  this.socket.write(packet(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity},nonce:randomUUID()}));
 }
 setMode(mode){
  if(!validMode(mode))return;
  this.mode=mode;if(mode!=='songs')this.track=null;
  if(mode==='off'){
   clearTimeout(this.timer);this.timer=null;this.publish(true);this.disconnect();
  }else{this.publish();this.start()}
 }
 update(track){
  if(this.mode!=='songs')return;
  if(!track||typeof track.title!=='string'||!track.title.trim()){this.track=null;this.publish();return}
  let start=Number(track.start);if(!Number.isFinite(start)||start<0||start>Date.now()+1000||Date.now()-start>86400000)start=Date.now();
  const next={title:text(track.title,'Música'),artist:text(track.artist,'noctaa'),playing:track.playing===true,start};
  if(this.track&&this.track.title===next.title&&this.track.artist===next.artist&&this.track.playing===next.playing&&Math.abs(this.track.start-start)<1800)next.start=this.track.start;
  this.track=next;this.publish();
 }
 disconnect(){const s=this.socket;this.socket=null;this.ready=false;if(s&&!s.destroyed){s.end();const t=setTimeout(()=>s.destroy(),500);t.unref?.()}}
 stop(){this.closed=true;clearTimeout(this.timer);this.mode='off';this.publish(true);this.disconnect()}
}
module.exports={DiscordPresence,activityFor,packet,CLIENT_ID,validMode};
