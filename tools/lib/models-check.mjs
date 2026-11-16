// Проверка моделей (architecture.md «Проверки»). Чистая функция над данными:
// читает GLB-заголовки и JSON, three не нужен.

const REQUIRED_EXT = ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp'];

/** JSON-блок GLB (chunk 0). */
export function parseGlbJson(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('не GLB');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('первый чанк не JSON');
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
}

/** Треугольники узла верхнего уровня по индексам его меша. */
function glbTris(json, nodeName) {
  const node = json.nodes.find((n) => n.name === nodeName);
  if (!node || node.mesh === undefined) return 0;
  let t = 0;
  for (const p of json.meshes[node.mesh].primitives) {
    if (p.indices !== undefined) t += json.accessors[p.indices].count / 3;
  }
  return t;
}

const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/**
 * Границы узла верхнего уровня в u: min/max POSITION (normalized int по KHR_mesh_quantization),
 * затем translation и scale узла, делённые на render3d.unit. Без three.
 */
export function glbBoundsU(json, nodeName, unit) {
  const node = json.nodes.find((n) => n.name === nodeName);
  if (!node || node.mesh === undefined) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const tr = node.translation ?? [0, 0, 0];
  const sc = node.scale ?? [1, 1, 1];
  for (const p of json.meshes[node.mesh].primitives) {
    const a = json.accessors[p.attributes.POSITION];
    const k = a.normalized ? NORM[a.componentType] ?? 1 : 1;
    for (let i = 0; i < 3; i++) {
      const lo = (a.min[i] / k) * sc[i] + tr[i];
      const hi = (a.max[i] / k) * sc[i] + tr[i];
      min[i] = Math.min(min[i], lo, hi);
      max[i] = Math.max(max[i], lo, hi);
    }
  }
  return { min: min.map((v) => v / unit), max: max.map((v) => v / unit) };
}

const flattenUiNames = (o, out = new Set(), key = '') => {
  if (typeof o === 'string') {
    if (!key.endsWith('note') && /^ui_[a-z0-9_]+$/.test(o)) out.add(o);
  } else if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) flattenUiNames(v, out, k);
  }
  return out;
};

/** Ожидаемые имена первой пары (shelf.glb) по правилам render3d.models. */
export function expectedShelfNames(config, style) {
  const names = new Set();
  const hues = config.geometry.hue_ranks;
  const hgts = config.geometry.height_classes;
  for (let t = 0; t < hues; t++) {
    for (let h = 0; h < hgts; h++) for (const w of config.kinds.book.w_u) names.add(`book_t${t}_h${h}_w${w}`);
    for (const h of config.kinds.mag.hgt) names.add(`mag_t${t}_h${h}`);
    for (const h of config.kinds.comic.hgt) names.add(`comic_t${t}_h${h}`);
  }
  for (const it of config.items.list) names.add(`item_${it.id}`);
  names.add('lamp_cone');
  names.add('lamp_dome');
  for (const n of ['shelf_board', 'shelf_side', 'shelf_back']) names.add(n);
  for (const [id, th] of Object.entries(style.themes)) {
    if (!th || typeof th !== 'object' || th.shelf === 'common') continue;
    names.add(`shelf_board_${id}`);
    names.add(`shelf_side_${id}`);
    if (th.shelf_form && th.shelf_form.top) names.add(`shelf_top_${id}`);
  }
  names.add('ui_chip_plaque');
  names.add('ui_button_m');
  return names;
}

/** Ожидаемые имена второй пары (ui.glb). */
export function expectedUiNames(style) {
  const names = new Set();
  for (const e of style.rare.editions) names.add(`rare_${e.id}`);
  names.add('rare_silhouette');
  for (const n of flattenUiNames(style.ui.models)) names.add(n);
  names.delete('ui_chip_plaque');
  names.delete('ui_button_m');
  for (const i of style.ui.icons.list) names.add(`icon_${i}`);
  return names;
}

function triBudget(name, b) {
  if (b.item_tris_exceptions && name in b.item_tris_exceptions) return b.item_tris_exceptions[name];
  if (/^(book|mag|comic)_/.test(name)) return b.book_tris;
  if (name.startsWith('item_')) return b.item_tris;
  if (name.startsWith('lamp_')) return b.lamp_tris;
  if (name === 'rare_silhouette') return b.rare_silhouette_tris;
  if (name.startsWith('rare_')) return b.rare_tris;
  if (name.startsWith('ui_') || name.startsWith('icon_')) return b.ui_tris;
  return Infinity; // детали стеллажа бюджетом не заданы
}

const diff = (a, b) => [...a].filter((x) => !b.has(x));

