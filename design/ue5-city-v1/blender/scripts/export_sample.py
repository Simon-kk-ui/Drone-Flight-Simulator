"""Load the saved .blend, export separate reusable asset groups and collision proxies.

FBX files are prepared for later UE import validation, not claimed as UE-tested.
One render mesh per FBX keeps the UCX pairing explicit.
"""
import bpy
import json
from pathlib import Path
from mathutils import Matrix, Vector

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'exports/fbx'
OUT.mkdir(parents=True,exist_ok=True)
deps=bpy.context.evaluated_depsgraph_get()
temp=bpy.data.collections.new('UF_EXPORT_TEMP')
bpy.context.scene.collection.children.link(temp)

def combine(name,objects,origin):
    vertices=[];faces=[];uvs=[];material_indices=[];materials=[]
    for obj in objects:
        if obj.type not in {'MESH','CURVE','FONT'} or obj.hide_render:continue
        evaluated=obj.evaluated_get(deps)
        mesh=evaluated.to_mesh(preserve_all_data_layers=True,depsgraph=deps)
        if not mesh:continue
        start=len(vertices)
        vertices.extend(tuple(obj.matrix_world@v.co-origin) for v in mesh.vertices)
        mapping={}
        for i,mat in enumerate(mesh.materials):
            if mat not in materials:materials.append(mat)
            mapping[i]=materials.index(mat)
        uv=mesh.uv_layers.active
        for poly in mesh.polygons:
            faces.append(tuple(start+i for i in poly.vertices))
            material_indices.append(mapping.get(poly.material_index,0))
            uvs.append([tuple(uv.data[i].uv) if uv else (0.,0.) for i in poly.loop_indices])
        evaluated.to_mesh_clear()
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.update()
    for m in materials:mesh.materials.append(m)
    uv=mesh.uv_layers.new(name='UV0')
    for poly,coords,mi in zip(mesh.polygons,uvs,material_indices):
        poly.material_index=mi
        for loop,xy in zip(poly.loop_indices,coords):uv.data[loop].uv=xy
    obj=bpy.data.objects.new(name,mesh);temp.objects.link(obj)
    return obj

records=[]
groups=[('02_Community','SM_UF_BLD_Community_A_001',(25,29,0)),
        ('03_Residential','SM_UF_BLD_Residential_A_001',(-53,39,0)),
        ('04_Office','SM_UF_BLD_Office_A_001',(54,55,0)),
        ('05_Retail','SM_UF_BLD_Retail_A_001',(-53,19,0)),
        ('06_Training','SM_UF_TR_GroundPractice_A_001',(29,-31,0))]
for group,name,center in groups:
    origin=Vector(center)
    obj=combine(name,bpy.data.collections[group].objects,origin)
    helpers=[]
    sources=[o for o in bpy.data.collections['90_Collision'].objects if o.get('source_group')==group]
    for i,source in enumerate(sources):
        co=source.copy();co.data=source.data.copy();co.name=f'UCX_{name}_{i:02d}'
        temp.objects.link(co);co.matrix_world=Matrix.Translation(-origin)@source.matrix_world
        co.hide_set(False);co.hide_render=False;helpers.append(co)
    bpy.ops.object.select_all(action='DESELECT')
    for item in [obj]+helpers:item.select_set(True)
    bpy.context.view_layer.objects.active=obj
    path=OUT/(name+'.fbx')
    bpy.ops.export_scene.fbx(filepath=str(path),use_selection=True,object_types={'MESH'},
        global_scale=1.0,apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',
        axis_forward='-Y',axis_up='Z',use_mesh_modifiers=True,mesh_smooth_type='FACE',
        use_triangles=True,add_leaf_bones=False,bake_anim=False,path_mode='AUTO')
    bpy.context.view_layer.update()
    records.append({'mesh':name,'file':path.name,'blender_origin_m':center,'dimensions_m':list(obj.dimensions),
                    'collision_count':len(helpers),'material_slots':len(obj.data.materials),
                    'triangles':sum(len(p.vertices)-2 for p in obj.data.polygons)})
    for item in [obj]+helpers:
        mesh=item.data;bpy.data.objects.remove(item,do_unlink=True)
        if mesh.users==0:bpy.data.meshes.remove(mesh)

# A 1m calibration mesh must import into UE as 100 x 100 x 100cm.
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,0))
cube=bpy.context.object;cube.name='SM_UF_Calibration_1m'
bpy.ops.export_scene.fbx(filepath=str(OUT/(cube.name+'.fbx')),use_selection=True,object_types={'MESH'},
    global_scale=1.0,apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',axis_forward='-Y',axis_up='Z',bake_anim=False)
bpy.data.objects.remove(cube,do_unlink=True)
bpy.data.collections.remove(temp)
(OUT/'manifest.json').write_text(json.dumps({'units':'meters in Blender; verify 1m cube as 100cm in UE',
    'status':'FBX exported; UE import NOT tested','assets':records,
    'material_setup':'Rebuild shared UE materials from supplied BC/ORM/NRM textures. ORM: R=AO G=roughness B=metallic. Flip normal green channel for UE.',
    'placement':'Origin locations are Blender +X east, +Y north, +Z up; check coordinate conversion with calibration before placing automatically.'},ensure_ascii=False,indent=2),encoding='utf-8')
print('UF_EXPORT_COMPLETE',len(records),'asset groups plus calibration cube',flush=True)
