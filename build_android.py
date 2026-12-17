"""Repackage the hash-pinned Diejing 1.0.1 Android shell for 1.0.4.
Run python build_android.py path/to/Diejing-1.0.1.apk and sign the output
with Android SDK apksigner. No signing material is included in the tree.
"""
from pathlib import Path
import hashlib, struct, sys, zipfile

ROOT = Path(__file__).resolve().parent
ORIGINAL = '246fcaf7d3051252fa75a7477208843bd199ec092e499ba7f37c0f355957c2c5'
PACKAGE = 'studio.diejing.tryout'
VERSION = '1.0.4'
VERSION_CODE = 45

def replace_package(data):
    old = 'studio.diejing.boards'.encode('utf-16le')
    new = PACKAGE.encode('utf-16le')
    assert len(new)==len(old) and data.count(old)==1
    return data.replace(old,new)

def release_manifest(data):
    buf=bytearray(replace_package(data))
    # Offsets and lengths apply only to the verified release shell.
    old='1.0.1'.encode('utf-16le')
    new=VERSION.encode('utf-16le')
    assert len(new)==len(old) and buf.count(old)==1
    buf=buf.replace(old,new)
    assert struct.unpack_from('<I',buf,1656)[0]==11
    struct.pack_into('<I',buf,1656,VERSION_CODE)
    return bytes(buf)

def pack(base):
    if hashlib.sha256(base.read_bytes()).hexdigest()!=ORIGINAL:
        raise ValueError('需要原版 Diejing 1.0.1 APK')
    out=ROOT/'out'/'Diejing-1.0.4-unsigned.apk'
    out.parent.mkdir(exist_ok=True)
    from native.build_native import compile_dex
    dex=ROOT/'out'/'classes.dex'
    compile_dex(base,ROOT.parent/'nativekit',dex)
    with zipfile.ZipFile(base) as signed,zipfile.ZipFile(out,'w') as z:
        for item in signed.infolist():
            name=item.filename
            if name.startswith('META-INF/') or name in ('assets/mark.svg','assets/layers.svg'):continue
            data=signed.read(item)
            if name=='classes.dex':data=dex.read_bytes()
            if name=='AndroidManifest.xml':data=release_manifest(data)
            if name=='resources.arsc':data=replace_package(data)
            if name.startswith('assets/'):
                file=ROOT/'android-web'/Path(name).name
                if not file.is_file():file=ROOT/'web'/Path(name).name
                data=file.read_bytes()
            part=zipfile.ZipInfo(name,item.date_time)
            part.compress_type=item.compress_type
            if not part.compress_type:
                pad=(-(z.fp.tell()+30+len(name.encode())))%4
                if pad:part.extra=struct.pack('<HH',0xcafe,pad)+b'\0'*pad
            z.writestr(part,data,compresslevel=9)
        for filename in ('vault.js','detail.js','photo-cache.js','tree.js','atlas.js','renderer.js','grid-plane.js','spacing.js','directory.css','ui.css','orbit.png','layers.png','icon192.png','capacity.js','branch-restore.js'):
            z.writestr('assets/'+filename,(ROOT/'web'/filename).read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    print(out)
if __name__=='__main__':
    pack(Path(sys.argv[1]))
