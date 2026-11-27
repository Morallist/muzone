import os
import requests
import json
import time

BOT_TOKEN = "8894998856:AAH1eJoYAKsNiankQ3Ha5hLZq88Spi4Sq_w"
WEB_APP_URL = "https://vk-music-tma.vercel.app"
API_URL = f"https://api.telegram.org/bot{BOT_TOKEN}"

def run_bot():
    print(f"Бот VK Музыка запущен с Web App: {WEB_APP_URL}")
    offset = 0
    while True:
        try:
            res = requests.get(f"{API_URL}/getUpdates", params={"offset": offset, "timeout": 20}, timeout=25)
            data = res.json()
            if not data.get("ok"):
                time.sleep(1)
                continue

            for update in data.get("result", []):
                offset = update["update_id"] + 1
                message = update.get("message")
                if not message:
                    continue

                chat_id = message["chat"]["id"]
                text = message.get("text", "")

                if text.startswith("/start"):
                    welcome_text = (
                        "👋 <b>Добро пожаловать в VK Музыку!</b>\n\n"
                        "🎧 Слушайте любые треки, официальные чарты и новинки прямо внутри Telegram без ограничений.\n\n"
                        "Нажмите кнопку ниже, чтобы открыть плеер:"
                    )
                    reply_markup = {
                        "inline_keyboard": [
                            [
                                {
                                    "text": "▶️ Открыть VK Музыку",
                                    "web_app": {"url": WEB_APP_URL}
                                }
                            ]
                        ]
                    }
                    requests.post(f"{API_URL}/sendMessage", json={
                        "chat_id": chat_id,
                        "text": welcome_text,
                        "parse_mode": "HTML",
                        "reply_markup": reply_markup
                    })
        except Exception as e:
            time.sleep(2)

if __name__ == "__main__":
    run_bot()
