import urllib.request
import re
import json

url = 'https://zaycev.net/search.html?query_search=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')
match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html)
if match:
    d = json.loads(match.group(1))
    page_props = d['props']['pageProps']
    print('pageProps keys:', list(page_props.keys()))
    # search for tracks in page_props
    for k, v in page_props.items():
        if isinstance(v, list) and len(v) > 0 and isinstance(v[0], dict):
            print(f"List key '{k}', count {len(v)}, sample keys: {list(v[0].keys())}")
            if 'downloadUrl' in v[0] or 'playbackUrl' in v[0] or 'url' in v[0]:
                print('Found audio link key in', k)
        elif isinstance(v, dict):
            print(f"Dict key '{k}', keys: {list(v.keys())}")
            for subk, subv in v.items():
                if isinstance(subv, list) and len(subv) > 0 and isinstance(subv[0], dict):
                    print(f"  Nested list key '{subk}', count {len(subv)}, sample keys: {list(subv[0].keys())}")
