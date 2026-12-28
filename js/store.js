/* 存储：每个人的记录都在他自己的浏览器里（IndexedDB），不上传 */
const BL=new Map(),bl=i=>BL.get(i)||'';
const STORE=(()=>{
 let D;const req=r=>new Promise((y,n)=>{r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
 const done=t=>new Promise((y,n)=>{t.oncomplete=y;t.onerror=t.onabort=()=>n(t.error)});
 const b64=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:'image/jpeg'})};
 const st=(n,m='readonly')=>D.transaction(n,m).objectStore(n);
 const all=async()=>{const [k,v]=await Promise.all([req(st('docs').getAllKeys()),req(st('docs').getAll())]);return k.map((x,i)=>[x,v[i]])};
 const show=(i,b)=>{if(BL.has(i))URL.revokeObjectURL(BL.get(i));BL.set(i,URL.createObjectURL(b))};
 const text=b=>new Promise((y,n)=>{const r=new FileReader();r.onload=()=>y(r.result.split(',')[1]);r.onerror=n;r.readAsDataURL(b)});
 const touch=()=>{try{localStorage.setItem('mangqu-chg',Date.now())}catch{}};
 return {
  b64,text,fresh:false,
  async open(){
   const r=indexedDB.open('mangqu',1);r.onupgradeneeded=()=>{for(const n of ['docs','blobs'])r.result.createObjectStore(n)};D=await req(r);
   if(!await req(st('docs').count())){this.fresh=true;const t=D.transaction(['docs','blobs'],'readwrite');for(const [k,v] of Object.entries(SEED.docs))t.objectStore('docs').put(k==='prefs/roll'?{...v,date:new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)}:v,k);await done(t)}
   await this.reblob();
   navigator.storage?.persist?.().catch(()=>{});
  },
  async reblob(){const [k,v]=await Promise.all([req(st('blobs').getAllKeys()),req(st('blobs').getAll())]);k.forEach((x,i)=>{if(!BL.has(x))show(x,v[i])})},
  collection:c=>({get:async()=>({docs:(await all()).filter(e=>e[0].startsWith(c+'/')).map(e=>({id:e[0].slice(c.length+1),data:()=>e[1]}))})}),
  doc:p=>({set:async v=>{const t=D.transaction('docs','readwrite');t.objectStore('docs').put(v,p);await done(t);touch()}}),
  // 一次写完，要么全成，要么都不动
  async many(o){const t=D.transaction('docs','readwrite');for(const [k,v] of Object.entries(o))v===null?t.objectStore('docs').delete(k):t.objectStore('docs').put(v,k);await done(t);touch()},
  assets:{upload:async b=>{const id='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),t=D.transaction('blobs','readwrite');t.objectStore('blobs').put(b,id);await done(t);show(id,b);return {id}},
   delete:async i=>{const t=D.transaction('blobs','readwrite');t.objectStore('blobs').delete(i);await done(t);if(BL.has(i)){URL.revokeObjectURL(BL.get(i));BL.delete(i)}}},
  async out(){const docs=Object.fromEntries((await all()).filter(e=>!e[0].startsWith('draft/'))),k=await req(st('blobs').getAllKeys()),v=await req(st('blobs').getAll()),blobs={};for(let i=0;i<k.length;i++)blobs[k[i]]=await text(v[i]);return new Blob([JSON.stringify({app:'mangqu',v:1,date:new Date().toISOString(),docs,blobs})],{type:'application/json'})},
  async back(j){
   if(j?.app!=='mangqu'||!j.docs||typeof j.docs!=='object'||!j.docs['prefs/roll'])throw Error('bad');
   const bs=Object.entries(j.blobs||{}).map(([k,v])=>[k,b64(v)]),t=D.transaction(['docs','blobs'],'readwrite'),d=t.objectStore('docs'),b=t.objectStore('blobs');
   d.clear();b.clear();for(const [k,v] of Object.entries(j.docs))if(/^(progress|extra|prefs|news|links|air)\/[\w-]+$/.test(k)&&v&&typeof v==='object')d.put(v,k);for(const [k,v] of bs)b.put(v,k);await done(t);touch()},
  // 两台设备合到一起：新的盖旧的，两边都写过的笔记接起来
  async merge(j){
   const M=Object.fromEntries(await all()),out={},have=new Set(await req(st('blobs').getAllKeys())),bs=Object.entries(j.blobs||{}).filter(([k])=>!have.has(k)).map(([k,v])=>[k,b64(v)]);
   for(const [k,v] of Object.entries(j.docs)){
    if(!/^(progress|extra|prefs|news|links|air)\/[\w-]+$/.test(k)||!v||typeof v!=='object')continue;const m=M[k];
    if(!m){out[k]=v;continue}
    if(k.startsWith('progress/')){const [n,o]=(v.at||0)>(m.at||0)?[v,m]:[m,v],r={...o,...n};if(n.state==null)delete r.state;if(n.done==null&&(n.at||0)>(o.at||0))delete r.done;
     const a=(n.note||'').trim(),b=(o.note||'').trim();if(b&&!a.includes(b))r.note=a?(b.includes(a)?b:a+'\n\n另一台设备上写的：\n'+b):b;
     const R=[...(m.re||[]),...(v.re||[])],D2=new Set();if(R.length)r.re=R.filter(x=>x&&!D2.has(x.d)&&D2.add(x.d)).sort((x,y)=>x.d-y.d);out[k]=r}
    else if(k.startsWith('air/')){const [n,o]=(v.at||0)>(m.at||0)?[v,m]:[m,v],a=(n.x||'').trim(),b=(o.x||'').trim();out[k]={...n,x:a&&b&&!a.includes(b)?(b.includes(a)?b:a+'\n\n另一台设备上写的：\n'+b):a}}
    else if(k==='prefs/roll'){const [n,o]=(v.date||'')>(m.date||'')?[v,m]:[m,v];out[k]={...n,past:[...new Set([...(o.past||[]),...(n.past||[]),...(o.date!==n.date?o.ids||[]:[])])].filter(i=>!n.ids.includes(i))}}
    else if(k==='prefs/pics')out[k]={map:{...v.map,...m.map}};
    else if(k==='prefs/bags'){const [n,o]=(v.at||0)>(m.at||0)?[v,m]:[m,v],L=JSON.parse(JSON.stringify(n.list||[])),H=new Set(L.flatMap(b=>b.items.map(i=>i.k)));for(const b of o.list||[]){let t=L.find(x=>x.id===b.id);if(!t&&b.items.some(i=>!H.has(i.k)))L.push(t={...b,items:[]});for(const i of b.items)if(!H.has(i.k)){t.items.push(i);H.add(i.k)}}out[k]={...n,list:L}}
    else if(k==='prefs/main'){const [n,o]=(v.at||0)>(m.at||0)?[v,m]:[m,v];out[k]={...o,...n,ai:{...o.ai,...n.ai}};if(!n.ai?.about&&o.ai?.about)out[k].ai.about=o.ai.about}
   }
   const t=D.transaction(['docs','blobs'],'readwrite');for(const [k,v] of Object.entries(out))t.objectStore('docs').put(v,k);for(const [k,b] of bs)t.objectStore('blobs').put(b,k);await done(t);touch()}
 }})();
const IM=k=>'img/'+k+'.jpg';
