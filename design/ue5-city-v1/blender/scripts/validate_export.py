"""FBX round-trip check in Blender; this is not an Unreal import test."""
import bpy
import json
from pathlib import Path

root = Path(__file__).resolve().parents[2]
results = []
for path in sorted((root / 'exports/fbx').glob('*.fbx')):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.fbx(filepath=str(path))
    bpy.context.view_layer.update()
    render = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('UCX_')]
    assert len(render) == 1, (path.name, len(render))
    obj = render[0]
    colliders = [o for o in bpy.context.scene.objects if o.name.startswith('UCX_')]
    assert all(o.name.startswith('UCX_' + obj.name + '_') for o in colliders)
    if 'Calibration' in path.name:
        assert all(abs(d - 1.0) < 0.001 for d in obj.dimensions), list(obj.dimensions)
    results.append({'file': path.name, 'dimensions_m': list(obj.dimensions), 'collision_count': len(colliders), 'pass': True})
assert len(results) == 6
(root / 'validation/fbx_roundtrip.json').write_text(json.dumps({'test': 'Blender FBX export/import; UE not tested', 'results': results}, indent=2), encoding='utf-8')
print('UF_FBX_ROUNDTRIP_PASS', len(results))
