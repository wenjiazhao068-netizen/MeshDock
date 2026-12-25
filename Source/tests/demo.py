"""Small, self-contained glTF test case with a standard hinge animation. Units are mm."""
import json
import math
from pathlib import Path
import struct
root = Path(__file__).resolve().parents[2]
out = root / 'Examples'
out.mkdir(exist_ok=True)
data = bytearray()
g = dict(asset=dict(version='2.0', generator='MeshDock example builder'), scene=0,
         scenes=[dict(nodes=[0,1])], nodes=[dict(name='Base',children=[]),
         dict(name='Cover',children=[],translation=[0,.041,-.043])],
         meshes=[],materials=[],accessors=[],bufferViews=[])
def acc(values,kind,comp=5126):
    while len(data)%4: data.append(0)
    n = len(data)
    for v in values:
        data.extend(struct.pack('<'+('f' if comp==5126 else 'H')*len(v),*v))
    i = len(g['accessors'])
    a=dict(bufferView=i,componentType=comp,count=len(values),type=kind)
    if comp==5126 and kind!='VEC4':
        a.update(min=[min(x) for x in zip(*values)],max=[max(x) for x in zip(*values)])
    g['bufferViews'].append(dict(buffer=0,byteOffset=n,byteLength=len(data)-n))
    g['accessors'].append(a)
    return i

for name,col,metal in [('Graphite','263946',.4),('Marine','087c79',.27),
                       ('Silver','a2bbc2',.8),('Amber','f6a839',.33),('Mint','79e3c7',.18)]:
    rgba=[(i/255)**2.2 for i in bytes.fromhex(col)]+[1]
    g['materials'].append(dict(name=name,pbrMetallicRoughness=dict(baseColorFactor=rgba,
                         metallicFactor=metal,roughnessFactor=.36)))
# Outward-wound, planar faces with independent normals.
vertices=[]; normals=[]; index=[]
for axis in range(3):
    for sign in (-1,1):
        start=len(vertices)
        for u,v in ((-1,-1),(1,-1),(1,1),(-1,1)):
            p=[0,0,0]; p[axis]=sign
            normals.append(tuple(p))
            p[(axis+1)%3]=u; p[(axis+2)%3]=v*sign
            vertices.append(tuple(t/2 for t in p))
        index.extend((start+k,) for k in [0,1,2,0,2,3])
p=acc(vertices,'VEC3');n=acc(normals,'VEC3');ix=acc(index,'SCALAR',5123)
for i in range(len(g['materials'])):
    g['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=p,NORMAL=n),indices=ix,material=i)]))
def block(group,name,mat,center,size):
    g['nodes'][group]['children'].append(len(g['nodes']))
    g['nodes'].append(dict(name=name,mesh=mat,translation=[v/1000 for v in center],
                          scale=[v/1000 for v in size]))
block(0,'Bottom',0,(0,4,0),(144,8,86))
block(0,'Insert',1,(0,13,0),(128,10,70))
for s in [-1,1]:
    block(0,'Side'+str(s),1,(68*s,24,0),(8,32,86))
    block(0,'Wall'+str(s),1,(0,24,39*s),(128,32,8))
    block(0,'Foot'+str(s),0,(57*s,-2,0),(15,4,70))
    block(1,'Brace'+str(s),2,(56*s,17,43),(8,4,78))
    block(0,'Catch'+str(s),2,(43*s,30,45),(15,18,4))
    block(1,'Lock'+str(s),3,(43*s,8,88),(15,12,4))
    for z in [-1,1]:
        block(0,'Guard'+str(s)+str(z),0,(73*s,20,33*z),(2,39,14))
block(1,'Lid',0,(0,4,43),(144,8,86))
block(1,'Cap',1,(0,11.5,43),(144,7,86))
block(1,'Panel',0,(0,17,43),(76,4,43))
for s in [-1,1]:
    block(1,'Mark'+str(s),4,(12*s,20,43),(12,2,22))
    block(0,'HandleSide'+str(s),0,(19*s,22,49),(6,8,12))
block(0,'Grip',3,(0,22,58),(44,8,6))
times=acc([(0,),(2,)],'SCALAR')
rot=acc([(0,0,0,1),(-math.sin(math.radians(50)),0,0,math.cos(math.radians(50)))],'VEC4')
g['animations']=[dict(name='Open',channels=[dict(sampler=0,target=dict(node=1,path='rotation'))],
                      samplers=[dict(input=times,output=rot,interpolation='LINEAR')])]
g['buffers']=[dict(byteLength=len(data))]
j=json.dumps(g,separators=(',',':')).encode()
j+=b' '*(-len(j)%4)
file=out/'DockKit.glb'
file.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(data),len(j),b'JSON')+
                 j+struct.pack('<I4s',len(data),b'BIN\0')+data)
print(file.name,len(g['nodes'])-2,'parts')