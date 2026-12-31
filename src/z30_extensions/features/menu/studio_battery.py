# SPDX-License-Identifier: LicenseRef-Wonder-Lantern-Community
"""Optional third screen of Status. Rows 16..23 reuse the existing screen ring."""
from ...assembly import constant as c, invoke as n
from ..photo.studio_gauge import EXPIRY, INTERVAL
from ..card.ready_banner import MS_CLOCK
from ..photo.battery_percent import VOLTAGE

LABELS = dict(bat_mv='Pack voltage', bat_raw='Estimate', bat_screen='LV display',
              bat_warn='LV warning', bat_age='Sample age', bat_filter='Filter',
              bat_rate='Min interval', bat_limits='Warn / clear')
FIRST = 16


def data(plan):
    return {name: plan.alloc(text.encode('ascii') + bytes(1)) for name, text in
            dict(low='LOW', ok='Normal', mode='Median 5', rate=f'{INTERVAL} ms',
                 limits='20% / 23%', ms=' ms').items()}


def action():
    # Jump to the last full screen using the stock cursor fields. OK refreshes the values.
    return f"""
        cmp r6,#7;bne check_detail;
        movs r6,#{FIRST};strh r6,[r4,#24];movs r0,#0;strh r0,[r4,#22];b sa_redraw;
        check_detail:cmp r6,#{FIRST};bhs sa_redraw;
    """


def fmt(f, state, data):
    call = lambda key: n(f[key])
    return f"""
        cmp r4,#{FIRST};blo ordinary;
        cmp r4,#21;beq filter_label;cmp r4,#22;beq rate_label;cmp r4,#23;beq limits_label;
        {c('r7',VOLTAGE)} ldr r7,[r7];mov r0,r7;{call('diag_bat_pct')}
        cmp r0,#100;bhi put_dash;mov r8,r0;
        cmp r4,#16;beq mv;cmp r4,#17;beq pct;
        {c('r7',state)}ldrb r0,[r7,#4];cmp r0,#0;beq put_dash;
        {c('r0',MS_CLOCK)}ldr r1,[r0];ldr r0,[r7];subs r1,r1,r0;
        movw r0,#{EXPIRY};cmp r1,r0;bhi put_dash;
        cmp r4,#20;beq age;cmp r4,#19;beq alert;
        ldrb r8,[r7,#5];
        pct:mov r0,r5;mov r1,r8;{call('diag_u32')}
        movs r1,#37;strb r1,[r0],#1;movs r1,#0;strb r1,[r0];b bat_done;
        mv:mov r0,r5;mov r1,r7;{call('diag_u32')}{c('r1',data['mv_only'])}b unit;
        age:mov r0,r5;{call('diag_u32')}{c('r1',data['ms'])}b unit;
        alert:ldrb r0,[r7,#6];cmp r0,#0;beq normal;
        {c('r1',data['low'])}b string;
        normal:{c('r1',data['ok'])}b string;
        filter_label:{c('r1',data['mode'])}b string;
        rate_label:{c('r1',data['rate'])}b string;
        limits_label:{c('r1',data['limits'])}
        string:mov r0,r5;
        unit:{call('diag_str')}
        bat_done:movs r0,#1;b out;
        ordinary:
    """
