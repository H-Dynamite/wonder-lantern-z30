# SPDX-License-Identifier: LicenseRef-Wonder-Lantern-Community
"""Opt-in Studio card profile. Apply on menu restore and successful color commits.
Names come from validated, cached YF4 headers. No new file reads on Fn events.
"""
from ...assembly import assemble, constant as c, invoke as n
from ...host.film_grain import STRENGTH_ORDER
from ..card.ready_banner import MS_CLOCK

# YF4 name, grain (1..6), white mist (0=off, 1..3). Monochrome uses HP5.
LOOKS = [('01-Sunlit',2,1), ('02-Celadon',1,3), ('03-Harbour',2,0),
         ('04-Sepia',4,2), ('05-Twilight',2,1), ('06-Silver',5,0)]


def install(plan, f):
    table = plan.alloc(b''.join(bytes([2 if i==5 else 1, STRENGTH_ORDER.index(grain),
                                       int(soft>0), max(0,soft-1)]) + name.encode().ljust(16,b'\0')
                                for i,(name,grain,soft) in enumerate(LOOKS)))
    # current recipe index + saved grain/soft pairs (style, strength).
    state = plan.alloc(bytes(20))
    entry = f['studio_apply']
    plan.put(entry, assemble(f"""
        push {{r4-r10,lr}};
        {n(f['grain_get'])}movs r4,r0;beq done;
        {n(f['soft_get'])}movs r5,r0;beq done;
        {n(f['plut_get'])}cmp r0,#0;beq done;
        {c('r6',state)}ldr r7,[r0];ldr r8,[r6];
        cmp r7,#1;blo manual;cmp r7,#{len(LOOKS)};bhi manual;
        {c('r1',f['plut_core_cell'])}ldr r1,[r1];cmp r1,#0;beq manual;
        mov r0,r7;adds r1,#21;blx r1;cmp r0,#0;beq manual;
        {c('r9',table)}subs r1,r7,#1;movs r2,#20;mla r9,r1,r2,r9;
        add r1,r9,#4;movs r2,#0;
        check:ldrb r3,[r1,r2];ldrb r10,[r0,r2];cmp r3,r10;bne manual;
        cmp r3,#0;beq match;adds r2,#1;cmp r2,#16;blo check;b manual;
        match:cmp r7,r8;beq done;cmp r8,#0;bne apply;
        ldr r0,[r4];str r0,[r6,#4];ldr r0,[r4,#8];str r0,[r6,#8];
        ldr r0,[r5];str r0,[r6,#12];ldr r0,[r5,#8];str r0,[r6,#16];
        apply:ldrb r0,[r9];ldrb r1,[r9,#1];ldrb r2,[r9,#2];ldrb r3,[r9,#3];b publish;
        manual:cmp r8,#0;beq done;movs r7,#0;
        ldr r0,[r6,#4];ldr r1,[r6,#8];ldr r2,[r6,#12];ldr r3,[r6,#16];
        publish:str r1,[r4,#8];str r3,[r5,#8];str r0,[r4];str r2,[r5];dmb ish;str r7,[r6];
        done:movs r0,#1;pop {{r4-r10,pc}};
    """, entry, 288))
    plan.features['studio_recipes'] = dict(looks=LOOKS, button='Fn2', verified_on_camera=False,
                                            state=hex(state), apply=hex(entry|1))


def tap(plan, f, plut, core, mode, ui_state):
    # Reconcile after the boot slot scan, even if ensure() ran before scan.
    plan.on_load(int(plan.features['studio_recipes']['apply'],16) & ~1)
    # Require a photo LUT assignment. Prevent repeated press reports
    # from cycling twice. Zero cache count means no choices: keep the current mode.
    timer = plan.alloc(bytes(8))
    entry = plan.alloc(bytes(224))
    address = lambda x,k:int(x[k],16)
    plan.put(entry,assemble(f"""
        push {{r4-r6,lr}};
        {c('r0',mode)}ldrb r0,[r0,#0x44];cmp r0,#0;bne no;
        {n(ui_state)}cmp r0,#0;bne no;
        movs r0,#2;{n(f['fn_plut_shadow'])}cmp r0,#0;beq no;
        {c('r4',timer)}{c('r0',MS_CLOCK)}ldr r5,[r0];ldr r0,[r4,#4];cmp r0,#0;beq step;
        ldr r0,[r4];subs r0,r5,r0;cmp r0,#250;blo taken;
        step:{c('r0',address(core,'cache_addr'))}ldr r0,[r0];and r1,r0,#3;cmp r1,#1;bne taken;
        lsrs r0,r0,#8;beq taken;
        {n(address(plut,'plut_get'))}cmp r0,#0;beq taken;
        ldr r0,[r0];movs r1,#1;{n(address(core,'next_slot'))}mov r6,r0;
        str r5,[r4];movs r1,#1;str r1,[r4,#4];
        {n(address(plut,'plut_select'))}cmp r0,#1;bne taken;
        mov r0,r6;{n(address(core,'draw_hud'))}
        taken:movs r0,#1;pop {{r4-r6,pc}};
        no:movs r0,#0;pop {{r4-r6,pc}};
    """,entry,224))
    plan.features['studio_recipes']['tap'] = hex(entry|1)
    return (f'cmp r0,#2;bne regular;push {{r4,lr}};{n(entry)}cmp r0,#0;beq fallback;'
            'pop {r4,pc};fallback:pop {r4,lr};movs r0,#2;regular:')
