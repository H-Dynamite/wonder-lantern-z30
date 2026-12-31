'use strict';
const $=s=>document.getElementById(s);
const data=JSON.parse($('data').textContent);
const presets=data.presets.map(prepare);
const labels={model:'相机型号',focal:'焦距 (mm)',fnum:'光圈 (f/)',speed:'快门 (s)',iso:'ISO',date:'拍摄日期'};
const demos=[
 {model:'Nikon Z30',focal:'35',fnum:'5.6',speed:'1/500',iso:'100',date:'2026.10.18'},
 {model:'Nikon Z30',focal:'50',fnum:'2.8',speed:'1/250',iso:'200',date:'2026.05.16'}
];
const controls={mix:['色彩强度',0,100,'%'],warm:['冷暖',-40,40,''],contrast:['反差',-35,35,''],grain:['颗粒',0,6,''],soft:['柔光',0,40,'%']};
let orig=null,current={...presets[0]},starting={...current},meta=demos[0],originalMeta=meta,mode='paper',idx=0,custom=null,token=0,edited=false;
let timer,raf,drag=false,working=false;
const storage='z30-studio-recipes-v1';
function toast(msg){clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3200)}
function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function context(c){let ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('当前照片过大，请换用缩小的 JPEG');return ctx}
function drawImage(img,w,h){
 const c=canvas(w,h),ctx=context(c);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,w,h);return c;
}
function applyColor(c,p){
 const ctx=context(c),w=c.width,h=c.height,table=makeTable(p);
 let seed=2567;
 for(let y=0;y<h;y+=128){
   const px=ctx.getImageData(0,y,w,Math.min(128,h-y));
   seed=processPixels(px.data,table,p.grain,seed);ctx.putImageData(px,0,y);
 }
 if(p.soft>0){
   const scale=Math.min(1,210/Math.max(w,h)),small=drawImage(c,Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
   ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=p.soft/145;ctx.drawImage(small,0,0,w,h);ctx.restore();
   small.width=0;
 }
}
function imprint(p=current,style=mode){
 const clean=(x,max=28)=>String(x||'').trim().slice(0,max);
 const model=$('showModel').checked?clean(meta.model):'';
 const values=$('showData').checked?[meta.focal&&clean(meta.focal)+' mm',meta.fnum&&'f/'+clean(meta.fnum),meta.speed&&clean(meta.speed)+' s',meta.iso&&'ISO '+clean(meta.iso)].filter(Boolean):[];
 const date=$('showDate').checked?clean(meta.date):'';
 const look=$('showLook').checked?p.name:'';
 const left=model||look||date;
 const secondary=[look&&model?look:'',date&&(model||look)?date:''].filter(Boolean).join('   /   ');
 return {left,secondary,values,style,active:style!=='off'&&!!(left||values.length)};
}
function extra(w,h,stamp){
 return stamp.active&&['paper','ink'].includes(stamp.style)?Math.ceil(Math.min(w*.11,h*.17)):0;
}
function mark(c,h,s){
 if(!s.active)return;
 const ctx=context(c),w=c.width,H=c.height,add=H-h;
 const bright=s.style==='paper',bar=s.style==='float',fg=bright?'#1b1b1a':'#faf9f6',sub=bright?'#696864':'#d0cfcc';
 if(bar){const g=ctx.createLinearGradient(0,h-w*.195,0,h);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.73)');ctx.fillStyle=g;ctx.fillRect(0,Math.max(0,h-w*.195),w,Math.min(h,w*.195))}
 else{ctx.fillStyle=bright?'#fdfcf9':'#171719';ctx.fillRect(0,h,w,add)}
 ctx.save();ctx.textBaseline='middle';
 const pad=w*.039,bh=bar?Math.min(h*.17,w*.125):add,cy=H-bh*.5,unit=Math.min(w,bh/.104);
 function put(txt,x,y,px,weight,color,align,max,family='Arial, "PingFang SC", sans-serif'){
   if(!txt)return;
   ctx.font=weight+' '+px+'px '+family;ctx.fillStyle=color;ctx.textAlign=align;
   ctx.fillText(txt,x,y,max);
 }
 let label=s.left;
 if(label){
   put(label,pad,cy-(s.secondary?unit*.011:0),unit*.033,'700',fg,'left',s.values.length?w*.347:w*.9);
   put(s.secondary,pad,cy+unit*.021,unit*.016,'500',sub,'left',s.values.length?w*.35:w*.9);
 }
 if(s.values.length){
   const v=s.values.join('    '),px=unit*.023;
   ctx.font='500 '+px+'px Menlo,monospace';
   const width=Math.min(ctx.measureText(v).width,label?w*.515:w*.9);
   const x=label?w-pad:w*.5;
   if(label){
      ctx.fillStyle=bright?'#b9b6af':'#9b9995';ctx.fillRect(x-width-w*.026,cy-unit*.015,Math.max(1,w*.0011),unit*.03);
   }
   put(v,x,cy+unit*.001,px,'500',fg,label?'right':'center',width,'Menlo, monospace');
 }
 ctx.restore();
}
function render(src,w,h,p=current,stamp=imprint(),effect=true){
 const c=canvas(w,h+extra(w,h,stamp)),ctx=context(c);
 let img=c.height===h?c:canvas(w,h);
 const imageCtx=context(img);imageCtx.fillStyle="#fff";imageCtx.fillRect(0,0,w,h);imageCtx.imageSmoothingQuality="high";imageCtx.drawImage(src,0,0,w,h);
 if(effect)applyColor(img,p);
 if(img!==c){ctx.drawImage(img,0,0);img.width=0;}
 mark(c,h,stamp);return c;
}
function drawOn(target,c){target.width=c.width;target.height=c.height;context(target).drawImage(c,0,0);c.width=0}
function fit(){
 const a=$('stage'),f=$('frame'),c=$('photo');if(!c.width||!a.clientWidth)return;
 const scale=Math.min(a.clientWidth/c.width,a.clientHeight/c.height);
 f.style.width=Math.floor(c.width*scale)+'px';f.style.height=Math.floor(c.height*scale)+'px';
}
new ResizeObserver(fit).observe($('stage'));
function refresh(){
 cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{
   if(!orig)return;
   const W=orig.naturalWidth,H=orig.naturalHeight,sc=Math.min(1,1450/Math.max(W,H)),w=Math.max(1,Math.round(W*sc)),h=Math.max(1,Math.round(H*sc));
   let s=imprint();drawOn($('photo'),render(orig,w,h));
   let prev=drawImage(orig,w,h);const raw=canvas(w,h+extra(w,h,s));context(raw).drawImage(prev,0,0);mark(raw,h,s);drawOn($('uncut'),raw);prev.width=0;
   $('dims').textContent='JPEG  '+W+' × '+(H+extra(W,H,s));
   $('notice').textContent=mode!=='off'&&!s.active?'未填写水印内容':edited?'手动参数':idx<2?'演示参数':Object.values(meta).some(Boolean)?'EXIF':'无 EXIF';
   fit();
 });
}
function thumbnails(){
 for(let i=0;i<presets.length;i++){
   const thumb=$('t'+i),w=174,h=126,ctx=context(thumb),mul=Math.max(w/orig.naturalWidth,h/orig.naturalHeight);
   const tw=orig.naturalWidth*mul,th=orig.naturalHeight*mul;
   ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(orig,(w-tw)/2,(h-th)/2,tw,th);applyColor(thumb,presets[i]);
 }
}
function sliders(){
 $('look').textContent=current.name;$('base').textContent=current.base;
 for(let [key,[label,min,max,suffix]] of Object.entries(controls)){
 const v=current[key];$(key).value=v;$(key).style.setProperty('--val',(v-min)*100/(max-min)+'%');
 $('o'+key).textContent=(min<0&&v>0?'+':'')+v+suffix;
 }
 presets.forEach((p,i)=>$('p'+i).classList.toggle('active',p.name===current.name));
}
function select(p){starting={...p};current={...p};sliders();refresh()}
presets.forEach((p,i)=>{
 const b=document.createElement('button');b.id='p'+i;
 b.innerHTML='<canvas id="t'+i+'" width="174" height="126"></canvas><b>0'+(i+1)+'</b>'+p.name;
 b.onclick=()=>select(p);$('list').append(b);
});
for(let [key,[label,min,max]] of Object.entries(controls)){
 const item=document.createElement('div');item.className='ctrl';
 item.innerHTML='<label for="'+key+'">'+label+'</label><output id="o'+key+'"></output><input id="'+key+'" type="range" min="'+min+'" max="'+max+'">';
 $('sliders').append(item);
 $(key).oninput=e=>{current[key]=+e.target.value;sliders();refresh()};
 $(key).ondblclick=()=>{current[key]=starting[key];sliders();refresh()};
}
$('reset').onclick=()=>select(starting);
function markButtons(){document.querySelectorAll('[data-mode]').forEach(el=>el.classList.toggle('active',el.dataset.mode===mode))}
document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>{mode=el.dataset.mode;markButtons();refresh()});
document.querySelectorAll('.line input').forEach(el=>el.onchange=refresh);
async function load(index,file){
 const run=++token;
 const blob=index===2?(file||custom):null;let url;
 try{
 if(blob&&(!/^(image\/(jpeg|png|webp))$/i.test(blob.type)&&!(/\.(jpe?g|png|webp)$/i.test(blob.name))))throw Error('请选用 JPEG、PNG 或 WebP 文件');
 const img=new Image();img.src=blob?(url=URL.createObjectURL(blob)):data.samples[index];
 await img.decode();
 const m=blob?exif(await blob.slice(0,4194304).arrayBuffer()):demos[index];
 if(run!==token)return;
 if(img.naturalWidth*img.naturalHeight>50000000)throw Error('请先缩小到 5000 万像素以内');
 orig=img;idx=index;meta={...m};originalMeta={...m};edited=false;
 if(blob)custom=blob;
 $('filename').textContent=blob?blob.name:'示例照片 0'+(index+1);
 $('size').textContent=img.naturalWidth+' × '+img.naturalHeight;
 document.querySelectorAll('[data-pic]').forEach(b=>{b.classList.toggle('active',+b.dataset.pic===idx);b.hidden=b.dataset.pic==='2'&&!custom});
 thumbnails();refresh();
 if(blob&&!Object.values(m).some(Boolean))toast('没有可读的拍摄参数，可以点「编辑参数」手动填写。');
 }catch(e){toast(e instanceof DOMException?'照片读取失败，试试相机原始 JPEG。':e.message)}
 finally{if(url)URL.revokeObjectURL(url)}
}
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{const f=e.target.files[0];if(f)load(2,f);e.target.value=''};
document.querySelectorAll('[data-pic]').forEach(b=>b.onclick=()=>load(+b.dataset.pic));
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
document.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');if(e.dataTransfer.files[0])load(2,e.dataTransfer.files[0])};
const frame=$('frame');
$('split').onclick=()=>{$('split').classList.toggle('active',frame.classList.toggle('split'));frame.style.setProperty('--cut','50%')};
function move(e){const r=frame.getBoundingClientRect();frame.style.setProperty('--cut',bounds((e.clientX-r.left)/r.width*100,0,100)+'%')}
frame.onpointerdown=e=>{if(!frame.classList.contains('split'))return;frame.setPointerCapture(e.pointerId);drag=true;move(e)};
frame.onpointermove=e=>{if(drag)move(e)};
frame.onlostpointercapture=()=>drag=false;
const hold=state=>frame.classList.toggle('hold',state);
$('original').onpointerdown=e=>{e.preventDefault();$('original').setPointerCapture(e.pointerId);hold(true)};
$('original').onlostpointercapture=window.onblur=()=>hold(false);
window.onkeydown=e=>{if(document.querySelector('dialog[open]')||e.metaKey||e.ctrlKey||e.altKey)return;
 if(e.code==='Space'){e.preventDefault();hold(true)}
 if(/^[1-6]$/.test(e.key))select(presets[+e.key-1]);
};
window.onkeyup=e=>{if(e.code==='Space')hold(false)};
for(const key in labels){
 const label=document.createElement('label');label.textContent=labels[key];const box=document.createElement('input');
 box.id='m'+key;box.maxLength=key==='model'?28:14;label.append(box);$('inputs').append(label);
}
const fill=m=>{for(let key in labels)$('m'+key).value=m[key]};
$('edit').onclick=()=>{fill(meta);$('sourceMsg').textContent=idx<2?'演示数值，仅供预览水印排版。':'从 JPEG 自动读取，空白项不会显示在水印上。';$('meta').showModal()};
$('restore').onclick=()=>fill(originalMeta);
$('params').onsubmit=e=>{e.preventDefault();for(let k in labels)meta[k]=$('m'+k).value.trim();edited=JSON.stringify(meta)!==JSON.stringify(originalMeta);$('meta').close();refresh()};
document.querySelectorAll('[data-exit]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('about').onclick=()=>$('readme').showModal();
function saveFile(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),45000);
}
async function jpegExport(){
 if(!orig||working)return;working=true;const b=$('save'),old=b.innerHTML;b.disabled=true;b.textContent='正在处理…';
 const photo=orig,preset={...current},stamp=imprint(),prefix=idx<2?'demo':custom.name.replace(/\.[^.]+$/,'');
 let c;
 try{
 await new Promise(r=>setTimeout(r,40));
 c=render(photo,photo.naturalWidth,photo.naturalHeight,preset,stamp);
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.96));if(!blob||blob.type!=='image/jpeg')throw Error('无法导出原尺寸，请缩小照片后重试。');
 saveFile(blob,prefix+'-Z30-'+preset.id+'.jpg');toast('已生成 JPEG 副本，原文件未修改。');
 }catch(e){toast(e.message)}finally{if(c)c.width=0;b.disabled=false;b.innerHTML=old;working=false}
}
$('save').onclick=jpegExport;
$('cube').onclick=()=>{saveFile(new Blob([cubeText(current)],{type:'application/octet-stream'}),'Z30-'+current.id+'.cube');toast('已生成色表，可导入构建器的「照片 LUT」。')};
function compact(p){return Object.fromEntries(['name','id',...Object.keys(controls)].map(k=>[k,p[k]]))}
function validate(obj){
 const base=presets.find(p=>p.id===obj.id);
 if(!base||typeof obj.name!=='string'||!obj.name.trim()||obj.name.length>24)throw Error('无法识别这个配方');
 for(const [k,[label,lo,hi]] of Object.entries(controls))if(!Number.isInteger(obj[k])||obj[k]<lo||obj[k]>hi)throw Error(label+'超出范围');
 return {...base,...compact(obj)};
}
function saved(){try{return JSON.parse(localStorage.getItem(storage)||'[]').map(validate)}catch{return []}}
function write(list){try{localStorage.setItem(storage,JSON.stringify(list.map(compact)));return true}catch{alert('当前浏览器无法本地保存，请用「我的配方」导出 JSON。');return false}}
$('remember').onclick=()=>{$('presetName').value=current.name+' · 个人';$('new').showModal();$('presetName').select()};
$('naming').onsubmit=e=>{e.preventDefault();let name=$('presetName').value.trim();if(!name)return;let list=saved();if([...list,...presets].some(p=>p.name===name)){alert('已有同名配方，换个名字试试。');return}
 const p={...current,name};if(write([...list,p])){select(p);$('new').close();toast('已保存到我的配方')}};
