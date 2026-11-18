// Переезд ящика не трогает физику (Ф2з, R-12): мир Rapier не двигается, не пересоздаётся и не будится.
// Тест: куча осела и спит; идёт переезд вперёд, а физика шагает как обычно (на переезде она не на паузе) —
// позы всех тел в системе ящика после переезда вперёд и после обратного равны позам до, никто не проснулся.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import styleJson from '../../assets/style.json';
import { buildSpecs } from '../../src/app/specs';
import { SlideFlow } from '../../src/app/slideFlow';
import { config } from '../../src/data/config';
import { Match } from '../../src/domain/match';
import { makeTrayWorld, scheduleShake } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
const slide = (styleJson.geometry.layouts.landscape as unknown as { slide: { forward_ms: number; reverse_ms: number } }).slide;

describe('спящая куча на переезде', () => {
  it('позы до / после равны, никто не проснулся, число тел то же', async () => {
    const w = await makeTrayWorld();
    const m = new Match({ domain: config, levels: config.levels });
    m.startLevel(8, 5, 6);
    const specs = buildSpecs(lib, m.allItems());
    const slots = m.slots();
    w.clear();
    scheduleShake(w, specs.map((s) => ({ id: s.id, box: s.box, isItem: s.kind === 'item', tier: slots.get(s.id)!.tier, x: slots.get(s.id)!.x })), m.orderSeed);
    while ((w.settledAtMs === null || w.pendingCount > 0) && w.clockMs < config.tray.freeze_ms + 3000) w.step();
    expect(w.settledAtMs).not.toBeNull();
    const asleep = w.sleepingCount();
    const before = JSON.stringify(w.poses());
    const bodies = w.bodies.size;

    const flow = new SlideFlow({ trigger: config.tray.slide.trigger, delay_ms: config.tray.slide.delay_ms, fall_ms: config.shake.fall_ms }, slide);
    flow.reset();
    flow.requestShake(true);
    // обратный переезд, потом (как в игре) сразу вперёд: физика шагает на каждом кадре
    const frame = (): void => {
      w.advance(16);
      flow.tick(16, true, true);
    };
    for (let i = 0; i < 40; i++) frame();
    flow.machine.jump(0);
    flow.machine.begin('forward');
    let frames = 0;
    while (flow.moving && frames++ < 200) {
      w.advance(16);
      flow.machine.advance(16);
    }
    expect(flow.t).toBe(1);
    expect(w.bodies.size).toBe(bodies);
    expect(w.sleepingCount()).toBe(asleep);
    expect(w.awakeCount()).toBe(0);
    expect(JSON.stringify(w.poses())).toBe(before);
    w.dispose();
  }, 60000);
});
