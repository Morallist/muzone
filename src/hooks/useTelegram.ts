import { useEffect, useState, useRef } from 'react';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

const USER_CACHE_KEY = 'muzone_tg_user_cache_v1';
const DEFAULT_OWNER_ID = 6745727305;

export function resolveTelegramUser(): TelegramUser {
  // 1. Кэшированный профиль пользователя из localStorage
  try {
    const cached = localStorage.getItem(USER_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.id) {
        return parsed;
      }
    }
  } catch {}

  // 2. Постоянный автономный профиль владельца по умолчанию (работает сразу в Safari / Chrome / Android APK без авторизации)
  const defaultUser: TelegramUser = {
    id: DEFAULT_OWNER_ID,
    first_name: 'Слушатель',
    username: 'muzone',
  };
  try {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify(defaultUser));
  } catch {}
  return defaultUser;
}

export const useTelegram = () => {
  const [isReady, setIsReady] = useState(true);
  const [resolvedUser] = useState<TelegramUser>(() => resolveTelegramUser());

  useEffect(() => {
    try {
      document.documentElement.style.removeProperty('--app-viewport-height');
    } catch {}
    setIsReady(true);
  }, []);

  const activeBackCallbackRef = useRef<(() => void) | null>(null);

  const showBackButton = (onClick: () => void) => {
    activeBackCallbackRef.current = onClick;
  };

  const hideBackButton = (_onClick?: () => void) => {
    activeBackCallbackRef.current = null;
  };

  const triggerVibration = (ms: number) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {}
  };

  const haptic = {
    light: () => triggerVibration(8),
    medium: () => triggerVibration(15),
    heavy: () => triggerVibration(25),
    selection: () => triggerVibration(5),
    success: () => triggerVibration(20),
  };

  return {
    tg: undefined,
    user: resolvedUser,
    colorScheme: 'dark' as const,
    haptic,
    isReady,
    showBackButton,
    hideBackButton,
  };
};
