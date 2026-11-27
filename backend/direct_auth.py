import os
import json
import vk_api
from vk_api.audio import VkAudio

SESSION_FILE = os.path.join(os.path.dirname(__file__), "vk_session.json")

class DirectVKAuth:
    def __init__(self):
        self.vk_session = None
        self.vk_audio = None
        self.user_id = None
        self.pending_auth = None
        self._load_saved_session()

    def _load_saved_session(self):
        if os.path.exists(SESSION_FILE):
            try:
                with open(SESSION_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    token = data.get("token")
                    user_id = data.get("user_id")
                    if token:
                        self.vk_session = vk_api.VkApi(token=token)
                        self.vk_audio = VkAudio(self.vk_session)
                        self.user_id = user_id
                        print(f"Сессия ВК успешно восстановлена для пользователя {user_id}")
            except Exception as e:
                print("Не удалось загрузить сохраненную сессию:", e)

    def _save_session(self, token: str, user_id: int):
        try:
            with open(SESSION_FILE, "w", encoding="utf-8") as f:
                json.dump({"token": token, "user_id": user_id}, f, ensure_ascii=False)
        except Exception as e:
            print("Ошибка сохранения сессии:", e)

    def login_start(self, login: str, password: str, app_id: int = 2685278):
        """Прямой вход как официальное мобильное приложение Kate Mobile"""
        try:
            session = vk_api.VkApi(
                login=login,
                password=password,
                app_id=app_id,
                scope='audio,offline'
            )
            try:
                session.auth()
                # Если 2FA не потребовалось
                token = session.token['access_token']
                user_id = session.token['user_id']
                self.vk_session = session
                self.vk_audio = VkAudio(session)
                self.user_id = user_id
                self._save_session(token, user_id)
                return {"status": "success", "user_id": user_id}
            except vk_api.AuthError as e:
                return {"status": "error", "message": str(e)}
            except Exception as e:
                # Требуется 2FA код или капча
                err_str = str(e)
                if "Two-factor" in err_str or "2fa" in err_str.lower() or "code" in err_str.lower():
                    self.pending_auth = session
                    return {"status": "need_2fa", "message": "Введите код из СМС или приложения генератора кодов"}
                return {"status": "error", "message": err_str}
        except Exception as e:
            return {"status": "error", "message": str(e)}

    def login_complete_2fa(self, code: str):
        if not self.pending_auth:
            return {"status": "error", "message": "Нет активной сессии входа. Начните сначала."}

        try:
            self.pending_auth.auth(token_only=True)
            token = self.pending_auth.token['access_token']
            user_id = self.pending_auth.token['user_id']
            self.vk_session = self.pending_auth
            self.vk_audio = VkAudio(self.pending_auth)
            self.user_id = user_id
            self._save_session(token, user_id)
            self.pending_auth = None
            return {"status": "success", "user_id": user_id}
        except Exception as e:
            return {"status": "error", "message": f"Неверный код или ошибка: {str(e)}"}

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
            print("Ошибка получения треков:", e)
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
