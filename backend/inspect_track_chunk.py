import urllib.request
import re

url = 'https://zaycev.net/_next/static/chunks/pages/track-e6b1a678b6983e27bf78.js'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
js = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

print('track.js length:', len(js))
# Look for api endpoints, urls, or stream paths
matches = set(re.findall(r'https?://[a-zA-Z0-9.-]+\.zaycev\.net[^\'"`\s]*', js))
print('Endpoints found:', len(matches))
for m in matches:
    print(' ', m)

# Search for /api or stream keywords
paths = set(re.findall(r'["\'](/api/[^"\']+)["\']', js) or re.findall(r'["\'](/[a-zA-Z0-9_-]+/stream[^"\']*)["\']', js))
print('Paths found:', paths)

# Search for download/playback method
m_urls = re.findall(r'["\'](https?://[^"\']+download[^"\']*)["\']', js) or re.findall(r'["\'](https?://[^"\']+stream[^"\']*)["\']', js)
print('Direct URLs:', m_urls)
