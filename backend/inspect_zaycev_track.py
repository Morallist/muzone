import urllib.request
import re
import json

url = 'https://zaycev.net/pages/249146/24914653.shtml'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
tr_html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

next_data = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', tr_html)
if next_data:
    d = json.loads(next_data.group(1))
    pp = d.get('props', {}).get('pageProps', {})
    for k, v in pp.items():
        print(f"Key: {k}, Type: {type(v)}")
        if isinstance(v, str):
            print(f"  String value (up to 200 chars): {v[:200]}")
        elif isinstance(v, dict):
            print(f"  Dict keys: {list(v.keys())}")
        elif isinstance(v, list):
            print(f"  List len: {len(v)}")
