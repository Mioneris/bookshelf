// R-33 б: на каждом ярусе «Моей полки» своя мелочь по теме, при любом числе изданий.
import { describe, expect, it } from 'vitest';
import { buildFamilies } from '../../src/app/collection';
import { editionIds } from '../../src/domain/rare';
import { collectionView } from '../../src/layout/screens';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const FAMILIES = (style as unknown as { collection: { shelves: string[] } }).collection.shelves;
const build = (owned: string[]) =>
  buildFamilies({
    families: FAMILIES,
    owned,
    trinkets: style.geometry.layouts.collection_trinkets,
    items: style.items.list,
    editionIds: (f) => editionIds(f, config),
    name: (f) => f,
    back: () => '#6B452A',
  });
const WANT: Record<string, string> = { wood: 'item_candle', study: 'item_camera', kids: 'item_rocket' };

describe('R-33 б: мелочь яруса по теме (collection_trinkets)', () => {
  it('дерево — свеча, кабинет — фотоаппарат, детская — ракета; ширина из items.list', () => {
    const fams = build([]);
    expect(fams.map((f) => [f.family, f.trinket])).toEqual(FAMILIES.map((f) => [f, WANT[f]]));
    for (const f of fams) expect(f.trinketW).toBe(style.items.list.find((x) => `item_${x.id}` === f.trinket)!.w);
  });
  it('мелочь не зависит от числа изданий: 0…4 на каждом ярусе, в обеих раскладках — три разные мелочи, по одной на ярус', () => {
    for (let have = 0; have <= 4; have++) {
      const owned = FAMILIES.flatMap((f) => editionIds(f, config).slice(0, have));
      const fams = build(owned);
      expect(fams.map((f) => f.editions.filter((e) => e.owned).length)).toEqual(FAMILIES.map(() => have));
      for (const [w, h] of [[360, 640], [712, 360]] as const) {
        const l = computeGameLayout(data, w, h);
        const v = collectionView(data, l, { families: fams, title: 't', playLabel: 'p', zoom: null }, n);
        const trinkets = v.models.filter((m) => m.model.startsWith('item_')).map((m) => m.model);
        expect(trinkets.sort(), `${w}×${h}, изданий ${have}`).toEqual(Object.values(WANT).sort());
      }
    }
  });
  it('нет мелочи в items.list — понятная ошибка, а не подмена', () => {
    expect(() => buildFamilies({ families: ['wood'], owned: [], trinkets: { wood: 'нет' }, items: [{ id: 'candle', w: 10 }], editionIds: () => [], name: (f) => f, back: () => '#000000' })).toThrow(/collection_trinkets\.wood/);
    expect(() => buildFamilies({ families: ['wood'], owned: [], trinkets: {}, items: [], editionIds: () => [], name: (f) => f, back: () => '#000000' })).toThrow(/wood/);
  });
});
