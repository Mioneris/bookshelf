// Схема config.json (приложение A v4) и согласование со style.json. Чистые функции над данными.
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isInt = (x) => Number.isInteger(x);

const TOP_KEYS = ['version', 'geometry', 'kinds', 'cozy', 'rare', 'hint', 'shake', 'physics', 'input', 'rewarded', 'progress', 'items', 'tray', 'levels', 'release', 'ads', 'save', 'analytics', 'audio', 'ui', 'tutorial'];

export function checkConfig(config, style) {
  const e = [];
  const err = (m) => e.push(`config.json: ${m}`);
  const need = (cond, m) => {
    if (!cond) err(m);
    return cond;
  };
  const obj = (o, path) => need(o && typeof o === 'object' && !Array.isArray(o), `${path}: нет объекта`);
  const num = (o, k, path, { min = -Infinity, max = Infinity, int = false, gt } = {}) => {
    const v = o?.[k];
    if (!need(isNum(v), `${path}.${k}: нужно число`)) return;
    if (int) need(isInt(v), `${path}.${k}: нужно целое`);
    if (gt !== undefined) need(v > gt, `${path}.${k}: должно быть > ${gt}`);
    need(v >= min && v <= max, `${path}.${k}: ${v} вне [${min}, ${max}]`);
  };

  if (!obj(config, 'корень')) return e;
  for (const k of TOP_KEYS) need(k in config, `нет ключа ${k}`);
  for (const k of Object.keys(config)) need(TOP_KEYS.includes(k), `лишний ключ верхнего уровня ${k}`);
  num(config, 'version', '', { int: true, min: 5 });

  // geometry
  const g = config.geometry;
  if (obj(g, 'geometry')) {
    need(Array.isArray(g.thickness_u) && g.thickness_u.length > 0 && g.thickness_u.every((x) => isNum(x) && x > 0), 'geometry.thickness_u: непустой список положительных чисел');
    num(g, 'height_classes', 'geometry', { int: true, min: 2 });
    num(g, 'tier_cap_u', 'geometry', { gt: 0 });
    num(g, 'fill_max', 'geometry', { gt: 0, max: 1 });
    num(g, 'hue_ranks', 'geometry', { int: true, min: 2 });
    num(g, 'lean_free_min_u', 'geometry', { min: 0 });
    num(g, 'lean_deg', 'geometry', { min: 0, max: 45 });
  }

  // kinds
  const k = config.kinds;
  if (obj(k, 'kinds') && g) {
    for (const name of ['book', 'mag', 'comic']) {
      const kd = k[name];
      if (!obj(kd, `kinds.${name}`)) continue;
      num(kd, 'cover_ratio', `kinds.${name}`, { gt: 0, max: 1.5 });
      const ws = Array.isArray(kd.w_u) ? kd.w_u : [kd.w_u];
      need(ws.length > 0 && ws.every((x) => isNum(x) && x > 0), `kinds.${name}.w_u: положительное число или список`);
      need(Array.isArray(kd.hgt) && kd.hgt.length > 0 && kd.hgt.every((x) => isInt(x) && x >= 0 && x < g.height_classes), `kinds.${name}.hgt: ранги в 0..${g.height_classes - 1}`);
    }
    need(JSON.stringify(k.book?.w_u) === JSON.stringify(g.thickness_u), 'kinds.book.w_u ≠ geometry.thickness_u');
  }

  // cozy, rare, hint, shake, physics, input, rewarded, progress
  const cozy = config.cozy;
  if (obj(cozy, 'cozy')) {
    for (const key of ['w_color', 'w_height', 'w_fill']) num(cozy, key, 'cozy', { min: 0, max: 1 });
    need(Math.abs((cozy.w_color ?? 0) + (cozy.w_height ?? 0) + (cozy.w_fill ?? 0) - 1) < 1e-9, 'cozy: веса в сумме не 1');
  }
  const r = config.rare;
  if (obj(r, 'rare')) {
    if (obj(r.p_by_star, 'rare.p_by_star')) for (const s of ['2', '3']) num(r.p_by_star, s, 'rare.p_by_star', { min: 0, max: 1 });
    num(r, 'pity_step', 'rare', { min: 0, max: 1 });
    num(r, 'p_cap', 'rare', { gt: 0, max: 1 });
    num(r, 'double_mult', 'rare', { min: 1 });
    num(r, 'editions_per_family', 'rare', { int: true, min: 1 });
    need(typeof r.first_guaranteed === 'boolean', 'rare.first_guaranteed: нужен boolean');
  }
  if (obj(config.hint, 'hint')) {
    num(config.hint, 'charges', 'hint', { int: true, min: 0 });
    need(config.hint.source === 'reference', 'hint.source: поддержан только reference');
  }
  if (obj(config.shake, 'shake')) for (const key of ['accel_ms2', 'peaks', 'window_ms', 'cooldown_ms', 'fall_ms']) num(config.shake, key, 'shake', { gt: 0 });
  // Ф2ж: качка стеллажа по z (R-11, приложение A v5)
  if (obj(config.shake, 'shake')) {
    for (const key of ['z_amp_px', 'z_period_ms']) num(config.shake, key, 'shake', { gt: 0 });
    num(config.shake, 'z_saw_k', 'shake', { min: 0, max: 1 });
    need(config.shake.z_dir === 1 || config.shake.z_dir === -1, 'shake.z_dir: 1 или −1');
  }
  const ph = config.physics;
  if (obj(ph, 'physics')) {
    need(typeof ph.engine === 'string' && ph.engine.length > 0, 'physics.engine: нужна строка');
    num(ph, 'hz', 'physics', { int: true, min: 30, max: 240 });
    num(ph, 'm_per_u', 'physics', { gt: 0 });
    num(ph, 'solver_iters', 'physics', { int: true, min: 1 });
    need(typeof ph.ccd === 'boolean', 'physics.ccd: нужен boolean');
    num(ph, 'lin_damping', 'physics', { min: 0 });
    num(ph, 'ang_damping', 'physics', { min: 0 });
    num(ph, 'length_unit', 'physics', { gt: 0 });
  }
  if (obj(config.input, 'input')) for (const key of ['snap_ms', 'reject_ms', 'pick_min_u']) num(config.input, key, 'input', { min: 0 });
  if (obj(config.rewarded, 'rewarded')) for (const key of ['hint_per_attempt', 'reshake_per_attempt', 'double_per_result']) num(config.rewarded, key, 'rewarded', { int: true, min: 0 });
  if (obj(config.progress, 'progress')) num(config.progress, 'pass_star', 'progress', { int: true, min: 1, max: 3 });

  // items
  const items = config.items?.list;
  if (need(Array.isArray(items) && items.length > 0, 'items.list: непустой список')) {
    need(new Set(items.map((x) => x.id)).size === items.length, 'items.list: повторяющийся id');
    for (const it of items) {
      need(typeof it.id === 'string' && it.id.length > 0, 'items.list: у мелочи нет id');
      need(isNum(it.w_u) && it.w_u > 0, `items.list.${it.id}: w_u`);
    }
  }

  // tray
  const tr = config.tray;
  if (obj(tr, 'tray')) {
    for (const key of ['depth_u', 'wall_u', 'release_wait_ms', 'freeze_ms']) num(tr, key, 'tray', { gt: 0 });
    for (const key of ['z_offset_u', 'back_h_u']) num(tr, key, 'tray', { gt: 0 }); // Ф2ж
    const rel = tr.release;
    if (obj(rel, 'tray.release')) {
      for (const key of ['above_rim_u', 'free_margin_u', 'roll_rad', 'tilt_rad', 'yaw_rad', 'vx_rand_u_s', 'spin_y_rad_s', 'spin_z_rand_rad_s', 'spin_z_per_roll']) num(rel, key, 'tray.release', { min: 0 });
      for (const key of ['vy_u_s', 'vx_wave_u_s']) {
        const v = rel[key];
        need(Array.isArray(v) && v.length === 2 && v.every(isNum) && v[0] <= v[1], `tray.release.${key}: [min, max]`);
      }
    }
    // Ф2з: переезд ящика в ландшафте (приложение A v6)
    const sl = tr.slide;
    if (obj(sl, 'tray.slide')) {
      need(sl.trigger === 'fall_ms' || sl.trigger === 'sleep', 'tray.slide.trigger: fall_ms или sleep');
      num(sl, 'delay_ms', 'tray.slide', { min: 0 });
    }
    if (rel?.queue !== undefined) need(typeof rel.queue === 'string', 'tray.release.queue: служебная строка');
  }

  // levels
  const lv = config.levels;
  const families = Object.keys(style?.theme_families ?? {}).filter((x) => x !== 'note');
  if (need(Array.isArray(lv) && lv.length > 0, 'levels: непустой список') && g && k) {
    lv.forEach((l, i) => {
      const p = `levels[${i + 1}]`;
      need(l.id === i + 1, `${p}: id ${l.id} ≠ ${i + 1}`);
      need(families.includes(l.theme), `${p}.theme: ${l.theme} нет в style.json → theme_families`);
      for (const key of ['tiers', 'books', 'hues', 'hgt']) num(l, key, p, { int: true, min: 1 });
      for (const key of ['items', 'mags', 'comics']) num(l, key, p, { int: true, min: 0 });
      if (!isInt(l.books)) return;
      need(l.mags + l.comics <= l.books, `${p}: mags + comics > books`);
      need(l.items <= (items?.length ?? 0), `${p}: items > длины items.list`);
      need(l.hues <= g.hue_ranks, `${p}: hues > hue_ranks`);
      need(l.hgt <= g.height_classes, `${p}: hgt > height_classes`);
      if (l.aligned) need(l.hues === l.tiers && l.goals?.length === 2, `${p}: aligned требует hues = tiers и двух целей`);
      // набор влезает: даже из самых тонких книг
      const minBook = Math.min(...g.thickness_u);
      const minSum = (l.books - l.mags - l.comics) * minBook + l.mags * k.mag.w_u + l.comics * k.comic.w_u + [...items.map((x) => x.w_u)].sort((a, b) => a - b).slice(0, l.items).reduce((s, x) => s + x, 0);
      need(minSum <= g.fill_max * l.tiers * g.tier_cap_u, `${p}: набор не влезает в fill_max × tiers × tier_cap_u даже из тонких`);
      // цели и звёзды
      if (!need(Array.isArray(l.goals) && l.goals.length >= 1 && l.goals.length <= 2, `${p}.goals: одна или две цели`)) return;
      const ids = l.goals.map((x) => x.id);
      need(new Set(ids).size === ids.length, `${p}.goals: повтор цели`);
      for (const goal of l.goals) {
        need(['color', 'height', 'cozy'].includes(goal.id), `${p}: неизвестная цель ${goal.id}`);
        if (goal.id !== 'cozy') {
          need(['asc', 'desc'].includes(goal.dir), `${p}.${goal.id}: dir asc/desc`);
          need(['all', 'tier'].includes(goal.scope), `${p}.${goal.id}: scope all/tier`);
        }
      }
      if (need(Array.isArray(l.stars) && l.stars.length === 3, `${p}.stars: три записи`)) {
        l.stars.forEach((st, si) => {
          for (const [key, v] of Object.entries(st)) {
            need(ids.includes(key), `${p}.stars[${si}]: ключ ${key} не цель уровня`);
            need(isNum(v) && v > 0 && v <= 1, `${p}.stars[${si}].${key}: порог в (0, 1]`);
          }
        });
        for (const key of ids) {
          const seq = l.stars.map((st) => st[key]).filter((v) => v !== undefined);
          need(seq.every((v, j) => j === 0 || v >= seq[j - 1]), `${p}: порог ${key} убывает от ★ к ★★★`);
        }
        need(Object.keys(l.stars[0]).length >= 1, `${p}.stars[0]: пусто`);
        need(ids.every((key) => l.stars[2][key] !== undefined), `${p}.stars[2]: нет порога для каждой цели`);
      }
    });
  }

  // платформенные числа
  if (obj(config.release, 'release')) {
    num(config.release, 'maxArchiveBytes', 'release', { int: true, gt: 0 });
    // Ф2з: пороги стенда света (R-19)
    const sh = config.release.shots;
    if (obj(sh, 'release.shots')) {
      num(sh, 'burn_level', 'release.shots', { int: true, min: 1, max: 255 });
      num(sh, 'burn_max', 'release.shots', { min: 0, max: 1 });
      num(sh, 'contrast_min', 'release.shots', { min: 1 });
    }
  }
  if (obj(config.ads, 'ads')) {
    num(config.ads, 'lateRewardMs', 'ads', { gt: 0 });
    need(typeof config.ads.skipFirstResultOfSession === 'boolean', 'ads.skipFirstResultOfSession: boolean');
  }
  if (obj(config.save, 'save')) num(config.save, 'autosaveSec', 'save', { min: 1 });
  if (obj(config.analytics, 'analytics')) num(config.analytics, 'maxEventsPerMin', 'analytics', { int: true, min: 1 });

  // audio
  const a = config.audio;
  if (obj(a, 'audio')) {
    need(typeof a.music === 'string' && a.music.length > 0, 'audio.music: имя');
    need(Array.isArray(a.formats) && a.formats.includes('ogg') && a.formats.includes('mp3'), 'audio.formats: ogg и mp3');
    need(Array.isArray(a.sfx) && a.sfx.length > 0 && new Set(a.sfx).size === a.sfx.length, 'audio.sfx: непустой список без повторов');
    for (const key of ['knock_min_mps', 'thud_min_mps', 'full_gain_mps', 'gain_min', 'gain_jitter', 'pitch_jitter', 'body_gap_ms', 'music_gain', 'sfx_gain']) num(a, key, 'audio', { min: 0 });
    need(a.knock_min_mps < a.thud_min_mps && a.thud_min_mps < a.full_gain_mps, 'audio: knock_min < thud_min < full_gain');
    if (obj(a.max_voices, 'audio.max_voices')) for (const key of ['book_thud', 'book_knock', 'total']) num(a.max_voices, key, 'audio.max_voices', { int: true, min: 1 });
    if (obj(a.min_gap_ms, 'audio.min_gap_ms')) for (const key of ['book_thud', 'book_knock']) num(a.min_gap_ms, key, 'audio.min_gap_ms', { min: 0 });
    num(a, 'fallback_effect_ms', 'audio', { gt: 0 }); // Ф2к
  }

  // ui и tutorial (config v7, Ф2к): тайминги баннеров и руки обучения
  if (obj(config.ui, 'ui')) for (const key of ['banner_ms', 'near_banner_ms', 'near_highlight_ms']) num(config.ui, key, 'ui', { gt: 0 });
  if (obj(config.tutorial, 'tutorial')) {
    num(config.tutorial, 'hand_period_ms', 'tutorial', { gt: 0 });
    num(config.tutorial, 'hand_pause', 'tutorial', { min: 0, max: 0.5 });
  }
  return e;
}

