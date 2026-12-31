// Run after build.py. Same code and LUTs as the preview, no firmware files needed.
const fs=require('fs'),path=require('path'),vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'../Z30-Studio.html'),'utf8');
const source=html.split('<script id="data" type="application/json">')[1].split('</script>')[0];
const {presets}=JSON.parse(source),folder=path.join(__dirname,'../Color');
fs.mkdirSync(folder,{recursive:true});
const fn=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'engine.js'),'utf8')+'\np=>cubeText(prepare(p))',{atob});
presets.forEach((preset,i)=>fs.writeFileSync(path.join(folder,'0'+(i+1)+'-'+preset.id+'.cube'),fn(preset)));
