"""Check the staged site against committed blobs before publishing a single Pages tar."""
import hashlib
from pathlib import Path
import subprocess
import sys
import tarfile

root = Path(sys.argv[1])
site = root / 'site'
manifest = Path(__file__).with_name('runtime.txt').read_text().splitlines()
blobs = {}
for entry in subprocess.check_output(['git', 'ls-tree', '-rz', 'HEAD']).decode().split('\0'):
    if entry:
        meta, path = entry.split('\t', 1)
        mode, kind, oid = meta.split()
        if kind == 'blob' and mode in ('100644', '100755'):
            blobs[path] = oid

files = []
for path in site.rglob('*'):
    if path.is_symlink():
        sys.exit('Unexpected symlink')
    if path.is_dir():
        continue
    if not path.is_file() or path.stat().st_nlink != 1:
        sys.exit('Unexpected file type or hard link')
    files.append(path.relative_to(site).as_posix())
if sorted(files) != manifest or 'index.html' not in manifest:
    sys.exit('Missing, duplicate or unexpected runtime files')

tar = root / 'artifact.tar'
# Match upload-pages-artifact's Linux layout, including ./ and directories.
# Inputs above are already restricted to independent regular files.
if tar.exists() or tar.is_symlink():
    sys.exit('Archive path already exists')
subprocess.run(['tar', '--format=gnu', '--directory', str(site),
                '--create', '--file', str(tar), '.'], check=True)
directories = {'.'} | {'./' + path.relative_to(site).as_posix()
                       for path in site.rglob('*') if path.is_dir()}
expected = directories | {'./' + name for name in manifest}
with tarfile.open(tar, 'r:') as archive:
    if sorted(archive.getnames()) != sorted(expected) or tar.stat().st_size >= 10_000_000_000:
        sys.exit('Unexpected archive contents or size')
    for item in archive:
        if item.name in directories and item.isdir():
            continue
        if not item.isfile() or item.name in directories:
            sys.exit('Invalid archive member')
        data = archive.extractfile(item).read()
        oid = hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()
        if blobs.get(item.name[2:]) != oid:
            sys.exit(f'Content differs from checkout: {item.name}')
print('Verified artifact.tar', len(files), 'files', hashlib.sha256(tar.read_bytes()).hexdigest())
