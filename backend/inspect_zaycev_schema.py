import urllib.request
import re

url = 'https://zaycev.net/pages/249146/24914653.shtml'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

all_links = re.findall(r'href="([^"]+)"', html)
candidates = [l for l in all_links if any(x in l for x in ['download', 'stream', 'play', 'mp3', 'audio', 'track', 'cdn'])]
print('Candidates count:', len(candidates))
for c in candidates[:10]:
    print(' ', c)

# Search for api or audio endpoints
api_matches = set(re.findall(r'https?://[a-zA-Z0-9.-]+\.zaycev\.net[^\'"\s]*', html))
print('\nZaycev domains in page:', api_matches)
