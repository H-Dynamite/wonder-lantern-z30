// Generate reference vectors from the desktop gauge, including both alarm thresholds.
const B=require(require('path').resolve(process.argv[2]));
let seed=21771;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed};
let sequence=Object.values(B.sequences).flatMap(s=>[0,...s]);
for(let j=0;j<300;j++){
  const pct=random()%2 ? random()%101 : 17+random()%10;
  sequence.push(...Array(1+random()%8).fill(B.voltage(pct)));
  if(j%31===0)sequence.push(9999);
}
const g=new B.Gauge();
console.log(JSON.stringify(sequence.map(v=>{let {raw,display,low}=g.push(v);return [raw??101,display??101,+low]})));
