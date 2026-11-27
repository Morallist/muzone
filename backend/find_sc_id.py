import urllib.request
import re

url = 'https://soundcloud.com'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')
scripts = re.findall(r'src="(https://[^"]+assets/[^"]+\.js)"', html)
print('Scripts found:', len(scripts))

client_id = None
for s in scripts:
    try:
        res = urllib.request.urlopen(urllib.request.Request(s, headers={'User-Agent': 'Mozilla/5.0'}), timeout=5)
        js = res.read().decode('utf-8')
        m = re.search(r'client_id[:=]"([a-zA-Z0-9]{32})"', js) or re.search(r'client_id[:=]([a-zA-Z0-9]{32})', js)
        if m:
            client_id = m.group(1)
            print('Found SoundCloud client_id:', client_id)
            break
    except Exception as e:
        pass

if not client_id:
    # Try searching for any 32-char hex after client_id
    for s in scripts:
        try:
            res = urllib.request.urlopen(urllib.request.Request(s, headers={'User-Agent': 'Mozilla/5.0'}), timeout=5)
            js = res.read().decode('utf-8')
            m = re.search(r'client_id[^a-zA-Z0-9]{1,5}([a-zA-Z0-9]{32})', js)
            if m:
                client_id = m.group(1)
                print('Found SoundCloud client_id (alt):', client_id)
                break
        except Exception:
            pass

print('Final client_id:', client_id)
