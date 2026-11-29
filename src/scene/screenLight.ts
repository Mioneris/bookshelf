import type { ScreenMode } from './stage';

/** Запись экрана в style.json → render3d.ui.screens; hemisphere и env — необязательные ключи R-19. */
export interface ScreenLightEntry {
  light?: number;
  beam?: number;
  bloom?: number;
  lamp?: boolean;
  hemisphere?: number;
  env?: number;
}

export interface ScreenMul {
  light: number;
  beam: number;
  bloom: number;
  hemisphere: number;
  env: number;
  lamp: boolean;
}

/**
 * Рисуются ли ящик и куча в нём на экране (R-32): в игре и на паузе — да; на результате — нет (рамка ящика
 * не лезет под панель), стеллаж и его боковины остаются; в меню, «Моей полке» и загрузке стеллажа и ящика нет вовсе.
 */
export function trayDrawn(mode: ScreenMode): boolean {
  return mode === 'game' || mode === 'pause';
}

/**
 * Множители света экрана. Нет записи или ключа — 1 (рендер не меняется).
 * Пауза и окна согласия без своей записи берут запись результата, bloom выключен, лампа остаётся (запасное поведение; запись pause есть в style.json с v11).
 */
export function resolveScreenLight(screens: Record<string, ScreenLightEntry>, mode: ScreenMode): ScreenMul {
  const e: ScreenLightEntry | undefined = mode === 'menu' ? screens['menu'] : mode === 'result' ? screens['result'] : mode === 'pause' ? (screens['pause'] ?? { ...screens['result'], bloom: 0, lamp: true }) : undefined;
  return { light: e?.light ?? 1, beam: e?.beam ?? 1, bloom: e?.bloom ?? 1, hemisphere: e?.hemisphere ?? 1, env: e?.env ?? 1, lamp: e?.lamp !== false };
}

/** Свет светлой темы (R-44 п. 3, v23): env_k и bloom_threshold читаются только на экране игры; на паузе, результате и в меню — база. */
export function resolveThemeLight(theme: { env_k?: number; bloom_threshold?: number }, mode: ScreenMode, baseThreshold: number): { envK: number; bloomThreshold: number } {
  return mode === 'game' ? { envK: theme.env_k ?? 1, bloomThreshold: theme.bloom_threshold ?? baseThreshold } : { envK: 1, bloomThreshold: baseThreshold };
}
