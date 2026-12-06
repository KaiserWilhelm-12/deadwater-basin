import bpy, traceback
L = []
try:
    bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
    from bl_ext.blender_org.mpfb.services.assetservice import AssetService
    for sub, typ in (('skins', 'mhmat'), ('clothes', 'mhclo'), ('hair', 'mhclo'), ('eyes', 'mhclo')):
        d = AssetService.get_asset_list(sub, typ); L.append('== %s' % sub)
        for k, v in d.items(): L.append('%s | %s' % (k, v.get('full_path', v.get('path', ''))[-70:] if isinstance(v, dict) else v))
    L.append('== packs'); [L.append('%s: %s' % (p, ','.join(AssetService.get_asset_names_in_pack(p))[:300])) for p in AssetService.get_pack_names()]
except Exception: L.append(traceback.format_exc())
open(r'C:\Deadwater\blender\assets_list.txt', 'w').write('\n'.join(L))
