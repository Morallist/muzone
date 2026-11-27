import urllib.request
import re
import json

def test_hitmo():
    try:
        url = 'https://rus.hitmotop.com/search?q=miyagi'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
        html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')
        mp3s = re.findall(r'data-musmeta="([^"]+)"', html) or re.findall(r'href="([^"]+\.mp3[^"]*)"', html)
        print('Hitmotop mp3s found:', len(mp3s))
        if mp3s:
            print('Sample:', mp3s[0][:100])
    except Exception as e:
        print('Hitmo error:', e)

def test_sefon():
    try:
        url = 'https://sefon.pro/search/?q=miyagi'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
        html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')
        mp3s = re.findall(r'data-url="([^"]+)"', html)
        print('Sefon mp3s found:', len(mp3s))
        if mp3s:
            print('Sample:', mp3s[0])
    except Exception as e:
        print('Sefon error:', e)

def test_mp3party():
    try:
        url = 'https://mp3party.net/search?q=miyagi'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
        html = urllib.request.urlopen(req, timeout=5).read().decode('utf-8')
        mp3s = re.findall(r'href="(/music/[^"]+)"', html)
        print('Mp3party tracks found:', len(mp3s))
        if mp3s:
            print('Sample:', mp3s[0])
    except Exception as e:
        print('Mp3party error:', e)

if __name__ == '__main__':
    test_hitmo()
    test_sefon()
    test_mp3party()