/**
 * @param {{config:any, style:any, files:{name:string, glb:any, catalog:any}[], fileExists:(rel:string)=>boolean}} d
 * @returns {string[]} ошибки
 */
export function checkModels(d) {
  const errors = [];
  const { config, style, files } = d;
  const b = style.render3d.budgets;
  const expected = [expectedShelfNames(config, style), expectedUiNames(style)];
  if (files.length !== 2) errors.push(`ожидалось 2 файла моделей, их ${files.length}`);

  files.forEach((f, i) => {
    const exp = expected[i] ?? new Set();
    const cat = new Set(Object.keys(f.catalog.models));
    const glbNames = new Set(f.glb.scenes[0].nodes.map((n) => f.glb.nodes[n].name));
    for (const n of diff(exp, glbNames)) errors.push(`${f.name}: нет в GLB: ${n}`);
    for (const n of diff(glbNames, exp)) errors.push(`${f.name}: лишний узел в GLB: ${n}`);
    for (const n of diff(exp, cat)) errors.push(`${f.name}: нет в каталоге: ${n}`);
    for (const n of diff(cat, exp)) errors.push(`${f.name}: лишнее в каталоге: ${n}`);
    for (const n of diff(cat, glbNames)) errors.push(`${f.name}: в каталоге есть, в GLB нет: ${n}`);
    for (const e of REQUIRED_EXT) {
      if (!f.glb.extensionsUsed?.includes(e)) errors.push(`${f.name}: нет extensionsUsed ${e}`);
      if (!f.glb.extensionsRequired?.includes(e)) errors.push(`${f.name}: нет extensionsRequired ${e}`);
    }
    for (const n of cat) {
      const limit = triBudget(n, b);
      const tris = Math.max(f.catalog.models[n].tris ?? 0, glbTris(f.glb, n));
      if (tris > limit) errors.push(`${f.name}: ${n} ${tris} треуг. > бюджета ${limit}`);
    }
  });

  // детали стеллажа: size_u и bounds_u в каталоге (R-16), size_u = bounds_u и = границам GLB
  const unit = style.render3d.unit;
  const SIZE_TOL = 0.01; // округление каталога — 3 знака
  files.forEach((f) => {
    for (const [name, m] of Object.entries(f.catalog.models)) {
      if (!name.startsWith('shelf_')) continue;
      if (!m.size_u || !m.bounds_u) {
        errors.push(`${f.name}: ${name}: нет size_u или bounds_u`);
        continue;
      }
      for (let i = 0; i < 3; i++) {
        if (Math.abs(m.bounds_u.max[i] - m.bounds_u.min[i] - m.size_u[i]) > SIZE_TOL) errors.push(`${f.name}: ${name}: size_u[${i}] ${m.size_u[i]} ≠ bounds_u`);
      }
      const g = glbBoundsU(f.glb, name, unit);
      if (!g) continue;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(g.min[i] - m.bounds_u.min[i]) > SIZE_TOL * 5 || Math.abs(g.max[i] - m.bounds_u.max[i]) > SIZE_TOL * 5) {
          errors.push(`${f.name}: ${name}: bounds_u[${i}] каталога ≠ границам GLB (${g.min[i].toFixed(3)}…${g.max[i].toFixed(3)})`);
        }
      }
    }
  });

  // размеры мелочей: каталог = style.items (px) и config.items (u)
  const shelfCat = files[0]?.catalog.models ?? {};
  const pxu = style.geometry.px_per_u;
  for (const it of style.items.list) {
    const m = shelfCat[`item_${it.id}`];
    if (!m) continue;
    if (Math.abs(m.w_u * pxu - it.w) > 0.05) errors.push(`item_${it.id}: w_u ${m.w_u} ≠ ${it.w} px`);
    if (Math.abs(m.h_u * pxu - it.h) > 0.05) errors.push(`item_${it.id}: h_u ${m.h_u} ≠ ${it.h} px`);
    const c = config.items.list.find((x) => x.id === it.id);
    if (!c) errors.push(`item_${it.id}: нет в config.json → items.list`);
    else if (c.w_u !== Math.round(it.w / pxu)) errors.push(`item_${it.id}: config w_u ${c.w_u} ≠ round(${it.w}/${pxu})`);
  }
  for (const c of config.items.list) {
    if (!style.items.list.some((x) => x.id === c.id)) errors.push(`item_${c.id}: нет в style.json → items.list`);
  }

  // файлы стен тем
  for (const [id, th] of Object.entries(style.themes)) {
    if (!th || typeof th !== 'object') continue;
    if (th.wall_pattern === 'plain') continue;
    if (!th.wall_file || !d.fileExists(`assets/${th.wall_file}`)) errors.push(`тема ${id}: нет wall_file ${th.wall_file}`);
  }
  return errors;
}
