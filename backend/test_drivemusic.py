import urllib.request
import re

url = 'https://drivemusic.me/?do=search&subaction=search&story=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8', errors='ignore')

# Audio links often have download or stream
links = re.findall(r'href="([^"]+\.mp3[^"]*)"', html)
print('Drivemusic mp3 links:', len(links))
for l in links[:5]:
    print('  ', l)
