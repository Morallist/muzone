import urllib.request
import re

url = 'https://zaycev.net/pages/249146/24914653.shtml'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

scripts = re.findall(r'<script[^>]*src="([^"]+)"', html)
print('Script src tags:', len(scripts))
for s in scripts:
    print(' ', s)
