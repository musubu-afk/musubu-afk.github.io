"""Assemble a clean candidate from committed runtime assets only. Never deploy."""
from pathlib import Path
import subprocess, sys
from urllib.parse import urlsplit
from html.parser import HTMLParser

class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        key = {'script':'src','link':'href','img':'src'}.get(tag)
        url = urlsplit(dict(attrs).get(key) or '')
        if key and not url.netloc and not url.scheme and url.path:
            assert (out/url.path.lstrip('/')).is_file(), url.path

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=False)
paths = subprocess.check_output(['git','ls-files','-z']).decode().split('\0')
for name in sorted(filter(None, paths)):
    p = Path(name)
    if p.parts[0] not in {'assets','vendor','visit','routes'}:
        if len(p.parts)!=1 or (p.suffix not in {'.css','.js'} and name not in {'index.html','qr.html','demo-shop.html','.nojekyll','CNAME','robots.txt','favicon.ico'}):
            continue
    if p.suffix in {'.md','.mjs','.cjs','.py','.csv'} or '.test.' in name or p.name=='municipal.json':
        continue
    assert not p.is_symlink() and p.is_file()
    dst = out/p
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(p.read_bytes())
    print(name)
for html in out.glob('*.html'):
    Links().feed(html.read_text())
