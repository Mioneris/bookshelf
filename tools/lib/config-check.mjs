// Схема config.json (приложение A v4) и согласование со style.json. Чистые функции над данными.
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isInt = (x) => Number.isInteger(x);

const TOP_KEYS = ['version', 'geometry', 'kinds', 'cozy', 'rare', 'hint', 'junction', 'shake', 'physics', 'input', 'rewarded', 'progress', 'items', 'tray', 'levels', 'release', 'ads', 'save', 'analytics', 'audio', 'ui', 'tutorial', 'quality'];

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
  // Ф3н: отклик стыков (R-48, приложение A v8)
  const jn = config.junction;
  if (obj(jn, 'junction')) {
    need(jn.show === 'after' || jn.show === 'off', `junction.show: ${jn.show} — нужно after или off`);
    num(jn, 'from_level', 'junction', { int: true, min: 1 });
    num(jn, 'cozy_steps_max', 'junction', { int: true, min: 0 });
    for (const key of Object.keys(jn)) need(['show', 'from_level', 'cozy_steps_max'].includes(key), `junction.${key}: лишний ключ`);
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
      num(sh, 'haze_level', 'release.shots', { int: true, min: 1, max: 255 }); // v13 (R-44): порог дымки
      num(sh, 'haze_max', 'release.shots', { min: 0, max: 1 }); // v13 (R-44): доля ≥ haze_level на полке и стене
      num(sh, 'contrast_min', 'release.shots', { min: 1 });
      num(sh, 'diff_level', 'release.shots', { int: true, min: 1, max: 255 }); // v9: порог сравнения кадров
    }
  }
  // v9: автоснижение профиля (src/scene/quality.ts)
  if (obj(config.quality, 'quality')) {
    for (const key of ['fps_threshold', 'warmup_ms', 'window_ms']) num(config.quality, key, 'quality', { gt: 0 });
    num(config.quality, 'bad_windows', 'quality', { int: true, min: 1 });
  }
  if (obj(config.ads, 'ads')) {
    num(config.ads, 'lateRewardMs', 'ads', { gt: 0 });
    num(config.ads, 'noEventMs', 'ads', { gt: 0 }); // v8: ждать события показа, мс
    num(config.ads, 'openMs', 'ads', { gt: 0 }); // v8: ждать конца открытого показа, мс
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
    // вторая очередь звука (config v11, Ф3г): финал и отклик на постановку
    for (const key of ['finale_gain', 'place_gain']) num(a, key, 'audio', { min: 0, max: 1 });
    need(
      typeof a.place_sound === 'string' && Array.isArray(a.sfx) && [1, 2, 3].every((i) => a.sfx.includes(`${a.place_sound}_${i}`)),
      'audio.place_sound: имя слота без номера, в audio.sfx есть _1.._3',
    );
    if (obj(a.min_gap_ms, 'audio.min_gap_ms')) num(a.min_gap_ms, 'finale_glow', 'audio.min_gap_ms', { min: 0 });
    need(Array.isArray(a.sfx) && a.sfx.includes('finale_glow'), 'audio.sfx: нет finale_glow');
    // правка Ф3г (config v12): пыль, падение мелочей, сыпучий фон кучи
    need(typeof a.dust_sound === 'string' && Array.isArray(a.sfx) && a.sfx.includes(a.dust_sound), 'audio.dust_sound: имя из audio.sfx');
    for (const key of ['dust_gain', 'item_drop_gain', 'bed_gain']) num(a, key, 'audio', { min: 0, max: 1 });
    for (const slot of ['dust_puff', 'item_drop', 'heap_bed']) {
      need(Array.isArray(a.sfx) && a.sfx.includes(slot), `audio.sfx: нет ${slot}`);
      if (obj(a.max_voices, 'audio.max_voices')) num(a.max_voices, slot, 'audio.max_voices', { int: true, min: 0 });
      if (obj(a.min_gap_ms, 'audio.min_gap_ms')) num(a.min_gap_ms, slot, 'audio.min_gap_ms', { int: true, min: 0 });
    }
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
  const unit = (where, v) => {
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) e.push(`style.json → ${where}: ${JSON.stringify(v)} — нужно число 0…1`);
  };
  const range = (where, v, lo, hi) => {
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) e.push(`style.json → ${where}: ${JSON.stringify(v)} — нужно число ${lo}…${hi}`);
  };
  // R-44 (v23): глубины руки, выезд, влёт — числа в границах; внутри блока in_hand_v23 / place_v23 ключи обязательны
  const need23 = (where, v, lo, hi) => (v === undefined ? e.push(`style.json → ${where}: нет ключа`) : range(where, v, lo, hi));
  const dv = style?.render3d?.depth_u;
  for (const k of ['hand_front_v23', 'tutorial_hand_front_v23']) range(`render3d.depth_u.${k}`, dv?.[k], 0, 1000);
  for (const k of ['hand_front_v23', 'tutorial_hand_front_v23']) if (typeof dv?.[k] === 'number' && typeof dv?.tray_front === 'number' && dv[k] <= dv.tray_front) e.push(`style.json → render3d.depth_u.${k}: ${dv[k]} — нужно впереди tray_front ${dv.tray_front}`);
  const ih = style?.geometry?.in_hand_v23;
  if (ih !== undefined) {
    need23('geometry.in_hand_v23.lift_ms', ih.lift_ms, 1, 2000);
    need23('geometry.in_hand_v23.from_depth_u.shelf', ih.from_depth_u?.shelf, 0, 1000);
    need23('geometry.in_hand_v23.from_depth_u.tray', ih.from_depth_u?.tray, 0, 1000);
    need23('geometry.in_hand_v23.scale_from', ih.scale_from, 0.1, 3);
    need23('geometry.in_hand_v23.scale_to', ih.scale_to, 0.1, 3);
    for (const [k, [lo, hi]] of Object.entries({ alpha: [0, 1], blur_px: [0, 100], depth_u: [0, 1000] })) need23(`geometry.in_hand_v23.shadow.${k}`, ih.shadow?.[k], lo, hi);
    if (!Array.isArray(ih.shadow?.offset_px) || ih.shadow.offset_px.length !== 2 || !ih.shadow.offset_px.every((v) => typeof v === 'number' && Number.isFinite(v))) e.push('style.json → geometry.in_hand_v23.shadow.offset_px: нужны два числа');
  }
  const pl = style?.motion?.place_v23;
  if (pl !== undefined) {
    need23('motion.place_v23.flight_ms', pl.flight_ms, 1, 3000);
    need23('motion.place_v23.z_until', pl.z_until, 0.01, 1);
    need23('motion.place_v23.arc_px', pl.arc_px, 0, 200);
    need23('motion.place_v23.stomp_amp', pl.stomp_amp, 0, 1);
  }
  // R-46 (v24): подвес лампы «работы» ландшафта — между правым краем стеллажа и левым краем ящика; путь переезда — внутри 307…339
  const lw = style?.geometry?.layouts?.landscape?.game_v12_work;
  const lk = style?.geometry?.layouts?.landscape?.slide?.keyframes_lamp_v24;
  if (lw?.lamp_pivot_x_v24 !== undefined) {
    const px = lw.lamp_pivot_x_v24;
    const sh = lw.shelf;
    const tr = lw.tray;
    if (typeof px !== 'number' || !Number.isFinite(px)) e.push(`style.json → geometry.layouts.landscape.game_v12_work.lamp_pivot_x_v24: ${JSON.stringify(px)} — нужно число`);
    else if (Array.isArray(sh) && Array.isArray(tr) && !(px > sh[0] + sh[2] && px < tr[0])) e.push(`style.json → geometry.layouts.landscape.game_v12_work.lamp_pivot_x_v24: ${px} — нужно между правым краем стеллажа ${sh[0] + sh[2]} и левым краем ящика ${tr[0]}`);
  }
  if (lk !== undefined) {
    const from = style?.geometry?.layouts?.landscape?.game_v12?.lamp_pivot_x;
    const to = lw?.lamp_pivot_x_v24 ?? lw?.lamp_pivot_x;
    const w = 'geometry.layouts.landscape.slide.keyframes_lamp_v24';
    if (!Array.isArray(lk) || lk.length < 2) e.push(`style.json → ${w}: нужен массив из ≥ 2 точек`);
    else {
      lk.forEach((p, i) => {
        if (typeof p?.t !== 'number' || !(p.t >= 0 && p.t <= 1)) e.push(`style.json → ${w}[${i}].t: ${JSON.stringify(p?.t)} — нужно число 0…1`);
        else if (i > 0 && !(p.t > lk[i - 1].t)) e.push(`style.json → ${w}[${i}].t: ${p.t} — t должен возрастать`);
        if (typeof p?.lamp_pivot_x !== 'number' || !Number.isFinite(p.lamp_pivot_x)) e.push(`style.json → ${w}[${i}].lamp_pivot_x: нужно число`);
        else if (typeof from === 'number' && typeof to === 'number' && (p.lamp_pivot_x < Math.min(from, to) - 1e-6 || p.lamp_pivot_x > Math.max(from, to) + 1e-6)) e.push(`style.json → ${w}[${i}].lamp_pivot_x: ${p.lamp_pivot_x} — вне ${from}…${to}`);
      });
      if (lk[0]?.t !== 0 || lk[lk.length - 1]?.t !== 1) e.push(`style.json → ${w}: t должен идти от 0 до 1`);
    }
  }
  // R-47 (v25): шнур лампы «работы» по верху ящика, шнур на переезде, глубины паузы и согласия
  const cr = lw?.lamp_cord_rule_v25;
  if (cr !== undefined) {
    const w = 'geometry.layouts.landscape.game_v12_work.lamp_cord_rule_v25';
    for (const k of ['above_tray_px', 'drop_px', 'min_px']) if (typeof cr?.[k] !== 'number' || !Number.isFinite(cr[k])) e.push(`style.json → ${w}.${k}: ${JSON.stringify(cr?.[k])} — нужно число`);
    if (typeof cr?.min_px === 'number' && !(cr.min_px < 0)) e.push(`style.json → ${w}.min_px: ${cr.min_px} — нужно < 0 (ножка лампы выше верха окна)`);
    if (typeof cr?.above_tray_px === 'number' && !(cr.above_tray_px >= 0)) e.push(`style.json → ${w}.above_tray_px: ${cr.above_tray_px} — нужно ≥ 0`);
    if (typeof cr?.drop_px === 'number' && !(cr.drop_px >= 0)) e.push(`style.json → ${w}.drop_px: ${cr.drop_px} — нужно ≥ 0`);
  }
  const kc = style?.geometry?.layouts?.landscape?.slide?.keyframes_lamp_cord_v25;
  if (kc !== undefined) {
    const w = 'geometry.layouts.landscape.slide.keyframes_lamp_cord_v25';
    if (!Array.isArray(kc) || kc.length < 2) e.push(`style.json → ${w}: нужен массив из ≥ 2 точек`);
    else {
      kc.forEach((p, i) => {
        if (typeof p?.t !== 'number' || !(p.t >= 0 && p.t <= 1)) e.push(`style.json → ${w}[${i}].t: ${JSON.stringify(p?.t)} — нужно число 0…1`);
        else if (i > 0 && !(p.t > kc[i - 1].t)) e.push(`style.json → ${w}[${i}].t: ${p.t} — t должен возрастать`);
        if (typeof p?.cord_px !== 'number' || !Number.isFinite(p.cord_px)) e.push(`style.json → ${w}[${i}].cord_px: нужно число`);
      });
      if (kc[0]?.t !== 0 || kc[kc.length - 1]?.t !== 1) e.push(`style.json → ${w}: t должен идти от 0 до 1`);
    }
  }
  const ov = style?.render3d?.ui?.overlay;
  if (ov?.dim_depth_u_v25 !== undefined || ov?.panel_depth_u_v25 !== undefined) {
    const lo = dv?.hand_front_v23;
    const hi = ov?.zoom_depth_u;
    for (const k of ['dim_depth_u_v25', 'panel_depth_u_v25']) {
      const v = ov?.[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) e.push(`style.json → render3d.ui.overlay.${k}: ${JSON.stringify(v)} — нужно число`);
      else if (typeof lo === 'number' && typeof hi === 'number' && !(v > lo && v < hi)) e.push(`style.json → render3d.ui.overlay.${k}: ${v} — нужно между hand_front_v23 ${lo} и zoom_depth_u ${hi}`);
    }
    if (typeof ov?.dim_depth_u_v25 === 'number' && typeof ov?.panel_depth_u_v25 === 'number' && !(ov.dim_depth_u_v25 < ov.panel_depth_u_v25)) e.push(`style.json → render3d.ui.overlay: dim_depth_u_v25 ${ov.dim_depth_u_v25} — нужно меньше panel_depth_u_v25 ${ov.panel_depth_u_v25}`);
  }
  for (const [id, t] of Object.entries(style?.themes ?? {})) {
    if (id === 'note' || !t || typeof t !== 'object') continue;
    num(`themes.${id}.exposure`, t.exposure);
    unit(`themes.${id}.beam_direct_k`, t.beam_direct_k); // R-41: луч без composer
    range(`themes.${id}.env_k`, t.env_k, 0.1, 1); // R-44 п. 3 (v23): окружение светлых тем
    range(`themes.${id}.bloom_threshold`, t.bloom_threshold, 1, 4); // R-44 п. 3 (v23): порог bloom светлых тем
  }
  for (const [id, p] of Object.entries(style?.render3d?.profiles ?? {})) {
    if (p && typeof p === 'object' && p.layers !== undefined && typeof p.layers !== 'boolean') e.push(`style.json → render3d.profiles.${id}.layers: нужен boolean`); // R-43
  }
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
  // R-33: мелочь «Моей полки» — по одной на семью, из items.list (config.json)
  const trinkets = style.geometry?.layouts?.collection_trinkets;
  const itemIds = new Set((config.items?.list ?? []).map((x) => x.id));
  if (trinkets && typeof trinkets === 'object') {
    for (const f of families) {
      const id = trinkets[f];
      if (typeof id === 'string' && !itemIds.has(id)) err(`collection_trinkets.${f}: мелочи «${id}» нет в config.json → items.list`);
    }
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

/**
 * Числа вида из style.json v18 (R-30, R-33; читает код Ф2к): тип и диапазон каждого ключа.
 * Значения — норма «Стиля»; здесь ловятся пропавший ключ, не число и число вне смысла.
 */
export function checkStyleNumbers(style) {
  const e = [];
  const err = (m) => e.push(`style.json: ${m}`);
  const at = (o, path) => path.split('.').reduce((a, k) => (a === undefined || a === null ? undefined : a[k]), o);
  const pos = (path, o = style) => {
    const v = at(o, path);
    if (!(isNum(v) && v > 0)) err(`${path}: нужно число > 0`);
  };
  const nonneg = (path, o = style) => {
    const v = at(o, path);
    if (!(isNum(v) && v >= 0)) err(`${path}: нужно число ≥ 0`);
  };
  const num = (path, o = style) => {
    if (!isNum(at(o, path))) err(`${path}: нужно число`);
  };
  const range = (path, o = style) => {
    const v = at(o, path);
    if (!(Array.isArray(v) && v.length === 2 && v.every(isNum) && v[0] <= v[1])) err(`${path}: [min, max], min ≤ max`);
  };
  const rect = (path, o = style, wh = false) => {
    const v = at(o, path);
    if (!(Array.isArray(v) && v.length === 4 && v.every(isNum) && (!wh || (v[2] > 0 && v[3] > 0)))) err(`${path}: нужен [x, y, w, h]${wh ? ' с w, h > 0' : ''}`);
  };
  const hex = (path, o = style) => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(String(at(o, path)))) err(`${path}: нужен цвет #RRGGBB`);
  };
  const alpha = (path, o = style) => {
    const v = at(o, path);
    if (!(isNum(v) && v >= 0 && v <= 1)) err(`${path}: число 0…1`);
  };

  // глубины
  for (const k of ['hand_drag', 'tutorial_hand_lift', 'fx']) pos(`render3d.depth_u.${k}`);
  // частицы
  const fx = 'motion.fx';
  pos(`${fx}.max`);
  alpha(`${fx}.lite_factor`);
  if (!Number.isInteger(at(style, `${fx}.max`))) err(`${fx}.max: нужно целое`);
  range(`${fx}.dust.vx_px_s`);
  range(`${fx}.dust.delay_ms`);
  alpha(`${fx}.dust.spawn_h`);
  pos(`${fx}.sheets.inset_px`);
  alpha(`${fx}.sheets.spawn_h`);
  for (const k of ['delay_ms', 'rot_rad', 'spin_rad_s', 'phase_rad']) range(`${fx}.sheets.${k}`);
  pos(`${fx}.sheets.sway_period_ms`);
  for (const k of ['vx_px_s', 'vy_px_s', 'grow']) range(`${fx}.impact_puff.${k}`);
  pos(`${fx}.sprite.px`);
  nonneg(`${fx}.sprite.inner_px`);
  const stops = at(style, `${fx}.sprite.stops`);
  if (!(Array.isArray(stops) && stops.length >= 2 && stops.every((p) => Array.isArray(p) && p.length === 2 && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1) && stops.every((p, i) => i === 0 || p[0] >= stops[i - 1][0]))) err(`${fx}.sprite.stops: [[доля 0…1, непрозрачность 0…1], …], доли не убывают`);
  // пульс, выскок, свечение
  pos('motion.ui.primary_pulse_amp');
  pos('motion.ui.primary_pulse_rad_ms');
  pos('motion.ui.star_pop_amp');
  alpha('motion.ui.star_pop_settle');
  pos('motion.finale.warm_depth_u');
  pos('motion.finale.warm_size_k');
  // цвет и кегли
  hex('ui.on_dim');
  for (const k of ['chip', 'button', 'level', 'round_label', 'plaque', 'panel_title', 'counter', 'chance', 'rare_miss', 'consent_title', 'zoom_name', 'near_banner', 'all_done_title', 'screen_title', 'screen_title_plaque', 'body', 'rare_fresh', 'rare_name', 'goal_banner', 'reveal_fresh']) pos(`ui.font.sizes.${k}`);
  pos('ui.icons.use_px.hand');
  // панели
  const L = 'geometry.layouts';
  const pc = `${L}.panel_content`;
  const btn = at(style, `${pc}.button`);
  if (!(Array.isArray(btn) && btn.length === 2 && btn.every((x) => isNum(x) && x > 0))) err(`${pc}.button: [w, h] > 0`);
  for (const k of ['pause.sound_y', 'consent.title_y', 'consent.body_y', 'all_done.title_y', 'all_done.body_y', 'all_done.button_y', 'lang.title_y', 'lang.first_y', 'lang.step_y']) nonneg(`${pc}.${k}`);
  for (const k of ['pause.buttons_y', 'consent.buttons_y']) {
    const v = at(style, `${pc}.${k}`);
    if (!(Array.isArray(v) && v.length >= 2 && v.every(isNum))) err(`${pc}.${k}: список чисел`);
  }
  pos(`${pc}.body_max_w`);
  // плитка уровня
  for (const k of ['number_y', 'stars_y', 'star_step_px', 'lock_y']) pos(`${L}.level_tile.${k}`);
  alpha(`${L}.level_tile.locked_alpha`);
  // баннеры
  const gb = `${L}.goal_banner`;
  if (typeof at(style, `${gb}.model`) !== 'string') err(`${gb}.model: имя модели`);
  const sz = at(style, `${gb}.size_px`);
  if (!(Array.isArray(sz) && sz.length === 2 && sz.every((x) => isNum(x) && x > 0))) err(`${gb}.size_px: [w, h] > 0`);
  for (const k of ['below_top_bar_px', 'text_max_w_px', 'lift_u']) pos(`${gb}.${k}`);
  for (const k of ['icon_dx_px', 'text_dx_px']) num(`${gb}.${k}`);
  const nb = `${L}.near_banner`;
  for (const k of ['pad_x_px', 'h_px', 'radius_px', 'text_y_px']) pos(`${nb}.${k}`);
  num(`${nb}.top_dy_px`);
  hex(`${nb}.color`);
  alpha(`${nb}.alpha`);
  // чип цели
  const gc = `${L}.goal_chip`;
  for (const k of ['icon_x_px', 'pct_right_px', 'bar_x_px', 'bar_right_px', 'bar_h_px', 'mark_r_px', 'highlight_line_px']) pos(`${gc}.${k}`);
  for (const k of ['pct_y', 'bar_y', 'track_alpha']) alpha(`${gc}.${k}`);
  // «Моя полка» крупно
  const cz = `${L}.collection_zoom`;
  if (!(isNum(at(style, `${cz}.max_h`)) && at(style, `${cz}.max_h`) > 0 && at(style, `${cz}.max_h`) <= 1)) err(`${cz}.max_h: число в (0, 1]`);
  for (const k of ['model_dy_px', 'name_dy_px', 'name_side_px']) num(`${cz}.${k}`);
  // R-33: показ выпавшего издания и мелочь яруса (код — подфаза правок, ключи проверяются)
  pos(`${L}.result_reveal.dim_depth_u`);
  num(`${L}.result_reveal.model_dx_k`);
  if (typeof at(style, `${L}.result_reveal.close`) !== 'string') err(`${L}.result_reveal.close: строка`);
  pos('ui.font.sizes.reveal_fresh');
  for (const k of ['wood', 'study', 'kids']) if (typeof at(style, `${L}.collection_trinkets.${k}`) !== 'string') err(`${L}.collection_trinkets.${k}: id мелочи`);
  for (const o of ['portrait', 'landscape']) {
    const rk = `${L}.${o}.result.rare_kept`;
    rect(`${rk}.zone`, style, true);
    pos(`${rk}.scale`);
    for (const k of ['model_bottom_px', 'name_bottom_px', 'fresh_y_px', 'lift_u']) nonneg(`${rk}.${k}`);
    const rv = `${L}.${o}.result.reveal`;
    pos(`${rv}.scale`);
    for (const k of ['model_dy_px', 'fresh_above_px', 'name_dy_px', 'hint_dy_px']) num(`${rv}.${k}`);
    // R-35 (v20): «Крупно», заголовок на плашке, шнур лампы «Моей полки» — код читает только эти ключи
    const r20 = `${L}.${o}.result.reveal_v20`;
    pos(`${r20}.scale`);
    for (const k of ['model_dy_px', 'fresh_above_px', 'name_dy_px', 'hint_dy_px']) num(`${r20}.${k}`);
    const tp = `${L}.${o}.collection.title_plaque`;
    if (typeof at(style, `${tp}.model`) !== 'string') err(`${tp}.model: имя модели`);
    rect(`${tp}.rect`, style, true);
    pos(`${L}.${o}.collection.lamp_cord_px_v20`);
    if (at(style, `${L}.${o}.result.rare_reveal`) !== undefined) err(`${L}.${o}.result.rare_reveal: ключ переименован в rare_kept (v18)`);
  }
  return e;
}

