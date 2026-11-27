import { Track, Playlist } from '../types/music';

const makeSvgCover = (c1: string, c2: string, label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="200" cy="200" r="110" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="6"/><circle cx="200" cy="200" r="32" fill="rgba(255,255,255,0.22)"/><text x="200" y="355" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="800" font-size="26" opacity="0.9">${label}</text></svg>`
  )}`;

export const MOCK_TRACKS: Track[] = [];

export const MOCK_PLAYLISTS: Playlist[] = [
  {
    id: 'p1',
    title: 'Топ Чарты: Без цензуры',
    description: 'Самые горячие треки и хиты без купюр',
    coverUrl: makeSvgCover('#00c6ff', '#0052d4', 'TOP CHART'),
    query: 'MACAN Miyagi ANNA ASTI',
    queries: ['MACAN', 'Miyagi Эндшпиль', 'ANNA ASTI', 'ICEGERGERT', 'Егор Крид', 'Xcho', 'Jakone', 'By Индия'],
    tracksCount: 50,
    author: 'MuzOne Hot',
  },
  {
    id: 'p2',
    title: 'Кальянный Рэп & Дым',
    description: 'Атмосферный вайб, кальянный саунд и лирика',
    coverUrl: makeSvgCover('#7f00ff', '#190a36', 'HOOKAH RAP'),
    query: 'Miyagi Macan HammAli',
    queries: ['Miyagi', 'MACAN', 'Xcho', 'Гио Пика', 'Баста', 'HammAli Navai', 'Janaga', 'JONY'],
    tracksCount: 45,
    author: 'MuzOne Chill',
  },
  {
    id: 'p3',
    title: 'Фонк & Дрифт 18+',
    description: 'Жёсткий бас и адреналин для ночных поездок',
    coverUrl: makeSvgCover('#ff0844', '#1a000d', 'PHONK 18+'),
    query: 'Phonk drift bass 18+',
    queries: ['DVRST phonk', 'Kordhell phonk', 'Ghostface Playa', 'Drift Phonk bass', 'Brazilian Phonk', 'Slowed Phonk', 'SXMPRA'],
    tracksCount: 40,
    author: 'MuzOne Drive',
  },
  {
    id: 'p4',
    title: 'Underground Рэп 18+',
    description: 'Настоящий уличный рэп без цензуры',
    coverUrl: makeSvgCover('#f7971e', '#2b1200', 'UNDERGROUND'),
    query: 'Русский рэп андеграунд 18+',
    queries: ['Скриптонит', 'Big Baby Tape', 'OG Buda', 'Friendly Thug', 'Saluki', 'Платина', 'Mayot', 'Кровосток', 'Хаски', 'Boulevard Depo'],
    tracksCount: 35,
    author: 'MuzOne Raw',
  },
  {
    id: 'p5',
    title: 'Клубный Deep House',
    description: 'Сочный глубокий звук и танцевальный ритм',
    coverUrl: makeSvgCover('#00b09b', '#093028', 'DEEP HOUSE'),
    query: 'Deep House vocal club',
    queries: ['Deep House', 'Filatov Karas', 'Nu Disco club remix', 'Slap House vocal', 'Selected House', 'KREAM'],
    tracksCount: 50,
    author: 'MuzOne Club',
  },
  {
    id: 'p6',
    title: 'Рок & Бунт',
    description: 'Гитарный драйв и проверенная классика',
    coverUrl: makeSvgCover('#eb3349', '#240b36', 'ROCK HITS'),
    query: 'Король и Шут Три дня дождя',
    queries: ['Король и Шут', 'Три дня дождя', 'Порнофильмы', 'Кино', 'Нервы', 'Мукка', 'Полматери', 'Северный Флот', 'Louna'],
    tracksCount: 30,
    author: 'MuzOne Rock',
  },
];
