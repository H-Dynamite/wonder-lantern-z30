// Voltage-only Z30 simulator. Curve values match WL Z30 v0.9.0, not measured pack capacity.
// Inputs are mV, quantisation deliberately uses the same floor as the original.
const BatteryModel=(()=>{
 const curve=[[8480,100],[8380,95],[8300,90],[8240,85],[8120,80],[8040,75],[7980,70],
 [7900,65],[7820,60],[7780,55],[7760,50],[7720,45],[7680,40],[7660,35],[7620,30],
 [7580,25],[7540,20],[7500,15],[7460,10],[7300,5],[6620,0]];
 function convert(x,a,b,round){
   if(x>=curve[0][a])return curve[0][b];
   for(let i=1;i<curve.length;i++){
     const lo=curve[i],hi=curve[i-1];
     if(x>=lo[a])return lo[b]+round((x-lo[a])*(hi[b]-lo[b])/(hi[a]-lo[a]));
   }
   return curve[curve.length-1][b];
 }
 const percentage=mv=>Number.isFinite(mv)&&mv>=5000&&mv<=9500?convert(mv,0,1,Math.floor):null;
 const voltage=p=>convert(p,1,0,Math.ceil);
 class Gauge{
  constructor(){this.reset()}
  reset(){this.window=[];this.output=null;this.alert=false;this.pending=null;}
  push(mv){
    const raw=percentage(mv);
    if(raw===null){this.reset();return {raw:null,display:null,low:false,mv:null}}
    if(!this.window.length)this.window=Array(5).fill(mv);
    this.window.shift();this.window.push(mv);
    const median=[...this.window].sort((a,b)=>a-b)[2],next=percentage(median);
    // Require confirmation of one-point oscillations. Confirmed low takes priority.
    if(this.output===null||Math.abs(next-this.output)>1||this.pending===next||
       (this.output>20&&next<=20)||next===0){
      this.output=next;this.pending=null;
    }else this.pending=next===this.output?null:next;
    // Keep an immediate warning independent of the smoothed percentage.
    if(raw<=20)this.alert=true;
    else if(this.output>=23&&this.window.slice(-3).every(v=>percentage(v)>=23))this.alert=false;
    return {raw,display:this.output,low:this.alert,mv,median};
  }
 }
 const repeat=(n,x)=>Array(n).fill(x);
 const sequences={
  dip:[...repeat(5,7780),7740,7740,...repeat(4,7780),7740,...repeat(5,7780)],
  low:[...repeat(4,7548),...Array.from({length:12},(_,i)=>i%2?7548:7540),...repeat(4,7564)],
  drop:[...repeat(4,7780),...repeat(6,7740),...repeat(6,7680)]
 };
 return {curve,percentage,voltage,Gauge,sequences,interval:500};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=BatteryModel;
