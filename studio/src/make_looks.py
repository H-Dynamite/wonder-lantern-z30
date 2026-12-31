"""Create a new local color library using the adjacent WL host tools, without touching a camera or card."""
import hashlib
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root.parent/'src'))
from z30_extensions.host.photo_lut import build_dltp_from_cube_text,read_table_file
def main():
    dest=root/'Camera'/'Z30'/'LUT'
    for src in sorted((root/'Color').glob('[0-9][0-9]-*.cube')):
        n=int(src.stem[:2])
        if not 1<=n<=16:raise ValueError(src.name)
        out=dest/f'LUT{n:02d}.YF4'
        if not out.exists():
            build_dltp_from_cube_text(src.read_text(),out,title=src.stem,source=src.name)
        header,_,table=read_table_file(out)
        if len(table)!=67108864 or hashlib.sha256(table).digest()!=header[16:48]:
            raise ValueError(out.name)
        print(out.name, 'OK')
if __name__=='__main__': main()
