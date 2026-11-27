import urllib.request
import urllib.parse
import json

token = 'vk1.a.eIe9F9sHOix9HtF8FDIQOnxotbulWK3mzU_BK9kJjkjhQuUoGWNp4KqYyN2vQE7K6kxO5SoxLh2sy18TwepGqmuiiPoOldNLPmoKfqi0JubuuBpZM_ClKVc1bCuUA09c664ZWhEXfAaxOXq5tOKEY_YHysFZfa46pzJStqgvmG6-QtoojuWWD9ONhavCvw7uheHoDMnbyojrSjjiKanoMg'

methods = [
    ('catalog.getAudio', {}),
    ('catalog.getAudioSearch', {'query': 'Miyagi'}),
    ('audio.getCatalog', {}),
    ('catalog.getBlockItems', {'block_id': 'tracks'}),
    ('catalog.getSection', {'section_id': 'audio_chart'}),
    ('catalog.getAudioArtist', {'artist_id': '456'}),
]

for m, extra in methods:
    url = f'https://api.vk.com/method/{m}'
    p = {'access_token': token, 'v': '5.131'}
    p.update(extra)
    params = urllib.parse.urlencode(p).encode('utf-8')
    req = urllib.request.Request(url, data=params, headers={'User-Agent': 'KateMobileAndroid/108 lite-535 (Android 14; SDK 34; arm64-v8a; Xiaomi 2201116SG; ru)'})
    try:
        data = json.loads(urllib.request.urlopen(req, timeout=3).read().decode('utf-8'))
        if 'response' in data:
            print(f'{m}: SUCCESS! Keys:', list(data['response'].keys()))
        else:
            err = data.get('error', {})
            print(f"{m}: Code {err.get('error_code')}: {err.get('error_msg')}")
    except Exception as e:
        print(f'{m}: {e}')
