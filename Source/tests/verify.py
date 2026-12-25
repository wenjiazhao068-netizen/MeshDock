"""Check the output of a just-completed --qa run with the public fixtures."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[2]
tmp=root/'Temp'
out=tmp/'qa-export'
rows=json.loads((tmp/'qa.json').read_text(encoding='utf8'))
assert isinstance(rows,list),rows
d={e['test']:e['result'] for e in rows}
assert 'fatal' not in d,d.get('fatal')
assert d['structure']['objects']==26 and d['structure']['triangles']==312
assert d['structure']['boundary']==0 and d['animated']
assert d['print-cleared'] and not d['print']['unknown']
assert d['pin'] and d['restored']=='复核上盖与底座间隙'
assert d['otherNotes']==0 and d['inbox'] and d['inboxNotesAfterClear']==0
assert float(d['measure'].split()[0])>0
for ext in ['obj','fbx','ply','stl','3mf','gltf']:
    r=d['qa.'+ext]
    assert r['tris']==12 and r['size']==[10,20,30],r
assert d['broken.glb']['retained']=='qa.gltf' and d['broken.glb']['error']
assert (out/'qa.glb').read_bytes()==(root/'Examples'/'DockKit.glb').read_bytes()
assert (out/'qa.png').read_bytes().startswith(b'\x89PNG') and (out/'qa.png').stat().st_size>10000
assert ET.parse(out/'qa.svg').getroot().attrib['viewBox']=='0 0 1200 848'
notes=json.loads((out/'qa.json').read_text(encoding='utf8'))
assert notes['notes'][0]['hash']==notes['hash'] and notes['notes'][0]['region']
report=json.loads((out/'print.json').read_text(encoding='utf8'))
assert report['checked']==26 and report['missed']==0 and report['counts']==d['print']
print('PASS | 7 formats, animation, print, selection, notes, isolation by file, inbox, invalid file, PNG/SVG/GLB/JSON')