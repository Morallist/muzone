import os
import time
import requests
import vk_api
from vk_api.audio import VkAudio
from dotenv import load_dotenv

load_dotenv()

class VKMusicClient:
    def __init__(self):
        self.token = os.getenv("VK_TOKEN", "")
        self.user_id = int(os.getenv("VK_USER_ID", "0")) or None
        self.vk_audio = None
        self._cache = {
            "chart": [],
            "my_tracks": [],
            "last_request": 0,
        }
        self._init_session()

    def update_token(self, new_token: str):
        self.token = new_token
        self._init_session()

    def _init_session(self):
        if not self.token:
            return
        try:
            self.session = vk_api.VkApi(token=self.token)
            # VkAudio декодирует mp3-потоки
            self.vk_audio = VkAudio(self.session)
            user_data = self.session.get_api().users.get()
            if user_data:
                self.user_id = user_data[0]['id']
        except Exception as e:
            print("Ошибка инициализации VkAudio:", e)

    def is_configured(self) -> bool:
        return bool(self.token)

    def _transform(self, item: dict) -> dict:
        cover = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80"
        return {
            "id": f"{item.get('owner_id')}_{item.get('id')}",
            "title": item.get("title", "Без названия"),
            "artist": item.get("artist", "Неизвестный исполнитель"),
            "album": "VK Музыка",
            "duration": item.get("duration", 0),
            "audioUrl": item.get("url", ""),
            "coverUrl": cover,
            "isLiked": True,
        }

    def get_user_audio(self, user_id: int = None, count: int = 30) -> list:
        uid = user_id or self.user_id
        if not self.token or not self.vk_audio or not uid:
            return self._cache["my_tracks"]

        try:
            tracks_generator = self.vk_audio.get(owner_id=uid, count=count)
            res = [self._transform(t) for t in list(tracks_generator)[:count] if t.get("url")]
            if res:
                self._cache["my_tracks"] = res
            return res
        except Exception as e:
            print("Ошибка при получении аудио пользователя:", e)
            return self._cache["my_tracks"]

    def search(self, query: str, count: int = 30) -> list:
        if not self.token or not self.vk_audio or not query:
            return []

        try:
            tracks_generator = self.vk_audio.search(q=query, count=count)
            return [self._transform(t) for t in list(tracks_generator)[:count] if t.get("url")]
        except Exception as e:
            print(f"Ошибка при поиске '{query}':", e)
            return []

    def get_popular(self, count: int = 30) -> list:
        if not self.token or not self.vk_audio:
            return self._cache["chart"]

        try:
            # Получаем популярное или первые треки пользователя как фид
            tracks = self.get_user_audio(count=count)
            if tracks:
                self._cache["chart"] = tracks
            return tracks
        except Exception as e:
            print("Ошибка при получении чарта:", e)
            return self._cache["chart"]
