import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import styleJson from '../../assets/style.json';
import { SlideFlow, inputOpenMs, slideStartMs, type SlideRules } from '../../src/app/slideFlow';

const slide = (styleJson.geometry.layouts.landscape as unknown as { slide: { forward_ms: number; reverse_ms: number } }).slide;
const FALL = config.shake.fall_ms;
const RULES: SlideRules = { trigger: config.tray.slide.trigger, delay_ms: config.tray.slide.delay_ms, fall_ms: FALL };
const mk = (r: Partial<SlideRules> = {}): SlideFlow => new SlideFlow({ ...RULES, ...r }, slide);
/** кадры по 16 мс до заданного времени от начала вызова; возвращает, был ли сигнал начала встряски */
function run(f: SlideFlow, ms: number, landscape = true, settled = false, step = 10): boolean {
  let began = false;
  for (let t = 0; t < ms - 1e-9; t += step) began = f.tick(Math.min(step, ms - t), landscape, settled) || began;
  return began;
}

describe('данные переезда', () => {
  it('config.json v6: старт в shake.fall_ms без задержки; 700 / 450 мс', () => {
    expect(config.tray.slide).toEqual({ trigger: 'fall_ms', delay_ms: 0 });
    expect(FALL).toBe(1800);
    expect(slide.forward_ms).toBe(700);
    expect(slide.reverse_ms).toBe(450);
  });
});

describe('старт и ввод (чистые функции)', () => {
  it('fall_ms: старт 1,8 с, ввод 2,5 с в ландшафте и 1,8 с в портрете', () => {
    const r: SlideRules = { trigger: 'fall_ms', delay_ms: 0, fall_ms: 1800 };
    expect(slideStartMs(r, null)).toBe(1800);
    expect(slideStartMs(r, 900)).toBe(1800);
    expect(inputOpenMs(r, 700, true, null)).toBe(2500);
    expect(inputOpenMs(r, 700, false, null)).toBe(1800);
  });
  it('fall_ms с задержкой', () => {
    expect(slideStartMs({ trigger: 'fall_ms', delay_ms: 100, fall_ms: 1800 }, null)).toBe(1900);
  });
  it('sleep: старт после сна, ввод — не раньше fall_ms', () => {
    const r: SlideRules = { trigger: 'sleep', delay_ms: 250, fall_ms: 1800 };
    expect(slideStartMs(r, null)).toBeNull();
    expect(slideStartMs(r, 3000)).toBe(3250);
    expect(inputOpenMs(r, 700, true, 3000)).toBe(3950);
    expect(inputOpenMs(r, 700, true, 500)).toBe(1800); // сон раньше fall_ms: 500 + 250 + 700 = 1450 < 1800
    expect(inputOpenMs(r, 700, true, null)).toBeNull();
  });
});

