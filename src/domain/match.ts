// Партия: чистый слой состояния уровня (без three, Rapier, DOM). Правила — spec «Как книга ложится на полку»,
// «Начало уровня и встряска», «Конец уровня». Числа — из DomainConfig / LevelCfg.
import { neatShelf, referenceShelf, hintSlots } from './arrange';
import type { HintSlot } from './arrange';
import { fitsTier } from './capacity';
import { genSet } from './genSet';
import { armHint, grabWithHint, hintAfterReshake } from './hintGrab';
import type { HintGrabState } from './hintGrab';
import type { GenSet } from './genSet';
import { evalLevel, isPassed } from './score';
import type { LevelEval } from './score';
import type { DomainConfig, Item, LevelCfg, Shelf } from './types';
import { isTrinket } from './types';

const EPS = 1e-9;

export type Phase = 'ready' | 'shaking' | 'falling' | 'sorting' | 'finished';
export type Origin = { kind: 'tray' } | { kind: 'shelf'; tier: number; index: number };
export type DropResult =
  | { kind: 'placed'; tier: number; index: number }
  | { kind: 'rejected' }
  | { kind: 'tray' };
export type DoneResult =
  | { kind: 'blocked' }
  | { kind: 'almost'; stars: 0; missing: string[] }
  | { kind: 'finished'; stars: number; passed: boolean; newBest: boolean };

export interface MatchData {
  domain: DomainConfig;
  levels: LevelCfg[];
}

export class Match {
  private readonly data: MatchData;
  private cfg!: LevelCfg;
  private byId = new Map<number, Item>();
  private snapshot: number[] | null = null;

  level = 0;
  setSeed = 0;
  orderSeed = 0;
  phase: Phase = 'ready';
  set!: GenSet;
  shelf: Shelf = [];
  trayIds: number[] = [];
  hand: number | null = null;
  handOrigin: Origin | null = null;
  shakesUsed = false;
  reshakeUsed = false;
  hintUsed = false;
  hintShown = false;
  /** заряды подсказки при захвате (после награды); null — подсказка не взята */
  private hintGrabState: HintGrabState | null = null;
  private grabMark: HintSlot | null = null;
  stars = 0;
  best: Record<number, number> = {};

  constructor(data: MatchData) {
    this.data = data;
    this.startLevel(data.levels[0]!.id, 1, 1);
  }

  item(id: number): Item {
    const it = this.byId.get(id);
    if (!it) throw new Error(`Match: нет предмета ${id}`);
    return it;
  }
  allItems(): Item[] {
    return [...this.set.books, ...this.set.trinkets];
  }

  private emptyShelf(): Shelf {
    return Array.from({ length: this.cfg.tiers }, () => []);
  }
  private loadSet(setSeed: number): void {
    this.setSeed = setSeed;
    this.set = genSet(this.cfg, setSeed, this.data.domain);
    this.byId = new Map(this.allItems().map((it) => [it.id, it]));
  }
  private allToTray(): void {
    this.shelf = this.emptyShelf();
    this.trayIds = this.allItems().map((it) => it.id);
    this.hand = null;
    this.handOrigin = null;
    this.snapshot = null;
  }

  startLevel(level: number, setSeed: number, orderSeed: number): void {
    const cfg = this.data.levels.find((l) => l.id === level);
    if (!cfg) return;
    this.cfg = cfg;
    this.level = level;
    this.orderSeed = orderSeed;
    this.loadSet(setSeed);
    this.phase = 'ready';
    this.shelf = neatShelf(this.set, cfg.tiers, this.data.domain);
    this.trayIds = [];
    this.hand = null;
    this.handOrigin = null;
    this.snapshot = null;
    this.shakesUsed = false;
    this.reshakeUsed = false;
    this.hintUsed = false;
    this.hintShown = false;
    this.hintGrabState = null;
    this.grabMark = null;
    this.stars = 0;
  }

  shake(): boolean {
    if (this.phase !== 'ready' || this.shakesUsed) return false;
    this.shakesUsed = true;
    this.allToTray();
    this.phase = 'shaking';
    return true;
  }
  released(): void {
    if (this.phase === 'shaking') this.phase = 'falling';
  }
  settled(): void {
    if (this.phase !== 'falling') return;
    this.snapshot = this.trayIds.slice();
    this.phase = 'sorting';
  }

  grab(id: number): boolean {
    if (this.phase !== 'sorting' || this.hand !== null) return false;
    const ti = this.trayIds.indexOf(id);
    if (ti >= 0) {
      this.trayIds.splice(ti, 1);
      this.hand = id;
      this.handOrigin = { kind: 'tray' };
      this.markGrab(id);
      return true;
    }
    for (let t = 0; t < this.shelf.length; t++) {
      const i = this.shelf[t]!.findIndex((it) => it.id === id);
      if (i >= 0) {
        this.shelf[t]!.splice(i, 1);
        this.hand = id;
        this.handOrigin = { kind: 'shelf', tier: t, index: i };
        this.markGrab(id);
        return true;
      }
    }
    return false;
  }

  /** Вернуть предмет из руки туда, откуда взят. */
  private giveBack(): void {
    if (this.hand === null) return;
    const it = this.item(this.hand);
    const o = this.handOrigin;
    if (o && o.kind === 'shelf' && this.shelf[o.tier]) {
      const row = this.shelf[o.tier]!;
      row.splice(Math.min(o.index, row.length), 0, it);
    } else {
      this.trayIds.push(it.id);
    }
    this.hand = null;
    this.handOrigin = null;
  }

