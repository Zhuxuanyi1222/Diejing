"""Build an unsigned Diejing 1.1.3 APK using a verified release shell.

Use --dialogue for a parallel installation. With no option, the current
1.1.x package name is retained. Sign the output with Android SDK apksigner
using your own key. No signing material is included in this repository.
"""
from pathlib import Path
import argparse
import hashlib
import struct
import zipfile

ROOT = Path(__file__).resolve().parent
VERSION = '1.1.3'
VERSION_CODE = 60
ORIGINAL = '246fcaf7d3051252fa75a7477208843bd199ec092e499ba7f37c0f355957c2c5'
RELEASE_105 = '01133486d171cd250cd8aaa17361a63b0a529130a4ba19a85e784ad806b61941'
RELEASE_110 = 'bcaab2a3c3bd92ebc8b0c0e38728edea1adb8f936d30b332285d76d5aed55e5f'
RELEASE_112 = '0a0fb3a371f8fe978dadc85d808919ab3856c6a23f3f48599b02fc7898b637af'
SHELLS = {
    RELEASE_112: ('studio.diejing.pencil', '1.1.2', 59),
    RELEASE_110: ('studio.diejing.canvas', '1.1.0', 57),
    RELEASE_105: ('studio.diejing.tryout', '1.0.5', 52),
    ORIGINAL: ('studio.diejing.boards', '1.0.1', 11),
}


def replace_package(data, source, package):
    # Match only the complete package string. The fully qualified activity
    # name in the manifest must still match the original class in classes.dex.
    old = (source+'\0').encode('utf-16le')
    new = (package+'\0').encode('utf-16le')
    if len(new) != len(old) or data.count(old) != 1:
        raise ValueError('Unexpected package name or resource layout')
    return data.replace(old, new)


def release_manifest(data, shell, package):
    source, version, code = shell
    buf = bytearray(replace_package(data, source, package))
    old = version.encode('utf-16le')
    new = VERSION.encode('utf-16le')
    if len(new) != len(old) or buf.count(old) != 1 or struct.unpack_from('<I', buf, 1656)[0] != code:
        raise ValueError('Unexpected release version or manifest layout')
    buf = buf.replace(old, new)
    struct.pack_into('<I', buf, 1656, VERSION_CODE)
    return bytes(buf)


def pack(base, package=None):
    digest = hashlib.sha256(base.read_bytes()).hexdigest()
    if digest not in SHELLS:
        raise ValueError('需要原版 Diejing 1.1.2、1.1.0、1.0.5 或 1.0.1 APK')
    shell = SHELLS[digest]
    package = package or ('studio.diejing.tryout' if digest == ORIGINAL else shell[0])
    out = ROOT/'out'/f'Diejing-{VERSION}-unsigned.apk'
    out.parent.mkdir(exist_ok=True)
    if digest == ORIGINAL:
        from native.build_native import compile_dex
        dex = ROOT/'out'/f'classes-{VERSION}.dex'
        compile_dex(base, ROOT.parent/'nativekit', dex)
    with zipfile.ZipFile(base) as signed, zipfile.ZipFile(out, 'w') as z:
        for item in signed.infolist():
            name = item.filename
            if name.startswith('META-INF/') or name in ('assets/mark.svg', 'assets/layers.svg'):
                continue
            data = signed.read(item)
            if digest == ORIGINAL and name == 'classes.dex':
                data = dex.read_bytes()
            if name == 'AndroidManifest.xml':
                data = release_manifest(data, shell, package)
            if name == 'resources.arsc':
                data = replace_package(data, shell[0], package)
            if name.startswith('assets/'):
                file = ROOT/'android-web'/Path(name).name
                if not file.is_file():
                    file = ROOT/'web'/Path(name).name
                data = file.read_bytes()
            part = zipfile.ZipInfo(name, item.date_time)
            part.compress_type = item.compress_type
            if not part.compress_type:
                # Android expects uncompressed resource tables to be aligned.
                pad = (-(z.fp.tell()+30+len(name.encode()))) % 4
                if pad:
                    part.extra = struct.pack('<HH', 0xcafe, pad)+b'\0'*pad
            z.writestr(part, data, compresslevel=9)
        for filename in ('locale.js','vault.js','detail.js','photo-cache.js','tree.js','atlas.js','renderer.js','grid-plane.js','spacing.js','directory.css','ui.css','orbit.png','layers.png','icon192.png','capacity.js','branch-restore.js'):
            if 'assets/'+filename in z.NameToInfo:
                continue
            z.writestr('assets/'+filename, (ROOT/'web'/filename).read_bytes(),
                       compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    print(out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('base', type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--dialogue', dest='package', action='store_const', const='studio.diejing.dialog')
    mode.add_argument('--pen', dest='package', action='store_const', const='studio.diejing.pencil')
    mode.add_argument('--standalone', dest='package', action='store_const', const='studio.diejing.canvas')
    args = parser.parse_args()
    pack(args.base, args.package)