describe('ход: встряска → переезд вперёд', () => {
  it('открытый уровень — «работа», ввод открыт, переезда нет', () => {
    const f = mk();
    expect(f.t).toBe(1);
    expect(f.moving).toBe(false);
    expect(f.inputOpen(true)).toBe(true);
  });
  it('«Встряхнуть» → обратно 450 мс → встряска; потом в 1,8 с вперёд 700 мс; ввод в 2,5 с', () => {
    const f = mk();
    expect(f.requestShake(true)).toBe('deferred');
    expect(f.reversing).toBe(true);
    expect(f.requestShake(true)).toBe('ignored'); // повторное нажатие
    expect(run(f, 440)).toBe(false);
    expect(f.reversing).toBe(true);
    expect(f.t).toBeGreaterThan(0);
    expect(run(f, 10)).toBe(true); // 450 мс: встряска началась
    expect(f.t).toBe(0);
    expect(f.reversing).toBe(false);
    // 0 … 1790 мс встряски: ящик стоит
    run(f, FALL - 10);
    expect(f.moving).toBe(false);
    expect(f.t).toBe(0);
    expect(f.inputOpen(true)).toBe(false);
    run(f, 20); // 1,8 с: переезд начался
    expect(f.direction).toBe('forward');
    expect(f.t).toBeGreaterThan(0);
    expect(f.inputOpen(true)).toBe(false);
    run(f, 670); // 2,49 с
    expect(f.inputOpen(true)).toBe(false);
    run(f, 20); // 2,5 с
    expect(f.t).toBe(1);
    expect(f.inputOpen(true)).toBe(true);
  });
  it('в портрете: без обратного переезда, ввод всегда по часам', () => {
    const f = mk();
    expect(f.requestShake(false)).toBe('now');
    run(f, 3000, false);
    expect(f.moving).toBe(false);
    expect(f.inputOpen(false)).toBe(true);
  });
  it('trigger = sleep: переезд после сна + delay_ms', () => {
    const f = mk({ trigger: 'sleep', delay_ms: 250 });
    f.requestShake(true);
    run(f, 450);
    run(f, 1000); // кучи ещё не спит
    expect(f.t).toBe(0);
    run(f, 10, true, true); // уснула на 1010 мс
    run(f, 200, true, true);
    expect(f.moving).toBe(false); // 1210 < 1010 + 250
    run(f, 60, true, true);
    expect(f.direction).toBe('forward');
    run(f, 700, true, true);
    expect(f.inputOpen(true)).toBe(true);
  });
  it('встряска кончилась: следующая — снова через обратный переезд', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 450 + 2600);
    f.endShake(true);
    expect(f.busy).toBe(false);
    expect(f.requestShake(true)).toBe('deferred');
  });
  it('пауза (кадры по 0 мс) переезд не двигает', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 200);
    const t = f.t;
    for (let i = 0; i < 100; i++) f.tick(0, true, false);
    expect(f.t).toBe(t);
  });
  it('«Ещё раз», «Заново», открытие уровня: сразу «работа» без переезда', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 450 + 300);
    f.reset();
    expect(f.t).toBe(1);
    expect(f.moving).toBe(false);
    expect(f.busy).toBe(false);
    expect(f.inputOpen(true)).toBe(true);
  });
});

describe('повороты окна', () => {
  it('портрет → ландшафт до начала переезда: «встряска»; после — «работа»', () => {
    const f = mk();
    expect(f.requestShake(false)).toBe('now');
    run(f, 1000, false);
    f.rotate('landscape');
    expect(f.t).toBe(0);
    run(f, 800 + 20, true);
    expect(f.direction).toBe('forward'); // старт по часам, как будто и не поворачивали
    // другой порядок: переезд вперёд уже прошёл в портрете
    const g = mk();
    g.requestShake(false);
    run(g, 2000, false);
    g.rotate('landscape');
    expect(g.t).toBe(1);
    expect(g.moving).toBe(false);
  });
  it('ландшафт → портрет в середине переезда вперёд: мгновенно «работа», встряска не прерывается', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 450 + FALL + 300);
    expect(f.direction).toBe('forward');
    expect(f.rotate('portrait')).toBe(false);
    expect(f.t).toBe(1);
    expect(f.moving).toBe(false);
    expect(f.busy).toBe(true); // встряска идёт
    expect(f.inputOpen(false)).toBe(true);
  });
  it('поворот в портрет во время обратного переезда: он доигрывается и встряска начинается', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 200);
    expect(f.rotate('portrait')).toBe(true);
    expect(f.t).toBe(0);
    expect(f.reversing).toBe(false);
    expect(f.busy).toBe(true);
  });
  it('поворот вне встряски: «работа»', () => {
    const f = mk();
    f.rotate('portrait');
    f.rotate('landscape');
    expect(f.t).toBe(1);
  });
  it('последовательность «начало встряски → поворот → конец»', () => {
    const f = mk();
    f.requestShake(true);
    run(f, 450);
    run(f, 500);
    f.rotate('portrait');
    run(f, 1500, false);
    f.rotate('landscape');
    expect(f.t).toBe(1);
    run(f, 3000);
    f.endShake(true);
    expect(f.busy).toBe(false);
  });
});
