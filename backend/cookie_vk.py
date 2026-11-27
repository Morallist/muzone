import os
import json
import re
import requests
from bs4 import BeautifulSoup

SESSION_FILE = os.path.join(os.path.dirname(__file__), "vk_session.json")

class CookieVKMusic:
    def __init__(self):
        self.remixsid = None
        self.user_id = None
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
        })
        self._load_session()

    def _load_session(self):
        if os.path.exists(SESSION_FILE):
            try:
                with open(SESSION_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    sid = data.get("remixsid")
                    if sid:
                        self.login(sid)
            except Exception as e:
                print("Не удалось восстановить сессию:", e)

    def _save_session(self, remixsid: str, user_id: str):
        try:
            with open(SESSION_FILE, "w", encoding="utf-8") as f:
                json.dump({"remixsid": remixsid, "user_id": user_id}, f, ensure_ascii=False)
        except Exception as e:
            print("Ошибка сохранения сессии:", e)

    def login(self, remixsid: str):
        self.session.cookies.clear()
        self.session.cookies.set("remixsid", remixsid, domain=".vk.com")

        # Проверяем авторизацию и извлекаем id профиля со страницы
        res = self.session.get("https://vk.com/feed")
        if "login.vk.com" in res.url or "remixsid" not in self.session.cookies.get_dict():
            return {"status": "error", "message": "Неверный или устаревший remixsid"}

        # Поиск user_id на странице профиля
        match = re.search(r'"id":(\d+)', res.text) or re.search(r'vk\.id\s*=\s*(\d+)', res.text)
        if match:
            self.user_id = match.group(1)
        else:
            self.user_id = "me"

        self.remixsid = remixsid
        self._save_session(remixsid, self.user_id)
        return {"status": "success", "user_id": self.user_id}

    def get_tracks(self, count: int = 50):
        if not self.remixsid:
            return []

        try:
            url = f"https://vk.com/audios{self.user_id}" if self.user_id != "me" else "https://vk.com/music"
            res = self.session.get(url)
            
            # Извлекаем данные треков из JSON внутри HTML страницы ВК
            tracks = []
            # Поиск блоков аудиозаписей в разметке
            soup = BeautifulSoup(res.text, "html.parser")
            rows = soup.find_all("div", class_=re.compile(r"audio_row"))
            
            for row in rows[:count]:
                try:
                    data_str = row.get("data-audio")
                    if data_str:
                        data = json.loads(data_str)
                        # data: [id, owner_id, url, title, artist, duration, ...]
                        tracks.append({
                            "id": f"{data[1]}_{data[0]}",
                            "title": data[3],
                            "artist": data[4],
                            "album": "Моя музыка",
                            "duration": data[5],
                            "audioUrl": data[2],
                            "coverUrl": data[14].split(",")[0] if len(data) > 14 and data[14] else "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80",
                            "isLiked": True,
                        })
                except Exception:
                    continue

            # Если разметка отдана в виде внутреннего payload
            if not tracks:
                pattern = r'\["(\d+)",\s*"(\d+)",\s*"(https?:\\/\\/[^"]+)",\s*"([^"]+)",\s*"([^"]+)"'
                matches = re.findall(pattern, res.text)
                for m in matches[:count]:
                    audio_url = m[2].replace(r"\/", "/")
                    tracks.append({
                        "id": f"{m[1]}_{m[0]}",
                        "title": m[3],
                        "artist": m[4],
                        "album": "ВКонтакте",
                        "duration": 180,
                        "audioUrl": audio_url,
                        "coverUrl": "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80",
                        "isLiked": True,
                    })

            return tracks
        except Exception as e:
            print("Ошибка извлечения треков:", e)
            return []

    def search(self, query: str, count: int = 30):
        if not self.remixsid or not query:
            return []
        try:
            res = self.session.get(f"https://vk.com/music/search?q={query}")
            # Извлекаем найденные треки
            pattern = r'\["(\d+)",\s*"(\d+)",\s*"(https?:\\/\\/[^"]+)",\s*"([^"]+)",\s*"([^"]+)"'
            matches = re.findall(pattern, res.text)
            tracks = []
            for m in matches[:count]:
                audio_url = m[2].replace(r"\/", "/")
                tracks.append({
                    "id": f"{m[1]}_{m[0]}",
                    "title": m[3],
                    "artist": m[4],
                    "album": "Поиск ВК",
                    "duration": 180,
                    "audioUrl": audio_url,
                    "coverUrl": "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&q=80",
                    "isLiked": False,
                })
            return tracks
        except Exception as e:
            print("Ошибка поиска:", e)
            return []
