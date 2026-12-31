# SPDX-License-Identifier: LicenseRef-Wonder-Lantern-Community
"""Z30 Studio private offline build. Consumes local files. Never writes a loader."""
import hashlib, json, sys
from pathlib import Path
from z30_extensions import card
from z30_extensions.container import extract_eg
from z30_extensions.platform import profile

FEATURES = ['battery-percent','focus-lock','custom-disp','focal-length','photo-lut',
            'imenu-page2','film-grain','soft-focus','date-stamp']
TAG = 'Studio 0.4'
def inputs(stock_file, kit):
    stock = extract_eg(Path(stock_file).read_bytes())
    errors = profile.get().verify(stock)
    if errors:
        raise ValueError(errors)
    resident = card.load_resident(Path(kit)/card.RESIDENT_NAME,Path(kit)/card.REPORT_NAME)
    if resident.identity != 0x6926a9df:
        raise ValueError('Unexpected resident')
    return stock,resident

def make(stock, resident, features=FEATURES):
    return card.build_card(stock,features,resident,menu_tab=True,build_tag=TAG,studio_recipes=True)

if __name__ == '__main__':
    stock,resident = inputs(*sys.argv[1:3])
    patch, report = make(stock,resident)
    blob = card.pack(patch)
    if card.pack(card.parse(blob)) != blob:
        raise ValueError('pack/parse round trip')
    restore = card._restore_check(stock,resident,patch,[],False)
    out = Path(sys.argv[3])
    out.mkdir(parents=True,exist_ok=True)
    (out/'WL.PATCH').write_bytes(blob)
    summary = dict(tag=TAG,host='Z30 C 1.20',resident_id=hex(resident.identity),tested_on_camera=False,
                   features=report['enabled_features'],size=len(blob),sha256=hashlib.sha256(blob).hexdigest(),
                   restore=restore, recipes=report['features']['studio_recipes']['looks'], battery=report['features']['battery_percent'],
                   status=report['features']['menu_framework']['status_page']['rows'])
    print(summary['size'],summary['sha256'],summary['features'])
    (out/'build.json').write_text(json.dumps(summary,indent=2)+'\n')
