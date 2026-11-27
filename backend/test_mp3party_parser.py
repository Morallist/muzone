import urllib.request
import re

url = 'https://mp3party.net/search?q=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

# Look for track items on mp3party
items = re.findall(r'<div class="song-item[^"]*"(.*?)</div>\s*</div>\s*</div>', html, re.DOTALL)
print('Mp3party items found:', len(items))
for item in items[:3]:
    name = re.search(r'<div class="name"><a[^>]*>([^<]+)</a>', item)
    artist = re.search(r'<div class="artist"><a[^>]*>([^<]+)</a>', item)
    play_btn = re.search(r'href="([^"]+\.mp3[^"]*)"', item) or re.search(r'data-url="([^"]+)"', item)
    time_dur = re.search(r'<div class="time">([^<]+)</div>', item)
    print('Track:', artist.group(1).strip() if artist else '', '-', name.group(1).strip() if name else '', 'Time:', time_dur.group(1).strip() if time_dur else '', 'Play:', play_btn.group(1) if play_btn else '')