/** R-34 (v19): ступени глубины, отступ чипов, подъём метки подсказки, плашка «Моей полки» */
export function checkStepKeys(style) {
  const e = [];
  const err = (m) => e.push(`style.json: ${m}`);
  const at = (o, path) => path.split('.').reduce((a, k) => (a === undefined || a === null ? undefined : a[k]), o);
  const isN = (v) => typeof v === 'number' && Number.isFinite(v);
  const S = 'render3d.ui.steps';
  for (const k of ['icon_thick_u', 'star_thick_u', 'panel_lift_u', 'content_lift_u', 'text_lift_u', 'collection_plaque_lift_u']) {
    const v = at(style, `${S}.${k}`);
    if (!(isN(v) && v > 0)) err(`${S}.${k}: нужно число > 0`);
  }
  const back = at(style, `${S}.collection_back_u`);
  if (!(isN(back) && back < 0)) err(`${S}.collection_back_u: нужно число < 0 (задник за передом полки)`);
  for (const p of ['geometry.layouts.top_bar.chip_inset_px', 'geometry.layouts.slot_hint.lift_px']) {
    const v = at(style, p);
    if (!(isN(v) && v > 0)) err(`${p}: нужно число > 0`);
  }
  for (const o of ['portrait', 'landscape']) {
    for (const k of ['plaque_x_px', 'plaque_below_px', 'plaque_row_dy_px']) {
      const v = at(style, `geometry.layouts.${o}.collection.${k}`);
      if (!(isN(v) && v >= 0)) err(`geometry.layouts.${o}.collection.${k}: нужно число ≥ 0 (ключ обязателен)`);
    }
  }
  return e;
}

/** goal_banner.size_px = размер модели плашки в каталоге (w_u, h_u × px_per_u), допуск 0,5 px (решение Ильяса 24.11.2026) */
export function checkGoalBannerSize(style, files) {
  const gb = style?.geometry?.layouts?.goal_banner;
  const k = style?.geometry?.px_per_u;
  if (!gb || typeof gb.model !== 'string' || !(typeof k === 'number' && k > 0)) return [];
  const m = files.map((f) => f.catalog?.models?.[gb.model]).find(Boolean);
  if (!m) return [`style.json: goal_banner.model «${gb.model}»: нет в каталоге моделей`];
  if (!Array.isArray(gb.size_px) || gb.size_px.length !== 2) return []; // тип проверяет checkStyleNumbers
  const want = [m.w_u * k, m.h_u * k];
  const tol = 0.5;
  return gb.size_px.some((v, i) => !(Math.abs(v - want[i]) <= tol))
    ? [`style.json: goal_banner.size_px [${gb.size_px}] ≠ размер модели ${gb.model} (${want.map((x) => x.toFixed(1))} px = w_u, h_u × px_per_u ${k}), допуск ${tol} px`]
    : [];
}
