import { PresenceStatus } from '../types/messenger';

export interface RetroEmoticon {
  code: string;
  label: string;
  glyph: string;
}

export const RETRO_EMOTICONS: RetroEmoticon[] = [
  { code: ':)', label: 'Zâmbet', glyph: '😊' },
  { code: ':(', label: 'Trist', glyph: '😞' },
  { code: ';)', label: 'Cu ochiul', glyph: '😉' },
  { code: ':D', label: 'Râs larg', glyph: '😄' },
  { code: ':P', label: 'Scoate limba', glyph: '😛' },
  { code: 'B-)', label: 'Cool', glyph: '😎' },
  { code: ':-*', label: 'Pupic', glyph: '😘' },
  { code: 'O:-)', label: 'Îngeraș', glyph: '😇' },
  { code: '>:)', label: 'Poznaș', glyph: '😈' },
  { code: '=D>', label: 'Aplauze', glyph: '👏' },
  { code: ':((', label: 'Plânge', glyph: '😭' },
  { code: ':))', label: 'Râde în hohote', glyph: '😂' },
  { code: ':-O', label: 'Surprins', glyph: '😮' },
  { code: ':-S', label: 'Îngrijorat', glyph: '😬' },
  { code: '8-|', label: 'Nerd / Ochelari', glyph: '🤓' },
  { code: '^:)^', label: 'Salut / Respect', glyph: '🙏' },
  { code: '<:-P', label: 'Petrecere', glyph: '🥳' },
  { code: ':-bd', label: 'Super!', glyph: '👍' },
];

export const AVATAR_OPTIONS: { id: string; label: string; src: string }[] = [
  {
    id: 'smiley',
    label: 'Căști Retro',
    src: '/src/assets/images/avatar_retro_smiley_1797095095153.jpg',
  },
  {
    id: 'cool',
    label: 'Ochelari Cool',
    src: '/src/assets/images/avatar_retro_cool_1797095095117.jpg',
  },
  {
    id: 'coffee',
    label: 'PC & Cafea',
    src: '/src/assets/images/avatar_retro_coffee_1797095095677.jpg',
  },
  {
    id: 'star',
    label: 'Stea Y!',
    src: '/src/assets/images/avatar_retro_star_1797095095985.jpg',
  },
];

export const DESKTOP_WALLPAPER = '/src/assets/images/retro_desktop_wallpaper_1797095094854.jpg';

export function getAvatarSrc(avatarId?: string): string {
  const found = AVATAR_OPTIONS.find((item) => item.id === avatarId);
  return found ? found.src : AVATAR_OPTIONS[0].src;
}

export const PRESENCE_META: Record<
  PresenceStatus,
  { label: string; badgeText: string; colorClass: string; iconGlyph: string }
> = {
  available: {
    label: 'Disponibil',
    badgeText: 'Online',
    colorClass: 'bg-emerald-600 text-white',
    iconGlyph: '😊',
  },
  brb: {
    label: 'Revin imediat',
    badgeText: 'Revin imediat',
    colorClass: 'bg-amber-500 text-slate-950',
    iconGlyph: '☕',
  },
  busy: {
    label: 'Ocupat',
    badgeText: 'Ocupat',
    colorClass: 'bg-rose-600 text-white',
    iconGlyph: '⛔',
  },
  phone: {
    label: 'La telefon',
    badgeText: 'La telefon',
    colorClass: 'bg-indigo-600 text-white',
    iconGlyph: '📞',
  },
  invisible: {
    label: 'Invizibil',
    badgeText: 'Invizibil',
    colorClass: 'bg-slate-600 text-white',
    iconGlyph: '👻',
  },
  offline: {
    label: 'Offline',
    badgeText: 'Offline',
    colorClass: 'bg-slate-400 text-white',
    iconGlyph: '😴',
  },
};

export const CUSTOM_STATUS_PRESETS: { emoji: string; text: string }[] = [
  { emoji: '🎧', text: 'Ascult muzică clasică 2006' },
  { emoji: '☕', text: 'Pauză de cafea, revin imediat' },
  { emoji: '💻', text: 'Lucrez la proiect — dă un BUZZ dacă e urgent!' },
  { emoji: '📞', text: 'Disponibil pentru apel vocal sau video' },
  { emoji: '🖥️', text: 'Gata pentru partajare ecran' },
];

export function renderEmoticonsInText(text: string): string {
  let out = text;
  const sorted = [...RETRO_EMOTICONS].sort((a, b) => b.code.length - a.code.length);
  for (const em of sorted) {
    out = out.split(em.code).join(em.glyph);
  }
  return out;
}

export function formatConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
