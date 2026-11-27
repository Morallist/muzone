import urllib.request
import re

url = 'https://rus.hitmotop.com/search?q=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
html = urllib.request.urlopen(req, timeout=10).read().decode('utf-8')

tracks = re.findall(r'<li class="tracks__item[^"]*"(.*?)</li>', html, re.DOTALL)
print('Track blocks found:', len(tracks))
for i, block in enumerate(tracks[:5]):
    title = re.search(r'<div class="track__title">\s*([^<]+?)\s*</div>', block)
    artist = re.search(r'<div class="track__desc">\s*([^<]+?)\s*</div>', block)
    mp3 = re.search(r'href="([^"]+\.mp3[^"]*)"', block)
    dur = re.search(r'<div class="track__fulltime">\s*([^<]+?)\s*</div>', block)
    img = re.search(r"background-image:\s*url\('([^']+)'\)", block)
    print(f"Track {i+1}:")
    print("  Title:", title.group(1).strip() if title else 'None')
    print("  Artist:", artist.group(1).strip() if artist else 'None')
    print("  MP3:", mp3.group(1) if mp3 else 'None')
    print("  Dur:", dur.group(1).strip() if dur else 'None')
    print("  Img:", img.group(1) if img else 'None')