/**
 * Необязательные ключи света (R-19 «Стиля»): render3d.ui.screens.<menu|result|pause>.hemisphere / .env и themes.<id>.exposure.
 * Отсутствие — не ошибка (по умолчанию 1); значение — число 0…2.
 */
export function checkLightKeys(style) {
  const e = [];
  const num = (where, v) => {
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 2) e.push(`style.json → ${where}: ${JSON.stringify(v)} — нужно число 0…2`);
  };
  const screens = style?.render3d?.ui?.screens ?? {};
  for (const k of ['menu', 'result', 'pause']) {
    if (screens[k] === undefined) continue;
    num(`render3d.ui.screens.${k}.hemisphere`, screens[k].hemisphere);
    num(`render3d.ui.screens.${k}.env`, screens[k].env);
  }
  for (const [id, t] of Object.entries(style?.themes ?? {})) if (id !== 'note' && t && typeof t === 'object') num(`themes.${id}.exposure`, t.exposure);
  return e;
}

/**
 * Ф2з: ландшафт style.json v15 — переезд ящика (landscape.slide), положение «работа», eye_x, свечение финала.
 */
export function checkLandscape(style) {
  const e = [];
  const err = (m) => e.push(`style.json → ${m}`);
  const pos = (o, min, max) => isNum(o) && o >= min && o <= max;
  const land = style?.geometry?.layouts?.landscape;
  if (!land || typeof land !== 'object') return ['style.json → geometry.layouts.landscape: нет объекта'];
  for (const k of ['game_v12', 'game_v12_work']) {
    const p = land[k];
    if (!p || typeof p !== 'object') {
      err(`landscape.${k}: нет объекта`);
      continue;
    }
    if (!(isNum(p.world_scale) && p.world_scale > 0)) err(`landscape.${k}.world_scale: нужно число > 0`);
    if (!(isNum(p.eye_above_shelf_px) && p.eye_above_shelf_px > 0)) err(`landscape.${k}.eye_above_shelf_px: нужно число > 0`);
    if (!['left_block_center', 'window_center'].includes(p.eye_x?.rule)) err(`landscape.${k}.eye_x.rule: left_block_center или window_center`);
    for (const r of ['shelf', 'tray', 'top_bar', 'buttons']) if (!(Array.isArray(p[r]) && p[r].length === 4 && p[r].every(isNum))) err(`landscape.${k}.${r}: нужен [x, y, w, h]`);
  }
  for (const k of ['extra_w_v12', 'extra_w_v12_work']) {
    const x = land[k];
    if (!x || typeof x !== 'object') err(`landscape.${k}: нет объекта`);
    else if (!(['left', 'gap', 'right'].every((q) => pos(x[q], 0, 1)) && isNum(x.gap_max) && x.gap_max >= 0)) err(`landscape.${k}: left, gap, right в 0…1 и gap_max ≥ 0`);
  }
  const sl = land.slide;
  if (!sl || typeof sl !== 'object') err('landscape.slide: нет объекта');
  else {
    for (const q of ['forward_ms', 'reverse_ms']) if (!(isNum(sl[q]) && sl[q] > 0)) err(`landscape.slide.${q}: нужно число > 0`);
    const pr = sl.progress;
    if (!pr || !(pos(pr.tray_y_until, 0, 1) && pr.tray_y_until > 0 && pos(pr.tray_x_from, 0, 1) && isNum(pr.tray_x_span) && pr.tray_x_span > 0)) err('landscape.slide.progress: tray_y_until в (0, 1], tray_x_from в [0, 1], tray_x_span > 0');
    else if (Math.abs(pr.tray_x_from + pr.tray_x_span - 1) > 1e-9) err('landscape.slide.progress: tray_x_from + tray_x_span должно быть 1');
  }
  const f = style?.motion?.finale;
  const gl = f?.glow_by_stars;
  if (!(Array.isArray(gl) && gl.length === 4 && gl.every((x) => pos(x, 0, 1)) && gl.every((x, i) => i === 0 || x >= gl[i - 1]))) err('motion.finale.glow_by_stars: четыре числа 0…1, не убывают');
  if (!(isNum(f?.warm_gain) && f.warm_gain >= 0 && f.warm_gain <= 1)) err('motion.finale.warm_gain: число 0…1');
  return e;
}

