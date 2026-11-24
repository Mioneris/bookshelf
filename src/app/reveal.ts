// Показ выпавшего издания «Крупно» (R-33): когда открыт и как закрывается. Чистые функции, без three и DOM.

export interface RevealCtx {
  screen: string;
  overlay: string;
  /** панель результата на экране (звёзды показаны) */
  resultOpen: boolean;
  /** фаза блока редкого: 'revealed' после «Открыть» */
  phase: string;
  /** выпавшее издание; null — «Не выпало» */
  edition: string | null;
}

/** «Крупно» открыто: флаг поднят «Открыть» / двойным шансом, экран результата без окон, издание выпало. «Не выпало» затемнения не даёт. */
export function revealActive(flag: boolean, c: RevealCtx): boolean {
  return flag && c.screen === 'result' && c.overlay === 'none' && c.resultOpen && c.phase === 'revealed' && c.edition !== null;
}

/** Нажатие `id` при открытом/закрытом показе: касание в любом месте (зона reveal_close) закрывает, иначе флаг не меняется. */
export function revealTap(open: boolean, id: string, flag: boolean): boolean {
  return open && id === 'reveal_close' ? false : flag;
}
