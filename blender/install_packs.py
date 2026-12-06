"""Extract the CC0 MakeHuman packs into MPFB's user data dir (same thing mpfb.load_pack does), then list what MPFB sees."""
import bpy, os, glob, zipfile, traceback
out = r'C:\Deadwater\blender\install_packs.txt'; L = []
try:
    bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
    from bl_ext.blender_org.mpfb.services.locationservice import LocationService
    from bl_ext.blender_org.mpfb.services.assetservice import AssetService
    data = LocationService.get_user_data(); L.append('data dir: ' + data); os.makedirs(data, exist_ok=True)
    for z in sorted(glob.glob(r'C:\Deadwater\assets\packs\*.zip')):
        with zipfile.ZipFile(z) as zf: zf.extractall(data)
        L.append('extracted ' + os.path.basename(z))
    AssetService.update_all_asset_lists()
    for sub, typ in (('skins', 'mhmat'), ('clothes', 'mhclo'), ('hair', 'mhclo'), ('eyes', 'mhclo'), ('eyebrows', 'mhclo'), ('eyelashes', 'mhclo'), ('teeth', 'mhclo'), ('proxymeshes', 'proxy')):
        try: L.append('%s: %d' % (sub, len(AssetService.get_asset_list(sub, typ))))
        except Exception as e: L.append('%s: err %s' % (sub, e))
    L.append('packs: ' + str(AssetService.get_pack_names()))
    L.append('top dirs: ' + str(sorted(os.listdir(data))))
except Exception: L.append(traceback.format_exc())
open(out, 'w').write('\n'.join(L))
