import { describe, expect, it } from 'vitest';
import { Flow, initialFlow, interstitialFor, isFreshPlayer, isOpen, playLevel, step, type Cmd, type FlowProgress, type FlowState } from '../../src/domain/flow';

const prog = (stars: Record<number, number> = {}, count = 15): FlowProgress => ({ stars: (l) => stars[l] ?? 0, levelCount: count, passStar: 1 });

function run(p: FlowProgress, cmds: Cmd[], from: FlowState = { ...initialFlow(), screen: 'loading' }): { s: FlowState; fx: string[] } {
  let s = from;
  const fx: string[] = [];
  for (const c of cmds) {
    const r = step(s, c, p);
    s = r.state;
    for (const e of r.effects) fx.push(e.k === 'startLevel' ? `start${e.level}` : e.k);
  }
  return { s, fx };
}

describe('открытие уровней и «Играть»', () => {
  it('первый открыт, дальше — по stars ≥ pass_star предыдущего', () => {
    const p = prog({ 1: 1, 2: 0, 3: 3 });
    expect(isOpen(1, p)).toBe(true);
    expect(isOpen(2, p)).toBe(true);
    expect(isOpen(3, p)).toBe(false);
    expect(isOpen(4, p)).toBe(true);
    expect(isOpen(16, p)).toBe(false);
    expect(isOpen(0, p)).toBe(false);
  });
  it('«Играть» — первый непройденный открытый; пройдено всё — уровень 1 (решено)', () => {
    expect(playLevel(prog())).toBe(1);
    expect(playLevel(prog({ 1: 2, 2: 1 }))).toBe(3);
    const all: Record<number, number> = {};
    for (let i = 1; i <= 15; i++) all[i] = 1;
    expect(playLevel(prog(all))).toBe(1);
  });
  it('пустой профиль — первый запуск', () => {
    expect(isFreshPlayer(prog())).toBe(true);
    expect(isFreshPlayer(prog({ 1: 1 }))).toBe(false);
  });
});

describe('поток экранов', () => {
  it('первый запуск: сразу уровень 1, меню после результата', () => {
    const p = prog();
    const a = run(p, [{ t: 'loaded' }]);
    expect(a.s.screen).toBe('game');
    expect(a.fx).toEqual(['start1']);
    const b = run(prog({ 1: 2 }), [{ t: 'finished', level: 1, stars: 2 }, { t: 'toMenu' }], a.s);
    expect(b.s.screen).toBe('menu');
  });
  it('сейв с прогрессом: загрузка → меню', () => {
    expect(run(prog({ 1: 1 }), [{ t: 'loaded' }]).s.screen).toBe('menu');
  });
  it('меню → «Играть» → результат → «Дальше» → следующий уровень', () => {
    const p = prog({ 1: 1, 2: 1 });
    const r = run(p, [{ t: 'loaded' }, { t: 'play' }, { t: 'finished', level: 3, stars: 2 }], { ...initialFlow(), screen: 'loading' });
    expect(r.s).toMatchObject({ screen: 'result', level: 3 });
    expect(r.fx).toEqual(['start3']);
    // «Дальше» требует пройденного уровня в сейве
    expect(run(p, [{ t: 'next' }], r.s).s.screen).toBe('result');
    const p3 = prog({ 1: 1, 2: 1, 3: 2 });
    const n = run(p3, [{ t: 'next' }], r.s);
    expect(n.s).toMatchObject({ screen: 'game', level: 4 });
    expect(n.fx).toEqual(['start4']);
  });
  it('«Ещё раз» — тот же уровень без нового набора', () => {
    const p = prog({ 1: 1 });
    const r = run(p, [{ t: 'again' }], { screen: 'result', overlay: 'none', level: 1, zoom: null });
    expect(r.s).toMatchObject({ screen: 'game', level: 1 });
    expect(r.fx).toEqual(['restartLevel']);
  });
  it('после ур. 15 «Дальше» → «Все уровни пройдены» → меню', () => {
    const all: Record<number, number> = {};
    for (let i = 1; i <= 15; i++) all[i] = 1;
    const p = prog(all);
    const r = run(p, [{ t: 'next' }, { t: 'toMenu' }], { screen: 'result', overlay: 'none', level: 15, zoom: null });
    expect(r.s.screen).toBe('menu');
    expect(run(p, [{ t: 'next' }], { screen: 'result', overlay: 'none', level: 15, zoom: null }).s.screen).toBe('allDone');
  });
  it('плитка: закрытый уровень не открывается', () => {
    const p = prog({ 1: 1 });
    const menu: FlowState = { screen: 'menu', overlay: 'none', level: 1, zoom: null };
    expect(run(p, [{ t: 'pick', level: 3 }], menu).s.screen).toBe('menu');
    expect(run(p, [{ t: 'pick', level: 2 }], menu).fx).toEqual(['start2']);
  });
  it('пауза: «Заново» и «В меню» через окно согласия; «Назад» возвращает на паузу', () => {
    const p = prog({ 1: 1 });
    const game: FlowState = { screen: 'game', overlay: 'none', level: 2, zoom: null };
    const a = run(p, [{ t: 'pause' }, { t: 'restart' }], game);
    expect(a.s.overlay).toBe('confirm_restart');
    expect(a.fx).toEqual([]);
    expect(run(p, [{ t: 'back' }], a.s).s.overlay).toBe('pause');
    const ok = run(p, [{ t: 'confirm' }], a.s);
    expect(ok.s.overlay).toBe('none');
    expect(ok.fx).toEqual(['restartLevel']);
    const m = run(p, [{ t: 'pause' }, { t: 'toMenuFromPause' }, { t: 'confirm' }], game);
    expect(m.s).toMatchObject({ screen: 'menu', overlay: 'none' });
    expect(m.fx).toEqual(['leaveLevel']);
    expect(run(p, [{ t: 'pause' }, { t: 'resume' }], game).s.overlay).toBe('none');
  });
  it('паузу нельзя открыть вне игры; окна без паузы не открываются', () => {
    const p = prog({ 1: 1 });
    const menu: FlowState = { screen: 'menu', overlay: 'none', level: 1, zoom: null };
    expect(run(p, [{ t: 'pause' }], menu).s.overlay).toBe('none');
    const game: FlowState = { screen: 'game', overlay: 'none', level: 1, zoom: null };
    expect(run(p, [{ t: 'restart' }, { t: 'confirm' }], game).fx).toEqual([]);
  });
  it('«Моя полка»: из меню, издание крупно, закрытие, назад, «Играть»', () => {
    const p = prog({ 1: 1 });
    const menu: FlowState = { screen: 'menu', overlay: 'none', level: 1, zoom: null };
    const a = run(p, [{ t: 'collection' }, { t: 'zoom', id: 'wood_1' }], menu);
    expect(a.s).toMatchObject({ screen: 'collection', overlay: 'zoom', zoom: 'wood_1' });
    // под зумом «Играть» и «назад» не работают
    expect(run(p, [{ t: 'play' }, { t: 'back' }], a.s).s.screen).toBe('collection');
    const b = run(p, [{ t: 'closeZoom' }, { t: 'back' }], a.s);
    expect(b.s).toMatchObject({ screen: 'menu', overlay: 'none', zoom: null });
    expect(run(p, [{ t: 'collection' }, { t: 'play' }], menu).fx).toEqual(['start2']);
  });
  it('Flow: загрузка → первый запуск; нет «loaded» повторно', () => {
    const f = new Flow(prog());
    f.startLoading();
    expect(f.state.screen).toBe('loading');
    expect(f.send({ t: 'loaded' })).toEqual([{ k: 'startLevel', level: 1 }]);
    expect(f.send({ t: 'loaded' })).toEqual([]);
  });
});

