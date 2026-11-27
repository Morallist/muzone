import os
import json
import requests
import vk_api
from vk_api.audio import VkAudio

SESSION_FILE = os.path.join(os.path.dirname(__file__), "vk_session.json")

class ModernVKAuth:
    def __init__(self):
        self.token = None
        self.user_id = None
        self.remixsid = None
        self.vk_session = None
        self.vk_audio = None
        self._load_session()

    def _load_session(self):
        if os.path.exists(SESSION_FILE):
            try:
                with open(SESSION_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    token = data.get("token")
                    user_id = data.get("user_id")
                    remixsid = data.get("remixsid")
                    if remixsid:
                        self.login_with_cookie(remixsid)
                    elif token and user_id:
                        self.token = token
                        self.user_id = user_id
                        self.vk_session = vk_api.VkApi(token=token)
                        self.vk_audio = VkAudio(self.vk_session)
            except Exception as e:
                print("Ошибка сессии:", e)

    def _save_session(self, data: dict):
        try:
            with open(SESSION_FILE, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False)
        except Exception as e:
            print("Ошибка сохранения:", e)

    def login_with_cookie(self, remixsid: str):
        """Вход по официальной куке remixsid без паролей и лимитов"""
        try:
            session = requests.Session()
            session.headers.update({
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            })
            session.cookies.set("remixsid", remixsid, domain=".vk.com")

            # Проверяем пользователя
            res = session.get("https://vk.com/feed")
            if "login.vk.com" in res.url or "remixsid" not in session.cookies:
                return {"status": "error", "message": "Неверный или устаревший remixsid"}

            # Инициализируем vk_api через куки сессии
            vk_session = vk_api.VkApi()
            vk_session.http = session
            
            # Получаем id через audio парсер
            self.vk_audio = VkAudio(vk_session)
            self.user_id = self.vk_audio.user_id
            self.remixsid = remixsid
            self.vk_session = vk_session

            self._save_session({"remixsid": remixsid, "user_id": self.user_id})
            return {"status": "success", "user_id": self.user_id}
        except Exception as e:
            return {"status": "error", "message": f"Ошибка авторизации: {str(e)}"}

    def get_tracks(self, count: int = 50):
        if not self.vk_audio or not self.user_id:
            return []
        try:
            tracks_gen = self.vk_audio.get(owner_id=self.user_id, count=count)
            items = []
            for t in list(tracks_gen)[:count]:
                if t.get("url"):
                    items.append({
                        "id": f"{t.get('owner_id')}_{t.get('id')}",
                        "title": t.get("title", "Без названия"),
                        "artist": t.get("artist", "Неизвестный исполнитель"),
                        "album": "Мои аудиозаписи",
                        "duration": t.get("duration", 0),
                        "audioUrl": t.get("url", ""),
                        "coverUrl": "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80",
                        "isLiked": True,
                    })
            return items
        except Exception as e:
            print("Ошибка загрузки треков:", e)
            return []

    def search(self, query: str, count: int = 30):
        if not self.vk_audio:
            return []
        try:
            tracks_gen = self.vk_audio.search(q=query, count=count)
            items = []
            for t in list(tracks_gen)[:count]:
                if t.get("url"):
                    items.append({
                        "id": f"{t.get('owner_id')}_{t.get('id')}",
                        "title": t.get("title", "Без названия"),
                        "artist": t.get("artist", "Неизвестный исполнитель"),
                        "album": "Поиск ВК",
                        "duration": t.get("duration", 0),
                        "audioUrl": t.get("url", ""),
                        "coverUrl": "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&q=80",
                        "isLiked": False,
                    })
            return items
        except Exception as e:
            print("Ошибка поиска:", e)
            return []
