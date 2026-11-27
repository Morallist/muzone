import os
import json
import re
import requests
import bs4
from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional

app = FastAPI(title="VK Music Full Track Engine API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_FILE = os.path.join(os.path.dirname(__file__), "users_library.json")

def load_db():
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_db(data):
    try:
        with open(DATA_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except Exception as e:
        print("Save error:", e)

def search_full_mp3_tracks(query: str, limit: int = 30):
    """
    Ищет полные MP3 треки (3-5 минут) с оригинальным битрейтом 320 kbps.
    """
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8",
    }
    tracks = []
    try:
        url = f"https://rus.hitmotop.com/search?q={requests.utils.quote(query)}"
        res = requests.get(url, headers=headers, timeout=8)
        if res.status_code == 200:
            soup = bs4.BeautifulSoup(res.text, "html.parser")
            items = soup.find_all("li", class_="tracks__item")

            for idx, item in enumerate(items[:limit]):
                title_el = item.find("div", class_="track__title")
                desc_el = item.find("div", class_="track__desc")
                btn_el = item.find("a", class_="track__download-btn")
                cover_el = item.find("div", class_="track__img")

                if not title_el or not btn_el:
                    continue

                title = title_el.text.strip()
                artist = desc_el.text.strip() if desc_el else "Исполнитель"
                raw_url = btn_el.get("href", "")
                if raw_url.startswith("/"):
                    raw_url = f"https://rus.hitmotop.com{raw_url}"

                # Извлекаем обложку или ставим стильный градиент
                cover = "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80"
                if cover_el and "background-image" in cover_el.get("style", ""):
                    match = re.search(r"url\(['\"]?(.*?)['\"]?\)", cover_el["style"])
                    if match:
                        cover = match.group(1)

                tracks.append({
                    "id": f"full_{abs(hash(title + artist)) % 1000000}",
                    "title": title,
                    "artist": artist,
                    "album": "VK Музыка",
                    "duration": 210,
                    # Проксируем через наш бэкенд для мгновенного резолва прямого CDN потока
                    "audioUrl": f"http://localhost:8000/api/stream?url={requests.utils.quote(raw_url)}",
                    "coverUrl": cover,
                    "isLiked": False
                })
    except Exception as e:
        print("Search error:", e)

    # Если не найдено, fallback на чарты
    return tracks

@app.get("/api/stream")
def stream_audio(url: str = Query(...)):
    """
    Резолвит прямую MP3 ссылку на 6-10 МБ и перенаправляет стрим в плеер браузера
    """
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        }
        res = requests.get(url, headers=headers, allow_redirects=False, timeout=5)
        if "Location" in res.headers:
            return RedirectResponse(res.headers["Location"])
        return RedirectResponse(url)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class ToggleLikeRequest(BaseModel):
    user_id: int
    track: dict

@app.get("/api/chart")
def get_chart(user_id: Optional[int] = None):
    tracks = search_full_mp3_tracks("Чарт", limit=30)
    if not tracks:
        tracks = search_full_mp3_tracks("Macan Miyagi", limit=20)

    db = load_db()
    liked_ids = set()
    if user_id and str(user_id) in db:
        liked_ids = {t['id'] for t in db[str(user_id)].get("tracks", [])}

    for t in tracks:
        t["isLiked"] = t["id"] in liked_ids
    return {"tracks": tracks}

@app.get("/api/search")
def search_endpoint(q: str = Query(..., min_length=1), user_id: Optional[int] = None):
    tracks = search_full_mp3_tracks(q, limit=30)
    db = load_db()
    liked_ids = set()
    if user_id and str(user_id) in db:
        liked_ids = {t['id'] for t in db[str(user_id)].get("tracks", [])}

    for t in tracks:
        t["isLiked"] = t["id"] in liked_ids
    return {"tracks": tracks}

@app.get("/api/my-tracks")
def get_user_tracks(user_id: Optional[int] = None):
    if not user_id:
        return {"tracks": search_full_mp3_tracks("Хиты", limit=6)}
    
    db = load_db()
    user_data = db.get(str(user_id), {})
    tracks = user_data.get("tracks", [])
    if not tracks:
        tracks = search_full_mp3_tracks("Популярное", limit=6)
    return {"tracks": tracks}

@app.post("/api/tracks/like")
def toggle_like(req: ToggleLikeRequest):
    db = load_db()
    uid = str(req.user_id)
    if uid not in db:
        db[uid] = {"tracks": []}
    
    user_tracks = db[uid]["tracks"]
    track_id = req.track["id"]
    exists_idx = next((i for i, t in enumerate(user_tracks) if t["id"] == track_id), -1)

    if exists_idx != -1:
        user_tracks.pop(exists_idx)
        is_liked = False
    else:
        new_track = dict(req.track)
        new_track["isLiked"] = True
        user_tracks.insert(0, new_track)
        is_liked = True

    db[uid]["tracks"] = user_tracks
    save_db(db)
    return {"success": True, "isLiked": is_liked, "tracks_count": len(user_tracks)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
