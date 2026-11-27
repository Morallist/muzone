import urllib.request
import re

sites = [
    ('hitmotop', 'https://rus.hitmotop.com/search?q=miyagi'),
    ('hitmo.me', 'https://hitmo.me/search?q=miyagi'),
    ('mp3party', 'https://mp3party.net/search?q=miyagi'),
    ('mp3uks', 'https://mp3uks.ru/search?q=miyagi'),
    ('muzonov', 'https://muzonov.net/index.php?do=search&subaction=search&story=miyagi'),
    ('drivemusic', 'https://drivemusic.me/?do=search&subaction=search&story=miyagi'),
]

for name, url in sites:
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
        res = urllib.request.urlopen(req, timeout=4)
        html = res.read().decode('utf-8', errors='ignore')
        mp3_count = len(re.findall(r'\.mp3', html))
        print(f'{name}: OK {res.status}, mp3 links count: {mp3_count}')
    except Exception as e:
        print(f'{name}: FAIL {e}')
