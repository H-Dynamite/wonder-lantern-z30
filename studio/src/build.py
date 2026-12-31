"""Compile a portable, offline studio page from the adjacent Wonder Lantern Z30 v0.9.0 host package."""
from pathlib import Path
import base64, json, sys
here=Path(__file__).resolve().parent
wl=here.parents[1]/'src'
sys.path.insert(0,str(wl))
from z30_extensions.host import builtin_luts, lut_preview
def encode(data):
    return base64.b64encode(data).decode('ascii')
def grid(key):
    n,raw=lut_preview.cube_grid(builtin_luts.read_preset_cube_text(key))
    assert n==33
    return encode(raw)
presets=json.loads((here/'recipes.json').read_text())
for p in presets:
    p['grid']=grid(p['lut'])
data={'presets':presets,'samples':['data:image/jpeg;base64,'+encode((wl/'wl_builder'/'samples'/(name+'.jpg')).read_bytes()) for name in ['temple','flower']]}
out=(here/'studio.html').read_text().replace('/*STYLE*/',(here/'studio.css').read_text()).replace('/*DATA*/',json.dumps(data,ensure_ascii=False,separators=(',',':'))).replace('/*ENGINE*/',(here/'engine.js').read_text()).replace('/*BATTERY*/',(here/'battery.js').read_text()).replace('/*APP*/',(here/'app.js').read_text())
(here.parent/'Z30-Studio.html').write_text(out)
