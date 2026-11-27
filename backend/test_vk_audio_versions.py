import urllib.request
import urllib.parse
import json

token = 'vk1.a.eIe9F9sHOix9HtF8FDIQOnxotbulWK3mzU_BK9kJjkjhQuUoGWNp4KqYyN2vQE7K6kxO5SoxLh2sy18TwepGqmuiiPoOldNLPmoKfqi0JubuuBpZM_ClKVc1bCuUA09c664ZWhEXfAaxOXq5tOKEY_YHysFZfa46pzJStqgvmG6-QtoojuWWD9ONhavCvw7uheHoDMnbyojrSjjiKanoMg'

# Test audio.get
print("--- Testing audio.get ---")
for v in ['5.131', '5.116', '5.95', '5.82', '5.68', '5.52', '5.38']:
    url = 'https://api.vk.com/method/audio.get'
    params = urllib.parse.urlencode({'count': '5', 'access_token': token, 'v': v}).encode('utf-8')
    req = urllib.request.Request(url, data=params, headers={'User-Agent': 'KateMobileAndroid/108 lite-535 (Android 14; SDK 34; arm64-v8a; Xiaomi 2201116SG; ru)'})
    try:
        data = json.loads(urllib.request.urlopen(req, timeout=3).read().decode('utf-8'))
        if 'response' in data:
            print(f"audio.get v={v}: SUCCESS! Found {data['response'].get('count')} tracks")
            break
        else:
            err = data.get('error', {})
            print(f"audio.get v={v}: Code {err.get('error_code')}: {err.get('error_msg')}")
    except Exception as e:
        print(f"audio.get v={v}: HTTP error {e}")

# Test execute with audio.get
print("\n--- Testing execute ---")
exec_code = 'return API.audio.get({"count": 5});'
params = urllib.parse.urlencode({'code': exec_code, 'access_token': token, 'v': '5.95'}).encode('utf-8')
req = urllib.request.Request('https://api.vk.com/method/execute', data=params, headers={'User-Agent': 'KateMobileAndroid/108 lite-535 (Android 14; SDK 34; arm64-v8a; Xiaomi 2201116SG; ru)'})
try:
    data = json.loads(urllib.request.urlopen(req, timeout=3).read().decode('utf-8'))
    print("execute result:", data)
except Exception as e:
    print("execute error:", e)
