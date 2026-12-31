// Local sRGB look. Red changes fastest in the 33³ tables received from wl_builder.
const N=33, points=N*N*N;
const bounds=(n,a,b)=>Math.min(b,Math.max(a,n));
function prepare(p){
 const raw=atob(p.grid);p.bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));delete p.grid;
 if(p.bytes.length!==3*points)throw Error('LUT 数据不完整');return p;
}
function makeTable(p) {
 const t=new Float32Array(points*3), mix=p.mix/100, slope=1+p.contrast/100, w=p.warm*.47;
 for(let k=0;k<points;k++){
   let r=k%N,g=Math.floor(k/N)%N,b=Math.floor(k/(N*N));
   for(let c=0;c<3;c++){
     let i=k*3+c,v=(c===0?r:c===1?g:b)*255/32;
     let x=(v*(1-mix)+p.bytes[i]*mix-126)*slope+126;
     t[i]=bounds(x+(c===0?w:c===1?w*.14:-w)*Math.sin(Math.PI*bounds(x,0,255)/255),0,255);
   }
 }
 return t;
}
function cubeText(p) {
 const t=makeTable(p), lines=['TITLE "Z30 '+p.id+'"','# Z30 Studio | color only | grain and glow excluded','LUT_3D_SIZE 33'];
 for(let i=0;i<t.length;i+=3)lines.push([t[i],t[i+1],t[i+2]].map(v=>(v/255).toFixed(6)).join(' '));
 return lines.join('\n')+'\n';
}
function processPixels(d,table,grain,seed=2567){
 const stride=3*N, plane=stride*N;
 for(let i=0;i<d.length;i+=4){
   let x=d[i]*32/255,y=d[i+1]*32/255,z=d[i+2]*32/255;
   let X=Math.min(31,x|0),Y=Math.min(31,y|0),Z=Math.min(31,z|0);
   x-=X;y-=Y;z-=Z;
   let base=X*3+Y*stride+Z*plane;
   let noise=0;
   if(grain){
     seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
     let a=(seed&65535)/65535+((seed>>>16)/65535)-1;
     noise=a*grain*4.1*(.36+Math.min(d[i+1],255-d[i+1])/190);
   }
   for(let c=0;c<3;c++){
     let j=base+c;
     let f0=((1-x)*table[j]+x*table[j+3])*(1-y)+((1-x)*table[j+stride]+x*table[j+stride+3])*y;
     j+=plane;
     let f1=((1-x)*table[j]+x*table[j+3])*(1-y)+((1-x)*table[j+stride]+x*table[j+stride+3])*y;
     d[i+c]=(1-z)*f0+z*f1+noise;
   }
 }
 return seed;
}
const blankMeta=()=>({model:'',focal:'',fnum:'',speed:'',iso:'',date:''});
function exif(buffer){
 const m=blankMeta(),v=new DataView(buffer);let len=v.byteLength;
 if(len<14||v.getUint16(0)!==0xffd8)return m;
 try{
 for(let k=2;k+4<=len;){
   if(v.getUint8(k++)!==255)return m;
   while(k<len&&v.getUint8(k)===255)k++;
   const marker=v.getUint8(k++);if(marker===218||marker===217)return m;
   const size=v.getUint16(k),end=k+size;if(size<2||end>len)return m;
   if(marker!==225||size<16||v.getUint32(k+2)!==0x45786966||v.getUint16(k+6)!==0){k=end;continue}
   const s=k+8,byteOrder=v.getUint16(s), little=byteOrder===0x4949;
   if(!little&&byteOrder!==0x4d4d)return m;
   const u16=p=>v.getUint16(p,little),u32=p=>v.getUint32(p,little);
   if(u16(s+2)!==42)return m;
   const tags=new Map();
   function dir(offset){
     const pos=s+offset;if(offset<8||pos+2>end)return;
     const count=u16(pos);if(count>2048||pos+2+count*12>end)return;
     for(let j=pos+2;j<pos+2+12*count;j+=12){
       let id=u16(j),kind=u16(j+2),n=u32(j+4),step=({2:1,3:2,4:4,5:8})[kind];
       if(!step||n<1||n>1024)continue;
       let p=n*step<=4?j+8:s+u32(j+8);
       if(p<s||p+step*n>end)continue;
       let value;
       if(kind===2)value=new TextDecoder().decode(new Uint8Array(buffer,p,n)).split('\0')[0].trim();
       if(kind===3)value=u16(p);
       if(kind===4)value=u32(p);
       if(kind===5&&u32(p+4))value=u32(p)/u32(p+4);
       if(value!==undefined)tags.set(id,value);
     }
   }
   dir(u32(s+4));if(Number.isInteger(tags.get(34665)))dir(tags.get(34665));
   const num=t=>typeof tags.get(t)==='number'&&tags.get(t)>0?tags.get(t):0;
   const txt=t=>typeof tags.get(t)==='string'?tags.get(t).replace(/[\u0000-\u001f]/g,'').slice(0,38):'';
   m.model=txt(272).replace(/^NIKON (?:DSC )?/i,'Nikon ').replace(/Z 30$/i,'Z30');
   const f=num(37386),ap=num(33437),sec=num(33434),iso=num(34855)||num(34867);
   if(f)m.focal=String(+f.toFixed(1));if(ap)m.fnum=String(+ap.toFixed(2));
   if(sec)m.speed=sec<.5&&Math.abs(1/sec-Math.round(1/sec))<.09?'1/'+Math.round(1/sec):String(+sec.toFixed(6));
   if(iso)m.iso=String(iso);
   let stamp=txt(36867)||txt(36868)||txt(306);
   if(/^\d{4}:\d\d:\d\d/.test(stamp))m.date=stamp.slice(0,10).replaceAll(':','.');
   return m;
 }
 }catch(e){return blankMeta()}
 return m;
}
