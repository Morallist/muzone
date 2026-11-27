import urllib.request
import re

url = 'https://api-b.zaycev.net/search?query=miyagi'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

print('HTML length:', len(html))
# Check for any audio links
matches = re.findall(r'href="([^"]+)"', html)
print('Total links:', len(matches))
for m in matches[:10]:
    print(' ', m)
