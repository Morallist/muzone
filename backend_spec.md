# Backend API Specification: VK Музыка TMA

## 1. Стек бэкенда
- **Фреймворк:** FastAPI (Python) или NestJS (TypeScript / Node.js)
- **База данных:** PostgreSQL + Redis (кэширование сессий, чартов и поиска)
- **Хранилище аудио:** S3-совместимое хранилище (MinIO / Cloudflare R2 / AWS S3) или кэширование через Telegram Bot API (аудио-файлы `file_id`)

---

## 2. Авторизация через Telegram `initData`

Каждый запрос из TMA передает заголовок:
`Authorization: tma <raw_init_data>`

Бэкенд проверяет HMAC-SHA256 хеш строки запроса с использованием `BOT_TOKEN`:
```python
import hmac
import hashlib
from urllib.parse import parse_qsl

def verify_telegram_init_data(init_data: str, bot_token: str) -> dict:
    parsed = dict(parse_qsl(init_data, keep_blank_values=True))
    hash_check = parsed.pop('hash', None)
    data_check_string = '\n'.join(f"{k}={v}" for k, v in sorted(parsed.items()))
    
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    
    if calculated_hash != hash_check:
        raise ValueError("Invalid Telegram signature")
    return parsed
```

---

## 3. Основные эндпоинты REST API

### Треки и стриминг
- `GET /api/tracks/chart`
  - Возвращает топ-100 популярных треков недели.
- `GET /api/tracks/{track_id}/stream`
  - Поддержка HTTP Range Requests (`206 Partial Content`) для мгновенной перемотки и буферизации.
- `GET /api/tracks/recommendations`
  - Алгоритмический стрим «Моя Волна» на основе истории и лайков пользователя.

### Поиск
- `GET /api/search?q={query}&type=tracks,artists,playlists`
  - Быстрый полнотекстовый поиск (PostgreSQL Full-Text Search или Meilisearch).

### Библиотека пользователя
- `GET /api/library/me` — список сохраненных треков и плейлистов текущего пользователя Telegram.
- `POST /api/library/like/{track_id}` — добавить/убрать лайк (синхронизируется мгновенно).
- `POST /api/library/playlists` — создать пользовательский плейлист.
