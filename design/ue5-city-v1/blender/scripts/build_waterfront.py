"""Urban Flight: deterministic, meter-scale Blender waterfront asset sample.

Run Blender --background --factory-startup --python this_file -- --render
Only the UF_GENERATED collection is replaced. Saves before rendering.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((ROOT / 'specs/UF_Block_Waterfront_A_001_v001.json').read_text(encoding='utf-8'))
ARGS = argparse.ArgumentParser()
ARGS.add_argument('--render', action='store_true')
ARGS.add_argument('--camera', default='all')
ARGS.add_argument('--samples', type=int, default=SPEC['render_samples'])
ARGS.add_argument('--export', action='store_true')
OPT = ARGS.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
random.seed(SPEC['random_seed'])
for folder in ['blender/assets', 'blender/renders', 'textures', 'exports/fbx', 'validation']:
    (ROOT / folder).mkdir(parents=True, exist_ok=True)

old = bpy.data.collections.get('UF_GENERATED')
if old:
    for obj in list(old.all_objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.collections.remove(old)
else:
    for obj in list(bpy.context.scene.objects):
        if obj.name in {'Cube', 'Camera', 'Light'}:
            bpy.data.objects.remove(obj, do_unlink=True)
root = bpy.data.collections.new('UF_GENERATED')
bpy.context.scene.collection.children.link(root)
COLS = {}
for name in ['00_Terrain', '01_Streets', '02_Community', '03_Residential', '04_Office', '05_Retail', '06_Training', '07_Landscape', '08_Furniture', '09_Vehicles', '90_Collision', '99_Presentation']:
    col = bpy.data.collections.new(name)
    root.children.link(col)
    COLS[name] = col
CURRENT = COLS['00_Terrain']
COLLIDERS = []
MAT = {}
CACHE = {}


def material(name, rgb, rough=.6, metal=0, texture=None, emit=0):
    m = bpy.data.materials.new('M_UF_' + name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*rgb, 1)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    if emit:
        bs.inputs['Emission Color'].default_value = (*rgb, 1)
        bs.inputs['Emission Strength'].default_value = emit
    if texture:
        build_surface_images(m, bs, texture, rgb, rough)
    MAT[name] = m
    return m


def build_surface_images(mat, shader, kind, rgb, rough):
    """Portable PBR maps; never substitute a reference photo for actual geometry."""
    n = 512
    rng = np.random.default_rng(SPEC['random_seed'] + sum(map(ord, kind)))
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    grain = rng.random((n, n), dtype=np.float32)
    large = np.sin(x * 2 * np.pi) * np.cos(y * 4 * np.pi)
    tone = .91 + grain * .14 + large * .035
    height = grain * .035
    if kind in {'paving', 'roof', 'stone'}:
        count = 2 if kind != 'stone' else 3
        xx = (x * count + np.floor(y * count) % 2 * .5) % 1
        yy = (y * count) % 1
        joint = (xx < .014) | (yy < .014)
        tone[joint] *= .42
        height[joint] -= .13
        tone += np.floor(x * count) * .012 - np.floor(y * count) * .008
    elif kind == 'asphalt':
        tone = .70 + grain * .40 + large * .04
        height = grain * .12
    elif kind == 'grass':
        tone = .65 + grain * .55 + large * .025
        height = grain * .16
    elif kind == 'bark':
        stripe = np.sin(x * 30 * np.pi + np.sin(y * 8 * np.pi))
        tone += stripe * .16
        height += stripe * .07
    rgba = np.ones((n, n, 4), dtype=np.float32)
    # Inputs are display colors; image textures are marked sRGB.
    rgba[:, :, :3] = np.clip(tone[:, :, None] * np.array(rgb), 0, 1)
    def save_image(suffix, pixels, color_space):
        im = bpy.data.images.new('T_UF_' + kind + '_' + suffix, width=n, height=n, alpha=True)
        im.colorspace_settings.name = color_space
        im.pixels.foreach_set(pixels.ravel())
        im.filepath_raw = str(ROOT / 'textures' / (im.name + '.png'))
        im.file_format = 'PNG'
        im.save()
        return im
    bc = save_image('BC', rgba, 'sRGB')
    rgba[:, :, 0] = 1
    rgba[:, :, 1] = np.clip(rough + (grain - .5) * .12, .05, 1)
    rgba[:, :, 2] = 0
    orm = save_image('ORM', rgba, 'Non-Color')
    dy, dx = np.gradient(height)
    normal = np.stack((-dx * 2, -dy * 2, np.ones_like(dx)), axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    rgba[:, :, :3] = normal * .5 + .5
    nrm = save_image('NRM_OpenGL', rgba, 'Non-Color')
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bc_node = nodes.new('ShaderNodeTexImage'); bc_node.image = bc
    links.new(bc_node.outputs['Color'], shader.inputs['Base Color'])
    orm_node = nodes.new('ShaderNodeTexImage'); orm_node.image = orm
    split = nodes.new('ShaderNodeSeparateColor')
    links.new(orm_node.outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], shader.inputs['Roughness'])
    nrm_node = nodes.new('ShaderNodeTexImage'); nrm_node.image = nrm
    normal_node = nodes.new('ShaderNodeNormalMap')
    normal_node.inputs['Strength'].default_value = .35
    links.new(nrm_node.outputs['Color'], normal_node.inputs['Color'])
    links.new(normal_node.outputs['Normal'], shader.inputs['Normal'])


material('Stone', (.70, .68, .62), .72, texture='stone')
material('Plaster', (.76, .75, .70), .84, texture='plaster')
material('Concrete', (.53, .55, .54), .83, texture='concrete')
material('Paving', (.57, .59, .58), .78, texture='paving')
material('Roof', (.35, .38, .40), .8, texture='roof')
material('Asphalt', (.19, .215, .23), .91, texture='asphalt')
material('Grass', (.24, .32, .125), .95, texture='grass')
material('Bark', (.24, .19, .14), .95, texture='bark')
material('Glass', (.105, .18, .23), .19, .42)
material('GlassLight', (.21, .29, .33), .24, .35)
material('Frame', (.13, .16, .17), .37, .65)
material('Steel', (.40, .45, .47), .31, .8)
material('Dark', (.035, .045, .05), .8)
material('White', (.85, .86, .82), .65)
material('Yellow', (.89, .61, .08), .7)
material('BikeLane', (.15, .30, .27), .85)
material('Wood', (.34, .20, .10), .7)
material('Red', (.51, .055, .035), .45)
material('Blue', (.035, .17, .35), .45)
material('Green', (.08, .23, .12), .75)
material('Leaf', (.12, .26, .055), .72)
material('LeafLight', (.24, .36, .075), .75)
material('LeafDark', (.055, .17, .035), .8)
material('SignalRed', (.9, .04, .015), .3, emit=2)
material('SignalGreen', (.04, .8, .25), .3, emit=2)
material('Lamp', (1, .8, .45), .3, emit=.7)
water = material('Water', (.045, .16, .19), .16, .12)
wn = water.node_tree.nodes
noise = wn.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1.6; noise.inputs['Detail'].default_value = 3
coord = wn.new('ShaderNodeTexCoord')
water.node_tree.links.new(coord.outputs['Object'], noise.inputs['Vector'])
bump = wn.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .23; bump.inputs['Distance'].default_value = .16
water.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
water.node_tree.links.new(bump.outputs['Normal'], wn.get('Principled BSDF').inputs['Normal'])


def use(name):
    global CURRENT
    CURRENT = COLS[name]


def make_obj(name, mesh, loc, mat=None, rotation=0, collection=None):
    obj = bpy.data.objects.new(name, mesh)
    (collection or CURRENT).objects.link(obj)
    obj.location = loc
    obj.rotation_euler[2] = rotation
    if mat and not mesh.materials:
        mesh.materials.append(MAT[mat])
    obj['uf_asset_group'] = (collection or CURRENT).name
    return obj


def uv_mesh(name, verts, faces, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(MAT[mat])
    mesh.update()
    uv = mesh.uv_layers.new(name='UV0')
    for poly in mesh.polygons:
        axis = max(range(3), key=lambda i: abs(poly.normal[i]))
        axes = [(1, 2), (0, 2), (0, 1)][axis]
        for loop in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop].vertex_index].co
            uv.data[loop].uv = (v[axes[0]], v[axes[1]])
    return mesh


def box(name, loc, size, mat, bevel=0, rotation=0, solid=False, landable=False):
    w, d, h = size
    key = ('box', tuple(round(n, 4) for n in size), mat)
    if key not in CACHE:
        verts = [(x*w/2, y*d/2, z*h/2) for x,y,z in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
        faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        CACHE[key] = uv_mesh('Geo_' + name, verts, faces, mat)
    obj = make_obj(name, CACHE[key], loc, rotation=rotation)
    if bevel:
        mod = obj.modifiers.new('EdgeHighlights', 'BEVEL'); mod.width = min(bevel, min(size)/4); mod.segments = 2
    if solid:
        collision(name, loc, size, rotation, landable)
    return obj


def collision(name, loc, size, rotation=0, landable=False):
    key = ('collision', tuple(round(n, 4) for n in size))
    if key not in CACHE:
        w,d,h = size
        verts=[(x*w/2,y*d/2,z*h/2) for x,y,z in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
        CACHE[key] = uv_mesh('CollisionGeo',verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'Concrete')
    obj = make_obj('UCX_' + name, CACHE[key], loc, rotation=rotation, collection=COLS['90_Collision'])
    obj.hide_render = True; obj.hide_set(True); obj.display_type = 'WIRE'
    obj['landable'] = landable
    obj['source_group'] = CURRENT.name
    COLLIDERS.append(obj)
    return obj


def cylinder(name, loc, radius, depth, mat, vertices=16, direction=None):
    key = ('cylinder', round(radius,4), round(depth,4), mat, vertices)
    if key not in CACHE:
        verts = [(radius*math.cos(i*math.tau/vertices),radius*math.sin(i*math.tau/vertices),z*depth/2) for z in [-1,1] for i in range(vertices)]
        faces = [tuple(reversed(range(vertices))), tuple(range(vertices,vertices*2))]
        faces += [(i,(i+1)%vertices,(i+1)%vertices+vertices,i+vertices) for i in range(vertices)]
        mesh = uv_mesh('Geo_'+name,verts,faces,mat)
        for p in mesh.polygons:
            p.use_smooth = len(p.vertices)==4
        CACHE[key] = mesh
    obj = make_obj(name,CACHE[key],loc)
    if direction:
        obj.rotation_euler = Vector(direction).to_track_quat('Z','Y').to_euler()
    return obj


def beam(name, a, b, radius, mat, vertices=12):
    a,b=Vector(a),Vector(b)
    return cylinder(name,(a+b)/2,radius,(b-a).length,mat,vertices,b-a)


def curve_pipe(name, pts, radius, mat):
    curve=bpy.data.curves.new(name,'CURVE');curve.dimensions='3D';curve.resolution_u=12;curve.bevel_depth=radius;curve.bevel_resolution=2
    s=curve.splines.new('BEZIER');s.bezier_points.add(len(pts)-1)
    for p,co in zip(s.bezier_points,pts):p.co=co;p.handle_left_type='AUTO';p.handle_right_type='AUTO'
    obj=make_obj(name,curve,(0,0,0));curve.materials.append(MAT[mat]);return obj


def ring(name, center, radius, width, mat, segments=96):
    verts=[]
    for i in range(segments):
        a=i*math.tau/segments
        for r in [radius-width/2,radius+width/2]:verts.append((r*math.cos(a),r*math.sin(a),0))
    faces=[(2*i,2*i+1,(2*((i+1)%segments)+1),2*((i+1)%segments)) for i in range(segments)]
    return make_obj(name,uv_mesh('Geo_'+name,verts,faces,mat),center)


FONT=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
def text(name, body, loc, size, mat='White', rotation=(math.pi/2,0,0), align='CENTER'):
    cu=bpy.data.curves.new(name,'FONT');cu.body=body;cu.size=size;cu.align_x=align;cu.extrude=.002;cu.resolution_u=3;cu.font=FONT
    obj=make_obj(name,cu,loc);obj.rotation_euler=rotation;cu.materials.append(MAT[mat]);return obj


def rail(a,b,height=1.1,spacing=1.6):
    a,b=Vector(a),Vector(b);steps=max(1,math.ceil((b-a).length/spacing))
    for i in range(steps+1):
        p=a.lerp(b,i/steps);beam('Rail_Post',p,p+Vector((0,0,height)),.027,'Steel')
    for h in [.18,.57,height]:beam('Rail_Bar',a+Vector((0,0,h)),b+Vector((0,0,h)),.023,'Steel')


def bench(x,y,angle=0):
    for dx in [-.65,.65]:box('Bench_Leg',(x+dx,y,.46),(.08,.48,.6),'Frame',.02)
    for dy in [-.18,0,.18]:box('Bench_Seat',(x,y+dy,.79),(1.8,.15,.065),'Wood',.02)
    for z in [1.0,1.2]:box('Bench_Back',(x,y+.23,z),(1.8,.07,.15),'Wood',.02)


def lamp(x,y,h=7.5):
    cylinder('StreetLamp_Base',(x,y,.30),.22,.30,'Frame')
    cylinder('StreetLamp_Pole',(x,y,h/2+.15),.065,h,'Frame')
    beam('StreetLamp_Arm',(x,y,h),(x+1.5,y,h+.2),.06,'Frame')
    box('StreetLamp_Head',(x+1.5,y,h+.2),(.8,.28,.12),'Frame',.08)
    box('StreetLamp_Lens',(x+1.5,y,h+.13),(.65,.20,.025),'Lamp')


def hvac(x,y,z,w=2.4,d=1.4,h=1.4):
    for dx in [-w*.32,w*.32]:box('HVAC_Foot',(x+dx,y,z+.18),(.18,d+.3,.36),'Steel',.02)
    box('HVAC_Cabinet',(x,y,z+.4+h/2),(w,d,h),'White',.045,solid=True)
    for side in [-1,1]:
        box('HVAC_Coil',(x,y+side*(d/2+.012),z+.4+h*.52),(w-.2,.025,h-.22),'Dark')
        for n in range(12):box('HVAC_Grille',(x,y+side*(d/2+.03),z+.52+n*(h-.24)/12),(w-.18,.025,.018),'Steel')
    for dx in [-w*.25,w*.25]:
        cylinder('HVAC_FanWell',(x+dx,y,z+.4+h+.025),min(d*.36,w*.2),.055,'Dark',32)
        for r in [.15,.25,.35,.44]:
            if r<d*.4:ring('HVAC_FanGuard',(x+dx,y,z+.4+h+.06),r,.012,'Steel',32)
        for a in range(4):box('HVAC_FanBlade',(x+dx,y,z+.4+h+.04),(.65,.10,.012),'Frame',rotation=a*math.pi/4)
    return z+.4+h


def pad(x,y,z,size=12):
    for axis in [0,1]:
        for sign in [-1,1]:
            loc=(x+sign*size/2,y,z) if axis==0 else (x,y+sign*size/2,z)
            box('Pad_YellowBoundary',loc,(.12,size,.008) if axis==0 else (size,.12,.008),'Yellow')
    ring('Pad_TargetRing',(x,y,z+.003),2.1,.10,'Yellow')
    ring('Pad_InnerRing',(x,y,z+.004),1.5,.08,'White')
    for dx in [-.48,.48]:box('Pad_H',(x+dx,y,z+.01),(.14,1.45,.008),'White')
    box('Pad_HCross',(x,y,z+.01),(1.1,.14,.008),'White')
    for dx in [-4,4]:
        for dy in [-4,4]:
            box('Pad_Corner',(x+dx,y+dy,z+.008),(1,.1,.008),'White')
            box('Pad_Corner',(x+dx,y+dy,z+.008),(.1,1,.008),'White')
    for dx in [-size/2-.3,size/2+.3]:
        for dy in [-size/2-.3,size/2+.3]:
            cylinder('Pad_BeaconBase',(x+dx,y+dy,z+.10),.09,.18,'Frame')
            cylinder('Pad_BeaconLens',(x+dx,y+dy,z+.23),.065,.12,'Lamp')


def window(x,y,z,w,h,angle=0):
    """Full recess + four frame sides + sill, shared meshes across every facade."""
    def local(dx,dy,dz):return (x+dx*math.cos(angle)-dy*math.sin(angle),y+dx*math.sin(angle)+dy*math.cos(angle),z+dz)
    box('Window_Recess',local(0,0,0),(w+.20,.15,h+.20),'Dark',rotation=angle)
    box('Window_Glass',local(0,-.09,0),(w,.025,h),random.choice(['Glass','Glass','GlassLight']),rotation=angle)
    for dx in [-w/2,w/2]:box('Window_Jamb',local(dx,-.13,0),(.075,.10,h+.10),'Frame',rotation=angle)
    for dz in [-h/2,h/2]:box('Window_Transom',local(0,-.13,dz),(w+.08,.10,.075),'Frame',rotation=angle)
    box('Window_Mullion',local(0,-.13,0),(.055,.10,h),'Frame',rotation=angle)
    box('Window_Sill',local(0,-.22,-h/2-.09),(w+.3,.40,.12),'Stone',.015,angle)


def building(name, cfg, kind):
    cx,cy=cfg['center'];w,d=cfg['width'],cfg['depth'];base=cfg['base'];heights=cfg['floor_heights'];roof=base+sum(heights)
    shell=box(name+'_Structure',(cx,cy,base+sum(heights)/2),(w,d,sum(heights)),'Plaster',.045,solid=True)
    shell['dimensions_m']=json.dumps([w,d,sum(heights)])
    box(name+'_Foundation',(cx,cy,base/2),(w+.5,d+.5,base),'Stone',.035,solid=True)
    floor=base
    for level,h in enumerate(heights):
        box(name+'_FloorBand',(cx,cy,floor+.12),(w+.35,d+.35,.24),'Stone',.02)
        for side in [-1,1]:
            count=int(w/4);bay=w/count
            for i in range(count):
                xx=cx-w/2+(i+.5)*bay
                if level==0 and side==-1 and abs(xx-cx)<bay:continue
                window(xx,cy+side*(d/2+.03),floor+h*.53,bay-1.0,h-.95,0 if side==-1 else math.pi)
                if kind=='residential' and level>0 and side==-1:
                    yy=cy-d/2-1.05
                    box('Balcony_Slab',(xx,yy,floor+.25),(bay-.25,1.8,.18),'Stone',.025,solid=True)
                    rail((xx-bay/2+.18,yy-.80,floor+.35),(xx+bay/2-.18,yy-.80,floor+.35),.95)
                    rail((xx-bay/2+.18,yy-.80,floor+.35),(xx-bay/2+.18,yy+.75,floor+.35),.95)
                    if i%2==0:box('Balcony_AC',(xx+.8,yy+.3,floor+.8),(.7,.35,.5),'White',.025)
        count=int(d/4);bay=d/count
        for side in [-1,1]:
            for i in range(count):window(cx+side*(w/2+.03),cy-d/2+(i+.5)*bay,floor+h*.53,bay-1,h-.95,math.pi/2 if side==1 else -math.pi/2)
        floor+=h
    for x in [cx-w/2-.08,cx+w/2+.08]:box(name+'_Corner',(x,cy,base+(roof-base)/2),(.4,d+.4,roof-base),'Stone',.025)
    # Entrances on BOTH front and rear; facade is complete on all four sides.
    for sign in [-1,1]:
        yy=cy+sign*(d/2+.1)
        window(cx,yy,base+1.5,3.4,2.8,0 if sign==-1 else math.pi)
        box('Entry_Canopy',(cx,yy+sign*1.1,base+3.4),(5,2.5,.2),'Frame',.045,solid=True)
        for dx in [-.16,.16]:beam('Door_Handle',(cx+dx,yy+sign*.2,base+1.1),(cx+dx,yy+sign*.2,base+1.65),.018,'Steel')
    for step in range(3):
        step_h=(3-step)*base/3
        box('Entry_Step',(cx,cy-d/2-1.2-step*.35,step_h/2),(6,2+step*.7,step_h),'Stone',.015,solid=True)
    # Roof is an independent landing surface. Parapet colliders preserve the open space above it.
    box(name+'_RoofDeck',(cx,cy,roof+.10),(w+.25,d+.25,.20),'Roof',solid=True,landable=True)
    for dx in [-w/2,w/2]:
        box('Roof_Parapet',(cx+dx,cy,roof+.72),(.25,d+.3,1.05),'Plaster',.02,solid=True)
        box('Roof_Coping',(cx+dx,cy,roof+1.29),(.38,d+.5,.10),'Stone',.015)
    for dy in [-d/2,d/2]:
        box('Roof_Parapet',(cx,cy+dy,roof+.72),(w,.25,1.05),'Plaster',.02,solid=True)
        box('Roof_Coping',(cx,cy+dy,roof+1.29),(w+.35,.38,.10),'Stone',.015)
    for dx in [-w/2+.5,w/2-.5]:
        for dy in [-d/2+.5,d/2-.5]:
            box('Roof_Drain',(cx+dx,cy+dy,roof+.21),(.32,.32,.025),'Frame')
        curve_pipe('Rain_Downpipe',[(cx+dx,cy+d/2+.25,roof-.2),(cx+dx,cy+d/2+.25,roof-1),(cx+dx,cy+d/2+.25,.35)],.045,'Steel')
    return roof+.2


use('00_Terrain')
box('District_Land',(0,7.5,-.6),(150,135,1.2),'Concrete',solid=True,landable=True)
box('Waterfront_Water',(0,-105,-1.15),(320,90,.12),'Water')
box('Quay_Wall',(0,-60,-.55),(150,.8,2),'Stone',.03,solid=True)
box('Promenade',(0,-54.5,.10),(150,10,.20),'Paving',solid=True,landable=True)

use('01_Streets')
box('RD_Secondary_Carriageway',(0,0,.025),(150,14,.05),'Asphalt',solid=True,landable=True)
box('RD_Local_Carriageway',(-24,13,.028),(7,124,.05),'Asphalt',solid=True,landable=True)
for a,b in [(-75,-32),(-16,75)]:
    for side in [-1,1]:
        box('Cycleway',((a+b)/2,side*8,.04),(b-a,2,.06),'BikeLane')
        box('Sidewalk',((a+b)/2,side*11,.135),(b-a,4,.27),'Paving',solid=True,landable=True)
        for x in np.arange(a+.5,b,1):box('Curb',(float(x),side*9,.18),(.96,.18,.36),'Stone',.02)
        box('Tactile_Path',((a+b)/2,side*10.7,.278),(b-a,.55,.016),'Yellow')
        for offset in [-.16,0,.16]:box('Tactile_Rib',((a+b)/2,side*10.7+offset,.291),(b-a,.025,.014),'Yellow')
for a,b in [(-49,-13),(13,75)]:
    for x in [-29.75,-18.25]:
        box('Local_Sidewalk',(x,(a+b)/2,.135),(4.5,b-a,.27),'Paving',solid=True,landable=True)
        box('Local_Tactile',(x,(a+b)/2,.28),(.55,b-a,.02),'Yellow')
    for x in [-27.5,-20.5]:
        for y in np.arange(a+.5,b,1):box('Local_Curb',(x,float(y),.18),(.18,.96,.36),'Stone',.02)
for x in np.arange(-72,74,7):
    if -40<x<-8:continue
    for y in [-3.5,3.5]:box('Lane_Dash',(float(x),y,.062),(3,.12,.012),'White')
    for y in [-.12,.12]:box('Lane_Centre',(float(x),y,.063),(7,.08,.012),'Yellow')
for y in np.arange(-44,73,6):
    if -18<y<18:continue
    box('Local_Centre',(-24,float(y),.067),(.10,3,.01),'Yellow')
for x in [-36,-12]:
    for y in np.arange(-6.5,6.6,.85):box('Crosswalk',(x,float(y),.069),(3.5,.45,.012),'White')
for y in [-16,16]:
    for x in np.arange(-27,-20.8,.8):box('Crosswalk',(float(x),y,.07),(.45,3.4,.012),'White')
for x,y in [(-40,3.5),(-8,-3.5)]:box('Stop_Line',(x,y,.07),(.3,6.7,.012),'White')
for x,y in [(-25.75,-19),(-22.25,19)]:box('Stop_Line',(x,y,.07),(3.2,.3,.012),'White')
for x in [-58,14,53]:
    for y,ang in [(-5.25,math.pi/2),(5.25,-math.pi/2)]:
        text('Road_Direction','↑',(x,y,.075),2.6,'White',rotation=(0,0,ang))
for x in [-52,5,61]:
    for y in [-8.6,8.6]:
        box('Drain_Frame',(x,y,.065),(.72,.35,.02),'Frame')
        for n in range(8):box('Drain_Slot',(x-.30+n*.085,y,.079),(.025,.28,.012),'Dark')
for x,y in [(-44,-3),(2,4),(-24,52)]:
    cylinder('Manhole',(x,y,.067),.32,.028,'Frame',32)
    for r in [.15,.25,.3]:ring('Manhole_Rings',(x,y,.085),r,.012,'Steel',32)

use('02_Community')
rz=building('SM_UF_BLD_Community_A_001',SPEC['community'],'community')
pad(27,27,rz+.025,12)
text('Roof_Label','无人机训练区',(27,21.8,rz+.04),.42,'White',rotation=(0,0,0))
box('Roof_Stairwell',(17.0,34.3,rz+1.6),(5,4.5,3.2),'Stone',.045,solid=True)
box('Stairwell_Roof',(17,34.3,rz+3.25),(5.4,4.9,.16),'Roof',solid=True,landable=True)
window(17,32.02,rz+1.2,1.2,2.2)
box('Stairwell_DoorCanopy',(17,31.7,rz+2.6),(1.8,1,.12),'Frame',.02)
text('Door_Label','设备间',(17,31.90,rz+2.1),.18)
box('Fire_Box',(19.1,31.99,rz+1.2),(.42,.16,.62),'Red',.025)
for x in [23.1,26.7,30.3]:hvac(x,35.2,rz,2.6,1.7,1.5)
for y in [34.0,34.25]:curve_pipe('Roof_Pipe',[(21,y,rz+.4),(21.5,y,rz+.55),(32.5,y,rz+.55),(33.3,y,rz+1.5)],.065,'Steel')
rail((21.5,33.8,rz),(32.5,33.8,rz),1.0)
for x in [33.7,35.5]:
    box('Roof_Electrical',(x,35.5,rz+.8),(.75,.45,1.6),'White',.03,solid=True)
    box('Electrical_Handle',(x+.2,35.25,rz+.9),(.025,.04,.20),'Frame')
for x in [14.0,36.0]:
    box('Roof_Gutter',(x,29,rz+.015),(.22,16,.025),'Frame')
    for y in np.arange(21,37,.28):box('Roof_GutterGrate',(x,float(y),rz+.035),(.20,.025,.015),'Steel')
beam('Roof_Antenna',(18,35,rz+3.3),(18,35,rz+6),.035,'Steel')
beam('Weather_Arm',(17.6,35,rz+5.6),(18.4,35,rz+5.6),.018,'Steel')
text('Community_Name','滨江社区服务中心',(25,19.62,3.9),.52,'Frame')

use('03_Residential')
res_roof=building('SM_UF_BLD_Residential_A_001',SPEC['residential'],'residential')
for x in [-61,-46]:hvac(x,43,res_roof,2.1,1.2,1.1)
box('Residential_Stair',( -53,43,res_roof+1.5),(4.6,4,3),'Plaster',.03,solid=True)
text('Residential_Name','滨江雅苑',(-53,30.68,2.8),.45,'Frame')

use('04_Office')
office_roof=building('SM_UF_BLD_Office_A_001',SPEC['office'],'office')
for x in [46,51,56,61]:hvac(x,61,office_roof,2.8,1.8,1.6)
box('Office_Core',(54,48,office_roof+1.8),(8,5,3.6),'Stone',.04,solid=True)
for x in [43,47,51,57,61,65]:box('Office_Fin',(x,43.75,13.5),(.15,.65,25),'Stone',.025)
text('Office_Name','滨江科创',(54,43.58,3.9),.75,'Frame')

use('05_Retail')
ret_roof=building('SM_UF_BLD_Retail_A_001',SPEC['retail'],'retail')
for i,label in enumerate(['邻里生鲜','滨江书屋','江畔咖啡','社区便利']):
    x=-63.5+i*7
    box('Shop_Sign',(x,13.78,3.7),(6.4,.18,.65),['Green','Frame','Wood','Blue'][i],.03)
    text('Shop_Name',label,(x,13.66,3.49),.38)
    box('Shop_Awning',(x,13.25,3.12),(6.2,1.25,.12),'Frame',.03)

use('06_Training')
box('Ground_Training_Plaza',(29,-31,.12),(52,28,.24),'Paving',solid=True,landable=True)
pad(29,-31,.25,12)
text('Ground_Pad_Label','无人机起降区',(29,-39,.27),.9,'White',rotation=(0,0,0))
for x in [8,50]:
    for y in [-42,-20]:
        cylinder('Training_Bollard',(x,y,.65),.08,1,'Frame')
        cylinder('Training_BollardReflector',(x,y,1.02),.085,.12,'Yellow')
for i,x in enumerate([10,17,24]):
    h=1.0+i*.5
    box('Training_LandingStage',(x,-44.8,h/2+.15),(3,2.2,h),'Concrete',.06,solid=True,landable=True)
    box('Training_StageMark',(x,-44.8,h+.16),(1.8,1.6,.02),'Yellow')
    text('Stage_Number',str(i+1),(x,-44.8,h+.18),.6,'Frame',rotation=(0,0,0))
# Modular training gates sit outside the clear takeoff square.
for i,y in enumerate([-22,-28,-34]):
    x=57
    for dx in [-2,2]:box('Training_GatePost',(x+dx,y,2.3),(.14,.14,4.3),'Yellow',.02,solid=True)
    box('Training_GateLintel',(x,y,4.45),(4.15,.14,.14),'Yellow',.02,solid=True)
    for dx in [-2,2]:box('Training_GateFoot',(x+dx,y,.18),(.7,.8,.36),'Frame',.04,solid=True)
    text('Gate_ID',f'0{i+1}',(x,y-.09,4.48),.25,'Frame')


def tree_geometry(seed):
    rng=random.Random(seed)
    verts=[];faces=[];indices=[]
    for cluster in range(11):
        a=cluster*2.399;rr=1.4 if cluster<8 else .4
        center=Vector((math.cos(a)*rr,math.sin(a)*rr,5.4+(cluster%3)*.5))
        for j in range(330):
            p=center+Vector((max(-1.35,min(1.35,rng.gauss(0,.65))),max(-1.35,min(1.35,rng.gauss(0,.65))),max(-1.1,min(1.1,rng.gauss(0,.52)))))
            normal=Vector((rng.uniform(-.7,.7),rng.uniform(-.7,.7),rng.uniform(.3,1))).normalized()
            tangent=normal.cross(Vector((0,1,0))).normalized();bitangent=normal.cross(tangent)
            length=rng.uniform(.15,.27);width=length*.43;base=len(verts)
            for u,v,k in [(-1,0,0),(-.25,-1,0),(.5,-.65,0),(1,0,0),(.5,.65,0),(-.25,1,0),(0,0,.16)]:
                verts.append(tuple(p+tangent*u*length+bitangent*v*width+normal*k*length))
            for n in range(6):faces.append((base+n,base+(n+1)%6,base+6));indices.append(rng.randrange(3))
    mesh=uv_mesh('Tree_Foliage_'+str(seed),verts,faces,'Leaf')
    mesh.materials.append(MAT['LeafLight']);mesh.materials.append(MAT['LeafDark'])
    for p,i in zip(mesh.polygons,indices):p.material_index=i
    return mesh


use('07_Landscape')
TREE_MESHES=[tree_geometry(100+i) for i in range(3)]
def tree(x,y,seed=0,scale=1):
    ground=.27
    cylinder('Tree_Trunk',(x,y,ground+2.1*scale),.18*scale,4.2*scale,'Bark',12)
    for i in range(7):
        a=i*2.399
        beam('Tree_Branch',(x,y,ground+(2.5+i*.17)*scale),(x+math.cos(a)*1.8*scale,y+math.sin(a)*1.8*scale,ground+(5.0+i%3*.3)*scale),.055*scale,'Bark',8)
    obj=make_obj('Tree_Canopy',TREE_MESHES[seed%3],(x,y,ground));obj.scale=(scale,scale,scale);obj.rotation_euler[2]=seed*.7
    collision('Tree_Trunk',(x,y,2.3*scale),(.4*scale,.4*scale,4.6*scale))
    for dx,dy,sx,sy in [(0,-1,2.2,.12),(0,1,2.2,.12),(-1,0,.12,2.2),(1,0,.12,2.2)]:box('Tree_Pit',(x+dx,y+dy,.33),(sx,sy,.14),'Stone',.025)

for x,y,w,d in [(-53,-31,37,32),(64,-33,12,30),(0,35,23,35),(-53,64,39,18),(27,61,23,24)]:
    box('Lawn',(x,y,.14),(w,d,.26),'Grass',.02)
for i,x in enumerate([-69,-52,-4,10,43,65]):
    for y in [-11.8,11.8]:
        if abs(x-25)<8 and y>0:continue
        tree(x,y,i, .85+(i%3)*.08)
for i,(x,y) in enumerate([(-68,-41),(-62,-22),(-40,-39),(-41,-20),(-67,60),(-42,66),(4,44),(-6,27),(28,64),(65,-24),(65,-42)]):tree(x,y,i,1.0)
for i,x in enumerate([-65,-43,-8,12,38,64]):tree(x,-52,i,.82)
box('Park_Path',(-53,-31,.285),(35,3,.04),'Paving')
box('Park_Path',(-53,-31,.287),(3,30,.04),'Paving')
cylinder('Sculpture_Plaza',(-53,-31,.35),5,.3,'Stone',64)
cylinder('Sculpture_Plinth',(-53,-31,.8),1.6,.6,'Concrete',48)
for j in range(3):
    pts=[]
    for i in range(16):
        t=i/15;angle=j*math.tau/3+t*math.pi*1.25;r=1.7*math.sin(t*math.pi)
        pts.append((-53+math.cos(angle)*r,-31+math.sin(angle)*r,1.1+t*5.8))
    curve_pipe('Orbit_Sculpture',pts,.13,'Steel')
for x in [-62,-43]:bench(x,-36)

use('08_Furniture')
rail((-75,-59.4,.2),(75,-59.4,.2),1.1,1.8)
for x in [-66,-44,-4,17,42,67]:
    lamp(x,12.3);lamp(x,-12.3)
for x in [-64,-36,-5,25,57]:lamp(x,-56,4.8);bench(x,-56)
for x,y in [(-33,14),(-15,-14),(-33,-14),(-15,14)]:
    cylinder('TrafficSignal_Post',(x,y,2.6),.07,5,'Frame')
    box('TrafficSignal_Housing',(x,y-.15,4.6),(.3,.25,1.0),'Dark',.06)
    for i,mat in enumerate(['SignalRed','Yellow','Dark'] if x==-33 else ['Dark','Yellow','SignalGreen']):cylinder('TrafficSignal_Lens',(x,y-.29,4.9-i*.29),.10,.035,mat,20,(0,-1,0))
beam('RoadSign_Post',(1,12.6,.2),(1,12.6,6),.09,'Steel')
beam('RoadSign_Arm',(1,12.6,5.8),(6,12.6,5.8),.065,'Steel')
box('RoadSign_Panel',(4,12.6,5.8),(3.5,.12,1.15),'Blue',.06)
text('RoadSign_Text','滨江路  →',(4,12.51,5.65),.38)
for x,y in [(13,17),(-68,14),(41,-15),(-8,-51)]:
    box('WasteBin',(x,y,.75),(.6,.45,1.0),'Frame',.06)
    box('WasteBin_Lid',(x,y,1.30),(.65,.50,.10),'Steel',.035)
    cylinder('Hydrant_Base',(x+1.5,y,.35),.18,.3,'Red')
    cylinder('Hydrant_Body',(x+1.5,y,.65),.12,.6,'Red')
    beam('Hydrant_Outlet',(x+1.2,y,.72),(x+1.8,y,.72),.07,'Red')
for x,y in [(4,17),(7,17),(-68,23),(-68,25),(-68,27)]:
    curve_pipe('Bike_Rack',[(x-.5,y,.25),(x-.5,y,1.0),(x+.5,y,1.0),(x+.5,y,.25)],.025,'Steel')

use('09_Vehicles')
def car(x,y,angle,paint='White'):
    start=set(CURRENT.objects)
    box('Car_Body',(0,0,.65),(1.82,4.5,.72),paint,.22)
    verts=[(-.8,-1.0,.98),(.8,-1.0,.98),(.8,1.1,.98),(-.8,1.1,.98),(-.67,-.6,1.55),(.67,-.6,1.55),(.67,.65,1.55),(-.67,.65,1.55)]
    make_obj('Car_Glass',uv_mesh('Car_Cabin',verts,[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)],'Glass'),(0,0,0))
    box('Car_Roof',(0,.02,1.56),(1.37,1.32,.07),paint,.10)
    for side in [-1,1]:
        for yy in [-1.42,1.42]:
            cylinder('Car_Tyre',(side*.88,yy,.40),.34,.22,'Dark',24,(1,0,0))
            cylinder('Car_Rim',(side*1.0,yy,.40),.22,.025,'Steel',20,(1,0,0))
        box('Car_Headlight',(side*.58,-2.24,.77),(.46,.04,.17),'Lamp',.035)
        box('Car_Taillight',(side*.58,2.24,.77),(.46,.04,.17),'Red',.035)
        box('Car_Mirror',(side*1.0,-.6,1.16),(.20,.18,.14),paint,.045)
    box('Car_Grille',(0,-2.27,.57),(.9,.025,.18),'Dark',.025)
    for obj in set(CURRENT.objects)-start:
        px,py,pz=obj.location;obj.location=(x+px*math.cos(angle)-py*math.sin(angle),y+px*math.sin(angle)+py*math.cos(angle),pz);obj.rotation_euler[2]+=angle
    collision('Car',(x,y,.8),(1.95,4.6,1.6),angle)
for x,y,a,c in [(-54,-1.75,-math.pi/2,'White'),(12,-5.25,-math.pi/2,'Frame'),(50,1.75,math.pi/2,'White'),(-22.25,29,math.pi,'Blue'),(-25.75,-28,0,'White'),(-54,27,math.pi/2,'Frame')]:car(x,y,a,c)

# A complete district can be inspected without changing generated geometry.
use('99_Presentation')
scene=bpy.context.scene
scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1.0;scene.unit_settings.length_unit='METERS'
scene.render.engine='CYCLES';scene.cycles.samples=OPT.samples;scene.cycles.use_denoising=True
scene.cycles.adaptive_threshold=.055
try:
    prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
    for dev in prefs.devices:dev.use=dev.type=='OPTIX'
    scene.cycles.device='GPU'
except Exception as exc:
    print('UF GPU unavailable, CPU fallback:',exc);scene.cycles.device='CPU'
scene.render.resolution_x=SPEC['render_resolution'][0];scene.render.resolution_y=SPEC['render_resolution'][1];scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.view_settings.view_transform='AgX';scene.view_settings.exposure=-2.3
world=bpy.data.worlds.new('UF_Daylight');world.use_nodes=True;scene.world=world
nodes=world.node_tree.nodes;nodes.clear();out=nodes.new('ShaderNodeOutputWorld');background=nodes.new('ShaderNodeBackground');background.inputs['Strength'].default_value=.45
sky=nodes.new('ShaderNodeTexSky');sky.sky_type='MULTIPLE_SCATTERING';sky.sun_elevation=math.radians(37);sky.sun_rotation=math.radians(138);sky.altitude=100
world.node_tree.links.new(sky.outputs['Color'],background.inputs['Color']);world.node_tree.links.new(background.outputs['Background'],out.inputs['Surface'])
def camera(name,loc,target,lens=42,ortho=None):
    data=bpy.data.cameras.new(name);data.lens=lens;data.clip_end=2000
    if ortho:data.type='ORTHO';data.ortho_scale=ortho
    obj=make_obj(name,data,loc);obj.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return obj
CAMERAS={
    'aerial':camera('CAM_Aerial',(143,-167,139),(0,8,3),45),
    'rooftop':camera('CAM_Rooftop',(52,0,31),(25,29,13),46),
    'street':camera('CAM_Street',(-24,-24,3),(15,25,8),28),
    'rear':camera('CAM_Rear',(0,53,19),(25,29,7),40),
    'plan':camera('CAM_Plan',(0,0,220),(0,0,0),ortho=250),
}
scene.camera=CAMERAS['aerial']
# Useful starting viewport; collision helpers remain hidden but editable in their own collection.
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_distance=160
            area.spaces.active.region_3d.view_location=(0,0,0)
            area.spaces.active.shading.type='MATERIAL'

def validate():
    meshes=[obj for obj in root.all_objects if obj.type=='MESH' and not obj.hide_render]
    triangles=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in meshes)
    assert SPEC['community']['roof_pad_size']==12
    assert len([o for o in COLLIDERS if o.get('landable')])>=10
    assert all(sum(v>0 for v in o.dimensions)>=2 for o in meshes), 'Degenerate mesh (flat paint markings are valid)'
    report={
        'asset':SPEC['asset_id'],'blender':bpy.app.version_string,'units':'meters','core_size_m':[150,150],
        'objects':len(list(root.all_objects)),'visible_mesh_objects':len(meshes),'unique_meshes':len({o.data.name for o in meshes}),
        'base_triangles_including_instances':triangles,'collision_objects':len(COLLIDERS),
        'landable_surfaces':len([o for o in COLLIDERS if o.get('landable')]),
        'materials':len(MAT),'texture_files':len(list((ROOT/'textures').glob('*.png'))),
        'community_roof_elevation_m':rz,'roof_training_area_m':[12,12],
        'cameras':list(CAMERAS),'render_device':scene.cycles.device,
        'limits':['Reference-based modeled sample, not a photographic reconstruction.','No UE5 import or flight behavior has been tested.','Generated PBR normal maps use OpenGL green orientation; UE material import needs green-channel conversion.','Convex box proxies are prepared; rotating propellers and full drone collision remain future work.']
    }
    (ROOT/'validation/UF_Block_Waterfront_A_001_report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('UF_VALIDATION',json.dumps(report,ensure_ascii=False))


# Convert labels so the deliverable does not need a separately installed or bundled Chinese font.
for obj in list(root.all_objects):
    if obj.type=='FONT':
        bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
        bpy.ops.object.convert(target='MESH')
if FONT.users==0:bpy.data.fonts.remove(FONT)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.update()
validate()
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/assets/UF_Block_Waterfront_A_001_v001.blend'))
if OPT.render:
    for key,cam in CAMERAS.items():
        if OPT.camera!='all' and key!=OPT.camera:continue
        scene.camera=cam
        scene.render.filepath=str(ROOT/'blender/renders'/f'UF_Block_Waterfront_A_001_{key}_v001.png')
        print('UF_RENDER_START',key,flush=True)
        bpy.ops.render.render(write_still=True)
        print('UF_RENDER_DONE',key,flush=True)
    scene.camera=CAMERAS['aerial']
print('UF_BUILD_COMPLETE',flush=True)
