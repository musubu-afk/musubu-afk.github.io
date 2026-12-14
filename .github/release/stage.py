"""Assemble a clean candidate from committed runtime assets only. Never deploy."""
from pathlib import Path
import subprocess, sys, re
from urllib.parse import urlsplit
from html.parser import HTMLParser

class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        key = {'script':'src','link':'href','img':'src'}.get(tag)
        url = urlsplit(dict(attrs).get(key) or '')
        if key and not url.netloc and not url.scheme and url.path:
            if not (out/url.path.lstrip('/')).is_file():
                sys.exit(f'Missing HTML dependency: {url.path}')

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=False)
# Require explicit review of additions, including data under assets/ and routes/.
paths = Path(__file__).with_name('runtime.txt').read_text().splitlines()
if not paths or paths != sorted(set(paths)):
    sys.exit('Invalid or duplicate runtime manifest')
tracked = set(subprocess.check_output(['git','ls-files','-z']).decode().split('\0'))
for name in paths:
    p = Path(name)
    if (name not in tracked or p.is_absolute() or '..' in p.parts or
            p.resolve() != Path.cwd()/p or not p.is_file() or
            p.name == 'municipal.json' or '.test.' in name):
        sys.exit(f'Unsafe or missing runtime file: {name}')
    dst = out/p
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(p.read_bytes())
    print(name)
for html in out.glob('*.html'):
    Links().feed(html.read_text())

# Literal relative ES module, URL constructor and stylesheet references.
refs = re.compile(r'''(?:from\s*|import\s*\(?\s*|url\(\s*|new URL\(\s*)['"]?(\.{1,2}/[^\s'")?#]+)''')
for name in paths:
    src = out/name
    if src.suffix in {'.js', '.css'}:
        for ref in refs.findall(src.read_text()):
            dest = (src.parent/ref).resolve()
            if not dest.is_relative_to(out) or not dest.is_file():
                sys.exit(f'Missing dependency: {name} -> {ref}')