  drop(tier: number | null, x: number): DropResult {
    if (this.phase !== 'sorting' || this.hand === null) return { kind: 'rejected' };
    const it = this.item(this.hand);
    if (tier === null || !Number.isInteger(tier) || tier < 0 || tier >= this.shelf.length) {
      this.trayIds.push(it.id);
      this.hand = null;
      this.handOrigin = null;
      return { kind: 'tray' };
    }
    const row = this.shelf[tier]!;
    if (!fitsTier(row, it.w, this.data.domain)) {
      this.giveBack();
      return { kind: 'rejected' };
    }
    const cap = this.data.domain.geometry.tier_cap_u;
    let index = 0;
    let used = 0;
    for (const o of row) {
      if (-cap / 2 + used + o.w / 2 < x - EPS) index++;
      used += o.w;
    }
    row.splice(index, 0, it);
    this.hand = null;
    this.handOrigin = null;
    return { kind: 'placed', tier, index };
  }

  cancel(): void {
    if (this.phase === 'sorting') this.giveBack();
  }

  slots(): Map<number, { tier: number; x: number }> {
    const cap = this.data.domain.geometry.tier_cap_u;
    const m = new Map<number, { tier: number; x: number }>();
    this.shelf.forEach((row, tier) => {
      let used = 0;
      for (const it of row) {
        m.set(it.id, { tier, x: -cap / 2 + used + it.w / 2 });
        used += it.w;
      }
    });
    return m;
  }

  evaluate(): LevelEval {
    return evalLevel(this.cfg, this.shelf, this.data.domain);
  }

  canDone(): boolean {
    return this.phase === 'sorting' && this.trayIds.every((id) => isTrinket(this.item(id)));
  }

  done(): DoneResult {
    if (!this.canDone() || this.hand !== null) return { kind: 'blocked' };
    const ev = this.evaluate();
    if (ev.stars === 0) {
      const first = this.cfg.stars[0] ?? {};
      const missing = Object.entries(first)
        .filter(([k, v]) => !(ev.scores[k] !== undefined && ev.scores[k]! >= v - EPS))
        .map(([k]) => k);
      return { kind: 'almost', stars: 0, missing };
    }
    const prev = this.best[this.level] ?? 0;
    const newBest = ev.stars > prev;
    if (newBest) this.best[this.level] = ev.stars;
    this.stars = ev.stars;
    this.phase = 'finished';
    return { kind: 'finished', stars: ev.stars, passed: isPassed(ev.stars, this.data.domain), newBest };
  }

  /** Награда «подсказка»: выдаёт `hint.charges` зарядов. Слоты не показываются — метку получают следующие взятые книги (`hintMark`). */
  hint(): boolean {
    if (this.phase !== 'sorting' || this.hintUsed) return false;
    this.hintUsed = true;
    this.hintShown = true;
    this.hintGrabState = armHint(this.data.domain.hint.charges);
    return true;
  }

  /** Метка слота для книги в руке (null — книга в руке без метки, руки нет или подсказка не взята). */
  hintMark(): HintSlot | null {
    return this.hand !== null ? this.grabMark : null;
  }

  /** Сколько книг ещё получат метку (0 — подсказка не взята или заряды вышли). */
  hintChargesLeft(): number {
    return this.hintGrabState?.left ?? 0;
  }

  private markGrab(id: number): void {
    this.grabMark = null;
    if (!this.hintGrabState) return;
    const ref = referenceShelf(this.cfg, this.set.books, this.data.domain, this.setSeed);
    const slot = hintSlots(ref, new Set([id]), 1)[0] ?? null;
    const r = grabWithHint(this.hintGrabState, id, slot);
    this.hintGrabState = r.state;
    this.grabMark = r.mark;
  }

  /** Обучение ур. 1: следующие слоты по порядку эталона, бесплатно, без расхода подсказки. */
  tutorialHints(count: number): HintSlot[] {
    if (this.phase !== 'sorting') return [];
    const ref = referenceShelf(this.cfg, this.set.books, this.data.domain, this.setSeed);
    return hintSlots(ref, new Set(this.trayIds), count);
  }

  reshake(newSetSeed: number): boolean {
    if (this.phase !== 'sorting' || this.reshakeUsed) return false;
    this.reshakeUsed = true;
    this.loadSet(newSetSeed);
    this.allToTray();
    this.hintShown = false; // hintUsed остаётся: одна подсказка за попытку; оставшиеся заряды сохраняются, метки забыты
    if (this.hintGrabState) this.hintGrabState = hintAfterReshake(this.hintGrabState);
    this.grabMark = null;
    this.phase = 'shaking';
    return true;
  }

  again(): void {
    if ((this.phase !== 'sorting' && this.phase !== 'finished') || !this.snapshot) return;
    this.shelf = this.emptyShelf();
    this.trayIds = this.snapshot.slice();
    this.hand = null;
    this.handOrigin = null;
    this.phase = 'sorting';
    this.stars = 0;
    this.hintUsed = false;
    this.hintShown = false;
    this.hintGrabState = null;
    this.grabMark = null;
    this.reshakeUsed = false;
  }

  canNext(): boolean {
    return this.phase === 'finished' && isPassed(this.stars, this.data.domain);
  }

  next(setSeed: number, orderSeed: number): boolean {
    if (!this.canNext()) return false;
    // после последнего уровня «Дальше» нет: экран «Все уровни пройдены» ведёт оболочка (flow.ts, допущение 33)
    const n = this.level + 1;
    if (!this.data.levels.some((l) => l.id === n)) return false;
    this.startLevel(n, setSeed, orderSeed);
    return true;
  }
}
