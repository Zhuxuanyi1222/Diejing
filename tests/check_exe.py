"""Check a built PE and all embedded payloads. Requires pefile."""
from pathlib import Path
import hashlib
import re
import sys
import xml.etree.ElementTree as ET
import pefile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build

exe = build.OUT / build.NAME
assert hashlib.sha256(exe.read_bytes()).hexdigest() == Path(str(exe)+'.sha256').read_text().split()[0]
pe = pefile.PE(str(exe))
assert pe.FILE_HEADER.Machine == 0x8664 and pe.OPTIONAL_HEADER.Subsystem == 2
tables = {t.id: t.directory.entries for t in pe.DIRECTORY_ENTRY_RESOURCE.entries}
assert {3, 10, 14, 16, 24}.issubset(tables)

def get(entry):
    data = entry.directory.entries[0].data.struct
    return pe.get_data(data.OffsetToData, data.Size)

manifest = get(tables[24][0])
ET.fromstring(manifest)
assert b'1.0.3.0' in manifest
assert pe.VS_FIXEDFILEINFO[0].FileVersionMS == 1 << 16
assert pe.VS_FIXEDFILEINFO[0].FileVersionLS == 3 << 16
assert b'asInvoker' in manifest
build.prepare()
expected = [build.BUILD/'WebView2Loader.dll',build.BUILD/'Licenses.txt']
expected.extend(build.ROOT/'web'/file for file in build.WEB)
assert len(tables[10]) == len(expected)
for index, entry in enumerate(tables[10]):
    assert entry.id == 200 + index
    assert get(entry) == expected[index].read_bytes(), expected[index].name
html = (build.ROOT/'web/index.html').read_text(encoding='utf-8')
for file in re.findall(r'(?:src|href)="([^"]+)"', html):
    assert file in build.WEB, file
print(f'Verified Windows x64 GUI, manifest, icon, version and {len(expected)} embedded files.')

