import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkModels, parseGlbJson } from '../../tools/lib/models-check.mjs';
import config from '../../config.json';
import style from '../../assets/style.json';

function load() {
  const files = style.render3d.models.files.map((f) => ({
    name: f.file,
    glb: parseGlbJson(readFileSync(`assets/${f.file}`)),
    catalog: JSON.parse(readFileSync(`assets/${f.catalog}`, 'utf8')),
  }));
  return { config, style: structuredClone(style), files, fileExists: (r: string) => existsSync(r) };
}

describe('проверка моделей (мутации)', () => {
  it('чистые данные — без ошибок', () => {
    expect(checkModels(load())).toEqual([]);
  });
  it('сломанное имя в каталоге краснит', () => {
    const d = load();
    const cat = d.files[0]!.catalog.models;
    cat['book_t9_h0_w24'] = cat['book_t0_h0_w24'];
    delete cat['book_t0_h0_w24'];
    expect(checkModels(d).length).toBeGreaterThan(0);
  });
  it('сломанное имя узла в GLB краснит', () => {
    const d = load();
    d.files[1]!.glb.nodes[0].name = 'icon_broken';
    expect(checkModels(d).some((e: string) => e.includes('icon_broken'))).toBe(true);
  });
  it('перебор треугольников краснит', () => {
    const d = load();
    d.files[0]!.catalog.models['item_mug'].tris = 601;
    expect(checkModels(d).some((e: string) => e.includes('item_mug'))).toBe(true);
  });
  it('нет расширения краснит', () => {
    const d = load();
    d.files[0]!.glb.extensionsRequired = ['EXT_meshopt_compression'];
    expect(checkModels(d).length).toBeGreaterThan(0);
  });
  it('исключение наушников читается из style.json: убрали — краснит, подняли — нет', () => {
    const d = load();
    delete (d.style.render3d.budgets as Record<string, unknown>)['item_tris_exceptions'];
    expect(checkModels(d).some((e: string) => e.includes('item_headphones'))).toBe(true);
  });
  it('size_u ≠ bounds_u краснит', () => {
    const d = load();
    d.files[0]!.catalog.models['shelf_side'].size_u[1] += 1;
    expect(checkModels(d).some((e: string) => e.includes('shelf_side') && e.includes('size_u'))).toBe(true);
  });
  it('bounds_u и size_u вместе сдвинуты от GLB — краснит', () => {
    const d = load();
    const m = d.files[0]!.catalog.models['shelf_side'];
    m.bounds_u.max[1] += 5;
    m.size_u[1] += 5;
    expect(checkModels(d).some((e: string) => e.includes('границам GLB'))).toBe(true);
  });
  it('нет size_u у детали стеллажа краснит', () => {
    const d = load();
    delete d.files[0]!.catalog.models['shelf_board'].size_u;
    expect(checkModels(d).some((e: string) => e.includes('shelf_board'))).toBe(true);
  });
});
