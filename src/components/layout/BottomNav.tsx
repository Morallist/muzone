import React from 'react';
import { Compass, Search, Library, ShieldCheck } from 'lucide-react';
import { useTelegram } from '../../hooks/useTelegram';
import { telemetry, ADMIN_TELEGRAM_ID } from '../../services/telemetry';

export type TabType = 'feed' | 'search' | 'library' | 'admin';

interface BottomNavProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentTab, onTabChange }) => {
  const { haptic, user } = useTelegram();
  const isAdmin = Number(user?.id) === ADMIN_TELEGRAM_ID || telemetry.isAdmin();

  const tabs: { id: TabType; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'feed', label: 'Обзор', icon: Compass },
    { id: 'search', label: 'Поиск', icon: Search },
    { id: 'library', label: 'Медиатека', icon: Library },
    ...(isAdmin ? [{ id: 'admin' as TabType, label: 'Админ', icon: ShieldCheck }] : []),
  ];

  return (
    <nav
      className="w-full pt-1 px-3 select-none"
      style={{
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 12px)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 12px)',
      }}
    >
      <div className="flex items-center justify-around max-w-md mx-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                haptic.selection();
                onTabChange(tab.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-0.5 px-3 rounded-2xl transition-all duration-200 active:scale-90 ${
                isActive
                  ? 'text-cyan-400'
                  : 'text-white/40 hover:text-white/70'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? 'scale-110 drop-shadow-[0_0_8px_rgba(34,211,238,0.6)]' : ''
                  }`}
                />
              </div>
              <span
                className={`text-[10px] tracking-tight transition-colors duration-200 ${
                  isActive ? 'font-bold text-white' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
              {isActive && (
                <span className="w-1 h-1 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,1)] animate-in fade-in zoom-in duration-200" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

