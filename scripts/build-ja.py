"""python scripts/build-ja.py path/to/mecab-ipadic
Source https://github.com/taku910/mecab at 61b90ba6e669dc2d7d533d4a80d206f3b31d52b1.
Omit person, organization and general proper names to avoid guessing name readings. Quantize transition costs.
"""
import csv, gzip, sys, re
from pathlib import Path
src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / 'vendor'
(out/'ipadic.LICENSE').write_bytes((src/'COPYING').read_bytes())
rows = set()
for f in sorted(src.glob('*.csv')):
    if f.stem in ('Noun.name','Noun.org','Noun.proper','Symbol'):
        continue
    for r in csv.reader(f.open(encoding='euc_jp')):
        if not r or not re.fullmatch('[一-龥々ぁ-ゖァ-ヺー]+',r[0]): continue
        assert r[1]==r[2]
        rows.add((r[0],r[1],r[3],r[-1]))
with (src/'matrix.def').open() as f:
    assert next(f).strip()=='1316 1316'
    matrix = bytearray(1316**2)
    for line in f:
        i,j,c = map(int,line.split())
        matrix[i*1316+j]=max(0,min(255,128+round(c/96)))
data = '\n'.join(' '.join(row) for row in sorted(rows))
(out/'ja-ipadic.bin').write_bytes(gzip.compress(matrix+data.encode(),mtime=0))
print(len(rows), (out/'ja-ipadic.bin').stat().st_size)


