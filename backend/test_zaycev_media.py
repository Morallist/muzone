import urllib.request
import re

url = 'https://zaycev.net/search.html?query_search=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

# Find MusicRecording blocks
recordings = re.findall(r'<article[^>]*itemType="http://schema.org/MusicRecording"[^>]*>(.*?)</article>', html, re.DOTALL)
print('MusicRecording articles found:', len(recordings))
for i, r in enumerate(recordings[:5]):
    title = re.search(r'itemProp="name"\s*content="([^"]+)"', r)
    duration = re.search(r'itemProp="duration"\s*content="([^"]+)"', r)
    cover = re.search(r'itemProp="thumbnailUrl"\s*content="([^"]+)"', r)
    link = re.search(r'href="([^"]+)"\s*itemProp="url"', r)
    artist = re.search(r'itemType="http://schema.org/MusicGroup"[^>]*>.*?itemProp="name"\s*content="([^"]+)"', r, re.DOTALL)
    print(f"Track {i+1}:")
    print("  Title:", title.group(1) if title else 'None')
    print("  Artist:", artist.group(1) if artist else 'None')
    print("  Duration:", duration.group(1) if duration else 'None')
    print("  Cover:", cover.group(1) if cover else 'None')
    print("  Link:", link.group(1) if link else 'None')