describe('места interstitial', () => {
  const p = prog({ 1: 2 });
  const at = (patch: Partial<FlowState>): FlowState => ({ ...initialFlow(), ...patch });
  it('результат: «Дальше», «Ещё раз» и «В меню» — ad_result', () => {
    const r = at({ screen: 'result', level: 1 });
    expect(interstitialFor(r, { t: 'next' }, p)).toBe('ad_result');
    expect(interstitialFor(r, { t: 'again' }, p)).toBe('ad_result');
    expect(interstitialFor(r, { t: 'toMenu' }, p)).toBe('ad_result');
  });
  it('«Дальше» без пройденного уровня ничего не меняет — рекламы нет', () => {
    expect(interstitialFor(at({ screen: 'result', level: 2 }), { t: 'next' }, p)).toBeNull();
  });
  it('подтверждение выхода в меню из паузы — ad_pause_menu; «Заново» и «Назад» — нет', () => {
    expect(interstitialFor(at({ screen: 'game', overlay: 'confirm_menu' }), { t: 'confirm' }, p)).toBe('ad_pause_menu');
    expect(interstitialFor(at({ screen: 'game', overlay: 'confirm_restart' }), { t: 'confirm' }, p)).toBeNull();
    expect(interstitialFor(at({ screen: 'game', overlay: 'confirm_menu' }), { t: 'back' }, p)).toBeNull();
  });
  it('во время игры, паузы, меню и «Все пройдены» рекламы нет', () => {
    for (const s of [at({ screen: 'game' }), at({ screen: 'game', overlay: 'pause' }), at({ screen: 'menu' }), at({ screen: 'collection' }), at({ screen: 'allDone' })]) {
      for (const c of [{ t: 'pause' }, { t: 'resume' }, { t: 'restart' }, { t: 'toMenuFromPause' }, { t: 'play' }, { t: 'toMenu' }, { t: 'collection' }, { t: 'finished', level: 1, stars: 2 }] as Cmd[]) {
        expect(interstitialFor(s, c, p), `${s.screen}/${s.overlay}/${c.t}`).toBeNull();
      }
    }
  });
});
