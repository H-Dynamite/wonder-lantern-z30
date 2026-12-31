const assert=require('node:assert/strict');
const B=require('./battery.js');
for(let n=0;n<=100;n++)assert.equal(B.percentage(B.voltage(n)),n);
for(let i=5001;i<=9500;i++)assert(B.percentage(i)>=B.percentage(i-1));
const g=new B.Gauge();
function run(seq){g.reset();return seq.map(mv=>g.push(mv))}
const flips=arr=>arr.slice(1).filter((v,i)=>v!==arr[i]).length;
const dip=run(B.sequences.dip);
assert.equal(Math.min(...dip.map(v=>v.raw)),47);
assert(dip.every(v=>v.display===55));
const drop=run(B.sequences.drop);
assert.equal(drop[6].display,47);assert.equal(drop.at(-1).display,40);
const low=run(B.sequences.low);
assert.equal(flips(low.map(s=>s.low)),2);
assert(low.slice(4,16).every(s=>s.low));
assert.equal(low[4].display,21);
assert(low.slice(8,16).every(s=>s.display===20));
assert(!low.at(-1).low);
for(const [k,list] of Object.entries({dip,low,drop})){
 console.log(k,'raw %',list.map(p=>p.raw).join(' '),'filtered %',list.map(p=>p.display).join(' '),'alert flips',flips(list.map(v=>v.raw<=20)),flips(list.map(v=>v.low)));
}
assert.equal(g.push(4999).display,null);
assert.equal(g.push(8480).display,100);
assert.equal(g.push(9501).display,null);
assert.equal(g.push(6620).display,0);
assert.equal(g.push(7760).low,true);
assert.equal(g.push(7760).low,true);
assert.equal(g.push(7760).low,false);
