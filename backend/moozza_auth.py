import os
import json
import time
from playwright.sync_api import sync_playwright

SESSION_STORAGE = os.path.join(os.path.dirname(__file__), "moozza_session.json")

class MoozzaAuthService:
    def __init__(self):
        self.session_data = None
        self._load_session()

    def _load_session(self):
        if os.path.exists(SESSION_STORAGE):
            try:
                with open(SESSION_STORAGE, "r", encoding="utf-8") as f:
                    self.session_data = json.load(f)
                    print("Moozza сессия загружена")
            except Exception as e:
                print("Ошибка сессии:", e)

    def is_authenticated(self):
        return bool(self.session_data and self.session_data.get("cookies"))

    def start_native_login(self):
        """
        Открывает нативное окно VK ID (как в Moozza/Android), 
        ждет пока пользователь завершит вход, перехватывает полную сессию и закрывается.
        """
        with sync_playwright() as p:
            # Запускаем чистое мобильное окно браузера с эмуляцией мобильного клиента
            browser = p.chromium.launch(headless=False)
            context = browser.new_context(
                user_agent="Mozilla/5.0 (Linux; Android 14; SM-G998B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
                viewport={"width": 420, "height": 700},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
            )
            page = context.new_page()
            page.goto("https://m.vk.com/audio")

            print("Ожидание входа пользователя в нативном окне VK...")
            # Ждем пока пользователь залогинится и окажется на странице аудио или в ленте
            max_wait = 180 # 3 минуты на подтверждение
            start_time = time.time()
            logged_in = False

            while time.time() - start_time < max_wait:
                time.sleep(1.5)
                current_url = page.url
                cookies = context.cookies()
                has_remixsid = any(c['name'] == 'remixsid' for c in cookies)

                # Если пользователь успешно вошел
                if has_remixsid and ("login" not in current_url and "auth" not in current_url):
                    logged_in = True
                    break

            if logged_in:
                # Извлекаем треки пользователя прямо из DOM страницы m.vk.com/audio
                page.goto("https://m.vk.com/audio")
                page.wait_for_timeout(2000)

                # Парсинг аудиозаписей
                tracks = page.evaluate("""() => {
                    const items = [];
                    const rows = document.querySelectorAll('.audio_item, .AudioRow, [data-audio]');
                    rows.forEach((el, index) => {
                        const titleEl = el.querySelector('.ai_title, .AudioRow__title, .audio_row__title');
                        const artistEl = el.querySelector('.ai_artist, .AudioRow__performers, .audio_row__performers');
                        const title = titleEl ? titleEl.innerText.trim() : 'Трек ' + (index + 1);
                        const artist = artistEl ? artistEl.innerText.trim() : 'Исполнитель';
                        const audioUrl = el.getAttribute('data-audio') || '';
                        
                        items.push({
                            id: 'track_' + index,
                            title: title,
                            artist: artist,
                            album: 'Моя музыка ВК',
                            duration: 190,
                            audioUrl: audioUrl,
                            coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80',
                            isLiked: true
                        });
                    });
                    return items;
                }""")

                cookies = context.cookies()
                self.session_data = {
                    "cookies": cookies,
                    "tracks": tracks,
                    "updated_at": time.time()
                }
                with open(SESSION_STORAGE, "w", encoding="utf-8") as f:
                    json.dump(self.session_data, f, ensure_ascii=False)

                browser.close()
                return {"status": "success", "tracks_count": len(tracks)}
            else:
                browser.close()
                return {"status": "error", "message": "Время ожидания входа истекло"}

    def get_tracks(self):
        if self.session_data and "tracks" in self.session_data:
            return self.session_data["tracks"]
        return []
