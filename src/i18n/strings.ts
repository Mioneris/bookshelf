import en from '../../locales/en.json';
import ru from '../../locales/ru.json';

export type Lang = 'en' | 'ru';
const tables: Record<Lang, Record<string, string>> = { en, ru };

let current: Lang = 'en';
/** Язык: запасной — EN. Источник в Ф2б — PlatformPort; сейчас dev-переключатель. */
export function setLang(l: Lang): void {
  current = l;
}
export const getLang = (): Lang => current;
export function t(key: string): string {
  return tables[current][key] ?? tables.en[key] ?? key;
}
