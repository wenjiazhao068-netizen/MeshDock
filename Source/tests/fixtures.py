"""Build offline QA samples using Python's standard library. No user inputs."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import json
import struct

ROOT = Path(__file__).resolve().parents[2] / 'Temp' / 'qa-models'
ROOT.mkdir(parents=True, exist_ok=True)

def emit(filename, content):
    (ROOT / filename).write_bytes(content if isinstance(content, bytes) else content.encode('utf-8'))

def coords(values):
    return ' '.join(map(str,values))

# 10 x 20 x 30 cuboid. Coordinates in mm for 3MF, m for glTF, otherwise raw.
v = [(0,0,0),(10,0,0),(10,20,0),(0,20,0),(0,0,30),(10,0,30),(10,20,30),(0,20,30)]
t = [(0,2,1),(0,3,2),(4,5,6),(4,6,7),(0,1,5),(0,5,4),(1,2,6),(1,6,5),
     (2,3,7),(2,7,6),(3,0,4),(3,4,7)]
ns = [(0,0,-1),(0,0,1),(0,-1,0),(1,0,0),(0,1,0),(-1,0,0)]
edges = [(face[i-1],face[i]) for face in t for i in range(3)]
assert len(set(edges)) == 36 and all((b,a) in edges for a,b in edges)

emit('qa.mtl', 'newmtl Copper\nKd 0.85 0.27 0.11\n')
emit('qa.obj', 'mtllib qa.mtl\no QA\n' + ''.join('v '+coords(p)+'\n' for p in v) +
     'usemtl Copper\n'+''.join('f '+coords(i+1 for i in f)+'\n' for f in t))
emit('qa.stl', 'solid QA\n'+''.join(
    'facet normal '+coords(ns[i//2])+'\n outer loop\n'+
    ''.join('  vertex '+coords(v[j])+'\n' for j in f)+' endloop\nendfacet\n'
    for i,f in enumerate(t))+'endsolid QA\n')
emit('qa.ply','''ply
format ascii 1.0
element vertex 8
property float x
property float y
property float z
element face 12
property list uchar int vertex_indices
end_header
'''+''.join(coords(p)+'\n' for p in v)+''.join('3 '+coords(f)+'\n' for f in t))

binary = struct.pack('<24f36H',*(n/1000 for p in v for n in p),*(n for f in t for n in f))
assert len(binary)==168
emit('qa.bin',binary)
emit('qa.gltf', json.dumps({
    "asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"name":"QA","mesh":0}],
    "meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],
    "accessors":[{"bufferView":0,"componentType":5126,"count":8,"type":"VEC3","min":[0,0,0],"max":[0.01,0.02,0.03]},
                 {"bufferView":1,"componentType":5123,"count":36,"type":"SCALAR"}],
    "bufferViews":[{"buffer":0,"byteLength":96,"target":34962},
                   {"buffer":0,"byteOffset":96,"byteLength":72,"target":34963}],
    "buffers":[{"byteLength":168,"uri":"qa.bin"}]
},indent=2))
emit("broken.glb", b"invalid glb fixture\n")

model = ('<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
         '<resources><object id="1" type="model" name="QA"><mesh><vertices>'+
         ''.join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x,y,z in v)+'</vertices><triangles>'+
         ''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in t)+
         '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>')
rels = ('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>'
        '</Relationships>')
types = ('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
         '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
with ZipFile(ROOT/'qa.3mf','w') as z:
    for filename,data in [('[Content_Types].xml',types),('_rels/.rels',rels),('3D/3dmodel.model',model)]:
        z.writestr(ZipInfo(filename),data,compress_type=ZIP_DEFLATED)

# Minimal ASCII FBX 7.4 for the local three.js loader. UnitScaleFactor 0.1 cm = 1 mm.
verts = ','.join(str(n) for p in v for n in p)
indices = ','.join(str(n) for a,b,c in t for n in (a,b,-c-1))
emit('qa.fbx', '''; FBX 7.4.0 project file
; MeshDock offline sample
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
		P: "UpAxisSign", "int", "Integer", "",1
		P: "FrontAxis", "int", "Integer", "",2
		P: "FrontAxisSign", "int", "Integer", "",-1
		P: "CoordAxis", "int", "Integer", "",0
		P: "CoordAxisSign", "int", "Integer", "",1
		P: "UnitScaleFactor", "double", "Number", "",0.1
	}
}
Objects:  {
	Geometry: 1001, "Geometry::QA", "Mesh" {
		GeometryVersion: 124
		Vertices: *24 {
			a: ''' + verts + '''
		}
		PolygonVertexIndex: *36 {
			a: ''' + indices + '''
		}
	}
	Model: 1002, "Model::QA", "Mesh" {
		Version: 232
		Shading: T
		Culling: "CullingOff"
	}
}
Connections:  {
	C: "OO",1001,1002
	C: "OO",1002,0
}
''')
