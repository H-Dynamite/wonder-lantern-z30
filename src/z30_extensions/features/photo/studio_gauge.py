# SPDX-License-Identifier: LicenseRef-Wonder-Lantern-Community
"""Studio v0.4. RAM-only card gauge. One writer (live-view draw), menu reads only."""
from ...assembly import assemble, constant as c, invoke as n
from ..card import ready_banner as rb

# u32 last sample tick; u8 valid, display, alarm, candidate, history[5], recovery count.
STATE_BYTES = 16
INTERVAL = 500
EXPIRY = 15000


def gate():
    return f"""
        {c('r0',rb.TARGET)} ldrb r0,[r0];cmp r0,#{rb.OSD_TARGET};bne stock;
        {c('r0',rb.VIEW_KIND)} ldrb r0,[r0];cmp r0,#0;bne stock;
        {c('r0',rb.UI_SERVICE_PHASE)} ldrb r0,[r0];subs r0,#1;cmp r0,#1;bhi stock;
        {c('r0',rb.OVERLAY_BUSY[0])} ldr r0,[r0];cmp r0,#0;bne stock;
        {c('r0',rb.OVERLAY_BUSY[1])} ldr r0,[r0];cmp r0,#0;bne stock;
    """


def filter_code(entry, state):
    # r0 = instantaneous integer percent or 101, r1 = u32 clock.
    # Median commutes with the monotone quantised voltage curve.
    # Keep the five inputs in chronological order and sort only a local copy.
    return assemble(f"""
        push {{r4-r7,lr}};sub sp,#12;{c('r4',state)}
        cmp r0,#100;bhi invalid;
        ldrb r2,[r4,#4];cmp r2,#0;beq first;
        ldr r2,[r4];subs r2,r1,r2;movw r3,#{EXPIRY};cmp r2,r3;bhi first;
        cmp r0,#23;bhs rate;
        movs r3,#0;strb r3,[r4,#13];cmp r0,#20;bhi rate;
        movs r3,#1;strb r3,[r4,#6];
        rate:cmp r2,#{INTERVAL};blo cached;
        cmp r0,#23;blo store;
        ldrb r3,[r4,#13];cmp r3,#3;bhs store;adds r3,#1;strb r3,[r4,#13];
        store:
        str r1,[r4];ldrb r3,[r4,#12];ldr r2,[r4,#8];lsrs r2,r2,#8;
        orr r2,r2,r3,lsl #24;str r2,[r4,#8];strb r0,[r4,#12];
        str r2,[sp];strb r0,[sp,#4];
        movs r5,#4;
        sort_outer:mov r2,sp;mov r6,r5;
        sort_inner:ldrb r0,[r2];ldrb r1,[r2,#1];cmp r0,r1;bls ordered;
        strb r1,[r2];strb r0,[r2,#1];
        ordered:adds r2,#1;subs r6,#1;bne sort_inner;
        subs r5,#1;bne sort_outer;
        ldrb r0,[sp,#2];ldrb r1,[r4,#5];
        cmp r0,#0;beq accept;cmp r0,r1;beq accept;
        cmp r1,#20;bls delta;cmp r0,#20;bls accept;
        delta:subs r2,r1,r0;adds r2,#1;cmp r2,#2;bhi accept;
        ldrb r2,[r4,#7];cmp r0,r2;beq accept;
        strb r0,[r4,#7];b recover;
        accept:strb r0,[r4,#5];movs r2,#255;strb r2,[r4,#7];
        recover:ldrb r0,[r4,#5];cmp r0,#23;blo cached;
        ldrb r0,[r4,#13];cmp r0,#3;blo cached;
        movs r0,#0;strb r0,[r4,#6];b cached;
        first:str r1,[r4];strb r0,[r4,#5];movs r2,#0;strb r2,[r4,#13];cmp r0,#20;it ls;movls r2,#1;
        strb r2,[r4,#6];movs r2,#255;strb r2,[r4,#7];
        movs r2,#8;fill:strb r0,[r4,r2];adds r2,#1;cmp r2,#13;blo fill;
        movs r2,#1;strb r2,[r4,#4];
        cached:ldrb r0,[r4,#5];ldrb r1,[r4,#6];b done;
        invalid:movs r1,#0;strb r1,[r4,#4];movs r0,#101;
        done:add sp,#12;pop {{r4-r7,pc}};
    """, entry, 320)


def sample(reader):
    return f"""mov r0,r5;{c('r1',rb.MS_CLOCK)}ldr r1,[r1];{n(reader)}
        mov r5,r0;mov r9,r1;"""