function populate(){
 const div=$('saved');div.replaceChildren();const list=saved();
 if(!list.length)div.textContent='还没有保存的配方。';
 list.forEach((p,i)=>{
   const entry=document.createElement('div'),b=document.createElement('button'),del=document.createElement('button');
   entry.className='entry';b.textContent=p.name;b.onclick=()=>{select(p);$('collection').close()};del.textContent='删除';
   del.onclick=()=>{if(confirm('删除「'+p.name+'」？')){list.splice(i,1);write(list);populate()}};
   entry.append(b,del);div.append(entry);
 });
}
$('library').onclick=()=>{populate();$('collection').showModal()};
$('writeJson').onclick=()=>saveFile(new Blob([JSON.stringify(compact(current),null,2)],{type:'application/json'}),'Z30-'+current.id+'.json');
$('readJson').onclick=()=>$('json').click();
$('json').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{if(f.size>16384)throw Error();const p=validate(JSON.parse(await f.text()));select(p);$('collection').close();toast('配方已应用，可另存到我的配方。')}
 catch{alert('文件无效，请选取此工具导出的配方 JSON。')}finally{e.target.value=''}
};
sliders();markButtons();
let simQueue,simIndex,simStyle,simPlay;
const modes={paper:'白边',ink:'黑边',float:'叠印',off:'关闭'};
function drawSim(){
 const p=simQueue[simIndex],sc=Math.min(1,1200/Math.max(orig.naturalWidth,orig.naturalHeight));
 const w=Math.round(orig.naturalWidth*sc),h=Math.round(orig.naturalHeight*sc);
 const markData=imprint(p,simStyle);
 const img=render(orig,w,h,p,simPlay?markData:{active:false,style:'off'});
 drawOn($('monitor'),img);
 $('lcd').classList.toggle('play',simPlay);
 $('simID').textContent=String(simIndex+1).padStart(2,'0')+' / '+String(simQueue.length).padStart(2,'0');
 $('simName').textContent=p.name;
 $('simMode').textContent='水印  '+modes[simStyle];
 $('shotlabel').textContent=markData.values.join('    ')||'JPEG';
 $('shoot').textContent=simPlay?'返回取景':'模拟快门';
 syncOverlay();
}
$('cam').onclick=()=>{
 if(!orig)return;
 simQueue=presets.concat(saved());simIndex=simQueue.findIndex(p=>p.name===current.name);
 if(simIndex<0){simIndex=simQueue.length;simQueue.push(current)}else simQueue[simIndex]=current;
 simStyle=mode;simPlay=false;$('sim').showModal();openSimPower();
};
function step(n){simIndex=(simIndex+n+simQueue.length)%simQueue.length;drawSim()}
$('prev').onclick=()=>step(-1);$('fn').onclick=$('next').onclick=()=>step(1);
$('wm').onclick=()=>{const keys=Object.keys(modes);simStyle=keys[(keys.indexOf(simStyle)+1)%keys.length];simPlay=true;drawSim()};
$('shoot').onclick=()=>{simPlay=!simPlay;drawSim()};
$('ok').onclick=$('apply').onclick=()=>{
 mode=simStyle;markButtons();
 const chosen=simQueue[simIndex];
 if(chosen!==current)select(chosen);else refresh();
 $('sim').close();
};
// Simulator HUD composition. All overlays are siblings of the photo, not drawn on it.
const gauge=new BatteryModel.Gauge();
const tests={
 dip:'短暂压降 · 55% → 47% → 55%',
 low:'20% 与 21% 交替，再恢复到 23%',
 drop:'持续下降 · 55% → 47% → 40%'
};
let showingInfo=false,showReadyUntil=0,badgeTimer,clockTask,sessionStart;
let history=[],demo='',cursor=0,paused=false,manualCharge=76,activeMV=BatteryModel.voltage(76);
function syncOverlay(){
 const visible=!showingInfo&&!simPlay;
 $('hudBottom').hidden=!visible;
 $('readyBadge').hidden=!visible||!$('showReady').checked||performance.now()>=showReadyUntil;
 $('focusMeter').hidden=!visible||!$('showFocus').checked;
 $('repeatReady').disabled=!$('showReady').checked;
 $('overlayRow').hidden=!visible;
 $('filmHUD').hidden=!visible;
}
function replayReady(){
 clearTimeout(badgeTimer);
 showReadyUntil=performance.now()+2400;
 syncOverlay();
 badgeTimer=setTimeout(()=>{$('readyBadge').hidden=true},2405);
}
function infoPage(enabled){
 showingInfo=enabled;
 $('batteryScreen').hidden=$('packPad').hidden=!enabled;
 $('pad').hidden=enabled;
 $('monitor').style.visibility=enabled?'hidden':'';
 $('viewTab').setAttribute('aria-pressed',String(!enabled));$('batteryTab').setAttribute('aria-pressed',String(enabled));
 $('camHelp').textContent=enabled?'电量与电压均为模拟值。关闭防跳动可对比同一段数据。':'Fn 或左右键换配方，B 键查看电池，模拟快门查看成片。';
 $('apply').hidden=enabled;
 $('keys').querySelector('[data-exit]').textContent=enabled?'关闭模拟器':'取消';
 if(!enabled){simPlay=false;drawSim();replayReady()}
 $('sim').querySelector('.heading').focus({preventScroll:true});
 syncOverlay();
}
function drawGraph(){
 const values=history.flatMap(p=>[p.raw,p.display]);
 let a=Math.max(0,Math.floor(Math.min(...values))-2),b=Math.min(100,Math.ceil(Math.max(...values))+2);
 if((b-a)%2){if(b<100)b++;else a--}
 const count=history.length,display=$('stable').checked?'display':'raw';
 const xx=i=>44+i*426/Math.max(1,count-1), yy=p=>80-(p-a)*68/(b-a);
 const points=k=>history.map((item,i)=>xx(i)+','+yy(item[k])).join(' ');
 $('rawLine').setAttribute('points',points('raw'));
 $('shownLine').setAttribute('points',points(display));
 $('lastPoint').setAttribute('cx',xx(count-1));$('lastPoint').setAttribute('cy',yy(history[count-1][display]));
 Array.from($('axis').children).forEach((t,i)=>t.textContent=(b-i*(b-a)/2)+'%');
 $('traceTime').textContent=(paused?'回放结束 · ':demo?'回放中 · ':'最近 ')+((count-1)*.5)+' 秒';
}
function clock(){
 const s=Math.max(0,Math.floor((performance.now()-sessionStart)/1000));
 $('uptime').textContent=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function updatePower(){
 const last=history[history.length-1],smooth=$('stable').checked;
 const pct=(smooth?last.display:last.raw)+'%',low=smooth?last.low:last.raw<=20;
 const powerSource=$('supply').value;
 $('power').classList.toggle('low',low);
 $('powerPanel').classList.toggle('low',low);
 $('gauge').classList.toggle('low',low);
 $('charge').textContent=$('shownValue').textContent=$('gaugeValue').textContent=pct;
 $('rawValue').textContent=last.raw+'%';
 $('percent').textContent=$('battery').value+'%';
 $('battery').style.setProperty('--val',$('percent').textContent);
 $('battery').setAttribute('aria-valuetext',$('percent').textContent);
 $('ring').setAttribute('stroke-dasharray',parseInt(pct,10)+' 100');
 $('power').style.setProperty('--charge',pct);
 $('power').setAttribute('aria-label','模拟电量 '+pct+'，查看电池信息');
 $('packName').textContent=$('pack').value;
 $('packVoltage').textContent=(last.mv/1000).toFixed(3)+' V';
 $('sourceName').textContent=powerSource;
 $('bolt').hidden=$('supply').selectedIndex===0;
 $('gaugeState').textContent=low?'低电量提醒':smooth?'平滑显示':'原始读数';
 $('batteryHint').textContent=low?(pct==='0%'?'电量耗尽':smooth?'低电量 · 23% 解除':'低电量'):'显示 '+pct;
 $('testSummary').textContent=demo?tests[demo]:'选择场景或拖动滑块';
 document.querySelectorAll('[data-test]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.test===demo)));
 drawGraph();
}
function record(mv){
 const sample=gauge.push(mv);
 if(sample.raw===null){history=[];return}
 history.push(sample);if(history.length>24)history.shift();
 updatePower();
}
function tick(){
 clock();
 if(paused)return;
 if(demo){
   const seq=BatteryModel.sequences[demo];
   activeMV=seq[cursor++];$('battery').value=BatteryModel.percentage(activeMV);
   if(cursor===seq.length)paused=true;
 }
 record(activeMV);
}
function reschedule(){clearInterval(clockTask);clockTask=setInterval(tick,BatteryModel.interval)}
function runCase(name){
 demo=name;cursor=0;paused=false;gauge.reset();history=[];
 if(!showingInfo)infoPage(true);
 tick();reschedule();
}
function resetGauge(){
 demo='';paused=false;history=[];gauge.reset();
 $('battery').value=manualCharge;
 activeMV=BatteryModel.voltage(manualCharge);
 record(activeMV);reschedule();
}
function openSimPower(){
 sessionStart=performance.now();clock();resetGauge();infoPage(false);
}
$('sim').addEventListener('close',()=>{clearInterval(clockTask);clearTimeout(badgeTimer)});
$('stable').onchange=updatePower;
$('battery').oninput=()=>{
 manualCharge=$('battery').valueAsNumber;
 if(demo){demo='';paused=false}
 activeMV=BatteryModel.voltage(manualCharge);
 // The sampling clock is independent of slider and repaint event rates.
 updatePower();
};
$('pack').onchange=resetGauge;
$('supply').onchange=updatePower;
$('stopDemo').onclick=()=>{manualCharge=76;resetGauge()};
$('batteryTab').onclick=$('power').onclick=()=>infoPage(true);
$('viewTab').onclick=$('backView').onclick=()=>infoPage(false);
$('showFocus').onchange=syncOverlay;
$('showReady').onchange=$('repeatReady').onclick=replayReady;
document.querySelectorAll('[data-test]').forEach(b=>b.onclick=()=>runCase(b.dataset.test));
$('sim').onkeydown=e=>{
 if(e.target.tagName==='SELECT')return;
 if(e.code==='KeyB'){e.preventDefault();infoPage(!showingInfo);return}
 if(showingInfo||e.target.tagName==='INPUT')return;
 if(e.target.tagName==='BUTTON'&&['Enter','Space'].includes(e.code))return;
 const cmd={ArrowLeft:'prev',ArrowRight:'next',Enter:'ok',KeyF:'fn',KeyW:'wm',Space:'shoot'}[e.code];
 if(cmd){e.preventDefault();e.stopPropagation();$(cmd).click()}
};
load(0).then(()=>{
 if(orig&&location.hash==='#battery'){$('cam').click();runCase('dip')}
});