/** Общие ключи config.json и style.json согласованы (architecture.md «Данные»); норма — config.json. */
export function checkShared(config, style) {
  const e = [];
  const err = (m) => e.push(`config.json ↔ style.json: ${m}`);
  const g = config.geometry;
  const sg = style.geometry;
  if (JSON.stringify(g.thickness_u) !== JSON.stringify(sg.thickness_u)) err(`thickness_u ${JSON.stringify(g.thickness_u)} ≠ ${JSON.stringify(sg.thickness_u)}`);
  if (g.height_classes !== sg.height_px.length) err(`height_classes ${g.height_classes} ≠ длина height_px ${sg.height_px.length}`);
  if (g.hue_ranks !== style.books.hue.length) err(`hue_ranks ${g.hue_ranks} ≠ длина books.hue ${style.books.hue.length}`);
  if (Math.abs(g.tier_cap_u * sg.px_per_u - sg.shelf_inner_w_px) > 1e-6) err(`tier_cap_u × px_per_u = ${g.tier_cap_u * sg.px_per_u} ≠ shelf_inner_w_px ${sg.shelf_inner_w_px}`);

  const tr = style.render3d?.tray;
  if (!tr || !(typeof tr.below_shelf_u === 'number' && tr.below_shelf_u > 0)) err('render3d.tray.below_shelf_u: нужно число > 0');
  if (tr && 'depth_u' in tr) err('render3d.tray.depth_u: ключ убран в v16 (глубина ящика — config.json → tray.depth_u)');

  const families = Object.keys(style.theme_families).filter((x) => x !== 'note');
  const used = new Set(config.levels.map((l) => l.theme));
  for (const f of used) if (!families.includes(f)) err(`levels[].theme ${f} нет в theme_families`);
  for (const f of families) {
    const list = style.theme_families[f];
    if (!Array.isArray(list) || list.length !== 2) err(`theme_families.${f}: нужны две темы`);
    else for (const t of list) if (!style.themes[t]) err(`theme_families.${f}: нет темы ${t}`);
  }
  const ids = style.rare.editions.map((x) => x.id);
  if (config.rare.editions_per_family * families.length !== ids.length) err(`editions_per_family × семьи = ${config.rare.editions_per_family * families.length} ≠ ${ids.length} изданий в style.json`);
  for (const f of families) for (let i = 1; i <= config.rare.editions_per_family; i++) if (!ids.includes(`${f}_${i}`)) err(`нет издания ${f}_${i} в style.json → rare.editions`);

  const sIds = style.items.list.map((x) => x.id).sort();
  const cIds = config.items.list.map((x) => x.id).sort();
  if (JSON.stringify(sIds) !== JSON.stringify(cIds)) err(`items.list: id различаются (${cIds} ≠ ${sIds})`);
  for (const it of style.items.list) {
    const c = config.items.list.find((x) => x.id === it.id);
    if (c && c.w_u !== Math.round(it.w / sg.px_per_u)) err(`items.${it.id}: w_u ${c.w_u} ≠ round(${it.w} / ${sg.px_per_u})`);
  }
  return e;
}
