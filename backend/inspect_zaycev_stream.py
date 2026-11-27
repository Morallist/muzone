import urllib.request
import re
import json

# Fetch search page
query = 'Miyagi'
url = f'https://zaycev.net/search.html?query_search={query}'
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'})
html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')

# Find track links on Zaycev
track_links = re.findall(r'href="(/pages/\d+/[^"]+\.shtml)"', html) or re.findall(r'href="(/music/[^"]+)"', html)
print('Track links found on Zaycev:', len(track_links))
if track_links:
    for l in track_links[:5]:
        print(' ', l)
    
    # Inspect first track page
    first_url = f'https://zaycev.net{track_links[0]}'
    print('\nInspecting track page:', first_url)
    tr_html = urllib.request.urlopen(urllib.request.Request(first_url, headers={'User-Agent': 'Mozilla/5.0'})).read().decode('utf-8')
    
    # Look for audio url or json data
    mp3_links = re.findall(r'href="([^"]+\.mp3[^"]*)"', tr_html) or re.findall(r'data-url="([^"]+)"', tr_html) or re.findall(r'"downloadUrl":\s*"([^"]+)"', tr_html) or re.findall(r'"url":\s*"(https://[^"]+\.mp3[^"]*)"', tr_html)
    print('MP3 links found:', len(mp3_links))
    if mp3_links:
        print('Sample MP3 link:', mp3_links[0])
    else:
        # Check Next.js data or audio player json
        next_data = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', tr_html)
        if next_data:
            d = json.loads(next_data.group(1))
            print('Next data keys:', list(d.get('props', {}).get('pageProps', {}).keys()))
