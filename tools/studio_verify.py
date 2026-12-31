# SPDX-License-Identifier: LicenseRef-Wonder-Lantern-Community
"""Unicorn integration checks. Inputs: stock_file, kit_folder, WL.PATCH, external LUT folder.
Run from checkout. No SD, USB or camera IO. Native renderer, storage, UI services are doubled.
"""
from pathlib import Path
import json, struct, sys, unittest
from unicorn import UC_HOOK_CODE
from unicorn.arm_const import (UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_SP, UC_ARM_REG_PC, UC_ARM_REG_LR)
from native_runtime import Context, RAM, STACK, STOP
from studio_offline import inputs, TAG, FEATURES, card
from z30_extensions.build import build
from z30_extensions.features.photo import battery_percent as bp, fn_zebra as fn, photo_lut
from z30_extensions.features.card import ready_banner as rb
from z30_extensions.host.film_grain import STRENGTH_ORDER

def addr(x):
    return int(x,16) if isinstance(x,str) else x

class Studio(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.stock, res = inputs(*args[:2])
        cls.image = res.image
        patch = card.parse(Path(args[2]).read_bytes())
        cls.base = card.CHECK_BASES[-1]
        cls.key = next(e for e in patch.edits if e.address==fn.BUTTONS[1]['press'])
        cls.key_bytes = card.relocate(cls.key.replacement,cls.key.relocs,cls.base-patch.link_base)
        cls.tail = card.relocate(patch.tail,patch.relocs,cls.base-patch.link_base)
        assert len([e for e in patch.edits if e.address in (rb.ENTRY, rb.SITE)]) == 1
        plan, report = build(cls.stock, FEATURES,card=True,tail_base=cls.base,resident=res.symbols,
                             menu_tab=True,build_tag=TAG,resident_id=res.identity,studio_recipes=True)
        if cls.tail != plan.tail: raise ValueError('Card binary differs from independent link')
        cls.m = report['features']
        cls.inits=[cls.base+i for i in patch.init]
        cls.pre,cls.post=plan.overlay_pre_image,plan.overlay_draw_extras
        cls.menu=cls.m['menu_framework']
        cls.ff={k:addr(v)&~1 for k,v in cls.menu['functions'].items()}

    def setUp(self):
        self.cx=Context(self.stock,self.image)
        self.u=u=self.cx.u
        self.cx.map(self.base,len(self.tail))
        u.mem_write(self.base,self.tail)
        u.mem_write(self.key.address,self.key_bytes)
        self.state=addr(self.m['battery_percent']['gauge']['state'])
        for a,v in [(rb.TARGET,2),(rb.VIEW_KIND,0),(rb.UI_SERVICE_PHASE,1),(rb.MS_CLOCK,1000),
                    (bp.VOLTAGE,7780),(fn.MODE+0x44,0),*( (a,0) for a in rb.OVERLAY_BUSY)]:
            self.cx.map(a,4)
            if a in (rb.TARGET,rb.VIEW_KIND,rb.UI_SERVICE_PHASE,fn.MODE+0x44): u.mem_write(a,bytes([v]))
            else: self.put(a,v)
        self.stub(self.ff['get'],lambda:RAM)
        self.stub(self.ff['ensure'],lambda:RAM)
    def put(self,a,v): self.u.mem_write(a,struct.pack('<I',v))
    def read(self,a): return struct.unpack('<I',self.u.mem_read(a,4))[0]
    def stub(self,a,cb):
        def run(u,_,size,ctx):
            v=cb()
            u.reg_write(UC_ARM_REG_R0, v or 0)
            u.reg_write(UC_ARM_REG_PC,u.reg_read(UC_ARM_REG_LR))
        a=addr(a)&~1
        self.u.hook_add(UC_HOOK_CODE,run,begin=a,end=a)
    def setup_graphics(self):
        self.events=[]
        self.level=0
        def record(name):
            r=self.u.reg_read(UC_ARM_REG_R0)
            self.events.append((name,struct.unpack('<5I',self.u.mem_read(r,20)) if name=='rect' else r))
            return self.level if name=='level' else 0
        for name,entry in [('rect',bp.RECT),('clear',bp.CLEAR),('image',bp.IMAGE),('level',self.pre)]:
            self.stub(entry,lambda k=name:record(k))
        for cb in self.post: self.stub(cb,lambda k=cb:record(k))
        def copy():
            self.u.mem_write(self.u.reg_read(UC_ARM_REG_R0),bytes(self.u.mem_read(self.u.reg_read(UC_ARM_REG_R1),92)))
        self.stub(0x10199BDC,copy)
    def draw(self,mv=7780,t=1000,w=60,h=32,x=2,y=396):
        sp=STACK+0x80000
        self.events.clear()
        u=self.u
        self.put(bp.VOLTAGE,mv);self.put(rb.MS_CLOCK,t)
        u.mem_write(sp,bytes(92))
        u.mem_write(sp+20,struct.pack('<HHhh',w,h,x,y))
        self.put(sp+92,STOP|1)
        u.reg_write(UC_ARM_REG_SP,sp);u.reg_write(UC_ARM_REG_R0,sp)
        u.emu_start(addr(self.m['ready_banner']['draw']),STOP,count=40000)
        self.assertEqual(u.reg_read(UC_ARM_REG_PC),STOP)
        self.assertEqual(u.reg_read(UC_ARM_REG_SP),sp+96)
        names=[x[0] for x in self.events]
        self.assertEqual(names[-len(self.post):],self.post)
        return names[:-len(self.post)]
    def test_one_renderer_and_fallthrough(self):
        self.setup_graphics()
        self.assertIn(addr(self.m['focus_lock']['draw_stub']), self.post)
        events=self.draw()
        self.assertEqual(events.count('clear'),1)
        self.assertNotIn('image',events)
        self.assertNotIn('level',events)
        self.assertEqual(self.draw(w=59),['level','image'])
        self.assertEqual(self.events[0][1],self.events[1][1])
        self.level=1
        self.assertEqual(self.draw(w=36),['level'])
    def test_badge_and_battery_same_frame(self):
        self.setup_graphics()
        self.cx.call(addr(self.m['ready_banner']['on_load']))
        names=self.draw()
        self.assertEqual(names.count('image'),1)
        self.assertEqual(names.count('clear'),1)
        self.assertEqual(self.read(addr(self.m['ready_banner']['state'])),rb.SHOWING)
    def test_stock_fallback(self):
        self.setup_graphics()
        for kw in [dict(x=-1),dict(h=31),dict(x=80),dict(y=430),dict(y=391),dict(mv=4999),dict(mv=9501)]:
            self.assertEqual(self.draw(**kw),['level','image'])
        for a in (rb.VIEW_KIND,rb.TARGET,rb.UI_SERVICE_PHASE,*rb.OVERLAY_BUSY):
            prev=bytes(self.u.mem_read(a,1));self.u.mem_write(a,b'\x03')
            self.assertEqual(self.draw(),['level','image'])
            self.u.mem_write(a,prev)
    def test_median_gate_recovery_wrap_and_timeout(self):
        self.setup_graphics()
        def sample(mv,t,pct,alarm):
            self.draw(mv,t)
            self.assertEqual(list(self.u.mem_read(self.state+4,3)),[1,pct,int(alarm)])
            self.assertIn(bp.RED if alarm else bp.WHITE,[v[4] for k,v in self.events if k=='rect'])
        sample(7780,0xffffff00,55,False)
        sample(7540,0x10,55,True)
        for i in range(3): sample(7740,244+i*500,55 if i<2 else 47,i<2)
        sample(8480,18000,100,False)
        self.draw(100,18001)
        sample(7540,18002,20,True)
    def test_desktop_reference(self):
        reader=addr(self.m['battery_percent']['gauge']['reader'])
        vectors=json.loads((Path(__file__).parent/'studio_vectors.json').read_text())
        for i,(raw,expected,alert) in enumerate(vectors):
            pct=self.cx.call(reader,(raw,(500*i)&0xffffffff))
            self.assertEqual((pct,self.u.reg_read(UC_ARM_REG_R1)),(expected,alert),i)
    def test_confirmation_and_low_hysteresis(self):
        reader=addr(self.m['battery_percent']['gauge']['reader'])
        seq=[55,54,54,54,54,20,21,20,21,20,21,20,23,23,23]
        got=[(self.cx.call(reader,(x,500*i)),self.u.reg_read(UC_ARM_REG_R1)) for i,x in enumerate(seq)]
        self.assertEqual([p for p,l in got[:5]],[55,55,55,55,54])
        self.assertTrue(all(l for p,l in got[5:-1]))
        self.assertEqual(got[-1],(23,0))
    def test_status_jump_values_expiry(self):
        self.setup_graphics()
        self.draw(7780);self.draw(7540,1500)
        page=RAM+self.menu['status_page']['page_offset']
        self.put(page+40,addr(self.menu['pages']['974']['metadata']))
        self.u.mem_write(page+22,struct.pack('<HH',7,0))
        rows={}
        def text():
            r=self.u.reg_read(UC_ARM_REG_R0)
            rows[self.u.reg_read(UC_ARM_REG_R1)]=bytes(self.u.mem_read(r,32)).split(b'\0')[0].decode()
        self.stub(self.ff['text_ascii'],text)
        for a in [self.ff['text'],0x1045f732,0x1045d54c]: self.stub(a,lambda:0)
        self.cx.call(self.ff['status_action'],(page,0))
        self.assertEqual(struct.unpack('<HH',self.u.mem_read(page+22,4)),(0,16))
        status=self.menu['status_page']
        values=lambda:[rows[status['value_slots'][k]] for k in status['rows'][16:]]
        self.assertEqual(values(),['7540mV','20%','55%','LOW','0 ms','Median 5','500 ms','20% / 23%'])
        self.put(rb.MS_CLOCK,16501);self.cx.call(self.ff['status_rows'],(page,))
        self.assertEqual(values()[2:5],['--']*3)
        self.put(bp.VOLTAGE,0);self.cx.call(self.ff['status_rows'],(page,))
        self.assertEqual(values()[:5],['--']*5)
    def setup_recipes(self):
        self.cache=addr(self.m['photo_lut']['cache_addr'])
        self.put(self.cache,6*256+1)
        for i in range(6):
            with (Path(args[3])/f'LUT{i+1:02}.YF4').open('rb') as f: name=f.read(80)[48:80]
            entry=self.cache+4+i*photo_lut.CACHE_ENTRY_BYTES
            self.put(entry,1);self.u.mem_write(entry+4,name)
        self.save=1;self.hud=[]
        self.stub(self.ff['cfg_write'],lambda:self.save)
        self.stub(fn.UI_STATE_FN,lambda:0)
        self.stub(fn.GET,lambda:0)
        self.stub(self.m['photo_lut']['draw_hud'],lambda:self.hud.append(self.u.reg_read(UC_ARM_REG_R0)))
        self.u.mem_write(rb.UI_SERVICE_PHASE,b'\x00') # omit the native PC refresh
        self.take=addr(self.m['fn_zebra']['functions']['fn_take'])
        self.button=RAM+self.m['fn_zebra_control']['state_offset']+8
        self.put(self.button,2)
        self.plut=RAM+self.m['photo_lut_control']['state_offset']
        self.grain=RAM+self.m['film_grain_control']['state_offset']
        self.soft=RAM+self.m['soft_focus_control']['state_offset']
        self.put(self.soft,2);self.put(self.soft+8,2)
    def press(self,t,key=2):
        self.put(rb.MS_CLOCK,t)
        return self.cx.call(self.take,(key,))
    def effect(self):
        return (self.read(self.plut),self.read(self.grain),STRENGTH_ORDER[self.read(self.grain+8)],
                self.read(self.soft),self.read(self.soft+8))
    def test_cached_boot_and_rescan_busy(self):
        self.setup_recipes()
        entry=addr(self.m['studio_recipes']['apply'])&~1
        self.assertIn(entry,self.inits)
        self.put(self.plut,3)
        self.assertEqual(self.cx.call(entry),1)
        self.assertEqual(self.effect(),(3,1,2,0,0))
        self.put(self.cache,6*256+3)
        self.press(500)
        self.assertEqual(self.hud,[])
        self.assertEqual(self.effect(),(3,1,2,0,0))
    def test_linked_fn2_button_entry(self):
        self.setup_recipes()
        self.assertEqual(self.cx.call(self.key.address,(0,)),0)
        self.assertEqual(self.hud,[1])
    def test_badge_position(self):
        from z30_extensions.features.photo.photo_lut_hud import HUD_X
        x,y,w,h=self.m['ready_banner']['box']
        self.assertGreaterEqual(x,0)
        self.assertLessEqual(x+w,HUD_X-8)
    def test_six_taps_and_off_restore(self):
        self.setup_recipes()
        for i,expected in enumerate([(1,1,2,1,0),(2,1,1,1,2),(3,1,2,0,0),(4,1,4,1,1),
                                     (5,1,2,1,0),(6,2,5,0,0),(0,0,3,2,2)]):
            self.assertEqual(self.press(i*500),1)
            self.assertEqual(self.effect(),expected)
            self.assertEqual(self.press(i*500+30),1)
            self.assertEqual(self.effect(),expected)
        self.assertEqual(self.hud,[1,2,3,4,5,6,0])
    def test_failed_save_unrelated_lut_and_empty_card(self):
        self.setup_recipes()
        self.press(0);before=self.effect()
        self.save=0;self.press(500)
        self.assertEqual(self.effect(),before);self.assertEqual(self.hud,[1])
        self.save=1;self.u.mem_write(self.cache+8+photo_lut.CACHE_ENTRY_BYTES,b'other\0')
        self.press(1000);self.assertEqual(self.effect(),(2,0,3,2,2))
        self.put(self.cache,1);self.press(1500)
        self.assertEqual(self.hud,[1,2])
    def test_fn_unassigned_fn1_video(self):
        self.setup_recipes()
        self.assertEqual(self.press(0,1),0)
        self.put(self.button,0);self.assertEqual(self.press(500),0)
        self.put(self.button,2);self.u.mem_write(fn.MODE+0x44,b'\x01')
        self.assertEqual(self.press(1000),0)
        self.assertEqual(self.hud,[])

if __name__=='__main__':
    args=sys.argv[1:5]
    unittest.main(argv=[sys.argv[0],'-v']+sys.argv[5:])
