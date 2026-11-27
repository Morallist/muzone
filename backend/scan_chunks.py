import urllib.request
import re

url = 'https://zaycev.net/pages/249146/24914653.shtml'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

scripts = re.findall(r'<script[^>]*src="([^"]+)"', html)
for s in scripts:
    if '_next/static/chunks' not in s:
        continue
    c_url = s if s.startswith('http') else f'https://zaycev.net{s}'
    try:
        js = urllib.request.urlopen(urllib.request.Request(c_url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=5).read().decode('utf-8')
        if 'api.zaycev' in js or 'cdn' in js or 'playback' in js or 'download' in js:
            # find audio url patterns
            matches = set(re.findall(r'["\'](https?://[^"\']+)["\']', js))
            interesting = [m for m in matches if any(x in m for x in ['audio', 'track', 'stream', 'play', 'zaycev'])]
            if interesting:
                print(f"In {s[-20:]}:")
                for item in interesting[:5]:
                    print("  ", item)
    except Exception:
        pass
