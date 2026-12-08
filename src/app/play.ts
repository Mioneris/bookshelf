import { CanvasTexture, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { config } from '../data/config';
import { style } from '../data/style';
import { Match } from '../domain/match';
import { rewardButtons } from '../domain/rewardButtons';
import { evalLevel } from '../domain/score';
import { goalGauge } from '../domain/gauge';
import { junctions } from '../domain/junctions';
import { glowSeams, type GlowItem } from '../layout/junctionGlow';
import { chipExample } from '../layout/goalExample';
import { JunctionGlow } from '../scene/junctionGlow';
import { skin } from '../domain/skin';
import { t } from '../i18n/strings';
import { hitRectCss, separate } from '../layout/hud';
import type { Rect } from '../layout/layout';
import type { AnalyticsPort, PlatformPort } from '../platform/ports';
import type { InputGuard } from '../platform/inputGuard';
import type { PauseGate } from '../platform/pauseGate';
import type { AdsPort } from '../platform/ports';
import { splitRewardLabel } from '../layout/hud';
import { requestReward } from './rewards';
import { DEPTH, U } from '../scene/coords';
import { smootherstep } from '../scene/flight';
import { Fx, Glow } from '../scene/fx';
import { Hud, type HudGoal, type HudState } from '../scene/hud';
import { trayScreenRect } from '../data/trayScreen';
import { Game, layoutData } from './game';
import { handProgress, inRect, nearTimeline, pickOnTier, tierAtY, type PickItem } from './inputMath';
import { CUE_BED, CUE_DUST, CUE_FINALE, CUE_PLACE, CUE_REFUSE, finaleChimeAtMs } from '../audio/cues';
import { MotionShake } from './shake';
import { backOf, buildSpecs, neatSlots, toShelfSlots } from './specs';
import type { ThemeId } from '../data/style';

const PXU = style.geometry.px_per_u;
interface InHandV23 { lift_ms: number; from_depth_u: { shelf: number; tray: number }; scale_from: number; scale_to: number; shadow: { offset_px: [number, number]; alpha: number; blur_px: number; depth_u: number } }
const IHV = (style.geometry as unknown as { in_hand_v23?: InHandV23 }).in_hand_v23;
const HAND_DEPTH = (style.render3d.depth_u as { hand_front_v23?: number }).hand_front_v23 ?? style.render3d.depth_u.hand_drag;

/** Намерения игрока, которые решает оболочка (поток экранов, сейв, розыгрыш). */
export interface PlayEvents {
  pause(): void;
  sound(): void;
  next(): void;
  again(): void;
  /** уровень пройден (stars ≥ 1): результат уже показан */
  finished(level: number, stars: number): void;
  /** конец обучения (ур. 1 пройден) */
  tutorialEnd(): void;
  /** звуковой эффект по событию партии (имя из config.json → audio.sfx) */
  cue(name: string): void;
}

export interface PlayDeps {
  analytics: AnalyticsPort;
  platform: PlatformPort;
  ads: AdsPort;
  guard: InputGuard;
  pause: PauseGate;
  now: () => number;
  events: PlayEvents;
  isMuted: () => boolean;
}

export interface LevelStat {
  runs: number;
  stars: number[];
  lastMs: number;
  lastMoves: number;
}

type Btn = 'primary' | 'adHint' | 'adReshake' | 'pause' | 'sound' | 'next' | 'again';

const newSeed = (): number => (Math.random() * 4294967296) >>> 0;

/** Партия: домен (Match) + сцена + физика + ввод. Поток экранов, сейв и розыгрыш — в оболочке (shell.ts). */
export class Play {
  readonly match = new Match({ domain: config, levels: config.levels });
  readonly stats: Record<number, LevelStat> = {};
  /** dev-панель замеров подписывается */
  onStat?: (level: number, s: LevelStat) => void;
  /** оболочка выключает ввод и интерфейс партии вне игры */
  private on = true;
  get enabled(): boolean {
    return this.on;
  }
  set enabled(v: boolean) {
    this.on = v;
    this.hintLines.visible = v;
    if (this.fx) this.fx.group.visible = v;
    if (this.hud) this.hud.group.visible = v;
    if (this.seams) {
      this.seams.group.visible = v;
      if (!v) this.seams.clear();
    }
  }
  /** пауза: цикл и ввод стоят, интерфейс виден */
  frozen = false;
  /** обучение ур. 1: рука и подсветка по порядку */
  tutorial = false;
  hud!: Hud;
  private fx!: Fx;
  private glow!: Glow;
  /** свет верных стыков (R-48, R-49) */
  private seams!: JunctionGlow;
  /** предметы, которые ещё едут на место (id → clockMs конца привязки): их стыки светятся после привязки */
  private snapping = new Map<number, number>();
  private readonly motion: MotionShake;
  private readonly hintLines = new Group();
  private liftAt = 0;
  private liftFrom = 0;
  private handShadow: Mesh | null = null;
  private hintGroups: Group[] = [];
  private pointer: { x: number; y: number; id: number } | null = null;
  private down: Btn | null = null;
  private moves = 0;
  private firstGrabAt: number | null = null;
  private finaleMs = -1;
  /** финальный звук (★★★) уже запущен в этом финале */
  private finaleChimed = false;
  private bannerUntil = 0;
  private highlightUntil = 0;
  private highlight = new Set<string>();
  private resultShown = 0;
  private adBusy = false;
  /** какие награды сейчас нарисованы (места фиксированы, нажимаются только нарисованные) */
  private rewardsShown = { hint: false, reshake: false };
  private frameMs = 16;
  private clockMs = 0;
  private lastOrient = '';
  private hints: { id: number; tier: number; x: number }[] = [];
  /** на экране метка подсказки книги в руке: гаснет, когда книгу отпустили (вернули, поставили, отменили) */
  private markHeld = false;
  private lastStarAt = 0;
  private handModel: Group | null = null;
  private tutKey = '';

  constructor(private readonly game: Game, private readonly deps: PlayDeps) {
    this.motion = new MotionShake(config.shake, () => this.shake());
  }

  get level(): number {
    return this.match.level;
  }

  /** R-33: поверх панели результата открыто «Крупно» — нажатия закрыты, текст панели не рисуется (ставит оболочка) */
  covered = false;

  get blocked(): boolean {
    return this.deps.pause.paused || this.frozen || !this.enabled || this.covered;
  }

  /** результат на экране (панель Hud) */
  get resultOpen(): boolean {
    return this.finaleMs >= style.motion.finale.stars_from_ms;
  }

  get stars(): number {
    return this.match.stars;
  }

  async init(): Promise<void> {
    const g = this.game;
    this.hud = new Hud(g.stage, layoutData);
    this.fx = new Fx(g.stage);
    this.fx.still = g.detMode;
    this.glow = new Glow(g.stage);
    this.seams = new JunctionGlow(g.stage);
    g.stage.root.add(this.hintLines);
    g.hooks.onImpact = (xu, yu) => {
      const l = g.layout;
      if (l.trayV12) {
        const [px, py] = g.stage.trayToLayoutPx(xu, yu, 0);
        this.fx.puff(px, py);
        return;
      }
      const tr = l.zones.tray;
      const zs = l.zoneScale;
      this.fx.puff(tr[0] + tr[2] / 2 + xu * PXU * zs, tr[1] + tr[3] - style.render3d.tray.wall_u * PXU * zs - yu * PXU * zs);
    };
    g.onStep(() => this.frame());
    const c = g.canvas0;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e, false));
    c.addEventListener('pointercancel', (e) => this.onUp(e, true));
    c.addEventListener('lostpointercapture', (e) => this.onUp(e, true));
    this.motion.startPassive();
  }

  // ---------- уровень ----------
  /** Открыть уровень (dev ?level=N, «Дальше» после правок и т.п.): новый набор. */
  async startLevel(level: number): Promise<void> {
    this.match.startLevel(level, newSeed(), newSeed());
    await this.afterStart();
  }

  private async afterStart(): Promise<void> {
    const m = this.match;
    const lv = config.levels.find((l) => l.id === m.level)!;
    const theme = skin(m.level, config.levels, style.theme_families) as ThemeId;
    await this.game.setTheme(theme);
    this.game.setTiers(lv.tiers);
    this.loadSet();
    this.game.items!.snapMs = config.input.snap_ms;
    this.resetView();
    this.deps.analytics.send('level_start', { level: m.level });
    this.deps.platform.levelStarted(m.level);
  }

  private loadSet(): void {
    const m = this.match;
    const specs = buildSpecs(this.game.lib, m.allItems());
    this.game.setItems(specs, toShelfSlots(m.slots(), m.setSeed));
  }

  private resetView(): void {
    this.moves = 0;
    this.firstGrabAt = null;
    this.finaleMs = -1;
    this.finaleChimed = false;
    this.resultShown = 0;
    this.bannerUntil = 0;
    this.highlightUntil = 0;
    this.highlight.clear();
    this.clearHints();
    this.glow.stop();
    this.seams.clear();
    this.snapping.clear();
    this.fx.clear();
    this.pointer = null;
    this.tutKey = '';
    this.setHand(false);
  }

  /** dev (панель замеров): расставить книги по эталону и нажать «Готово» — для проверки экранов. */
  devSolve(): void {
    if (!__MEASURE__) return;
    const m = this.match;
    if (m.phase !== 'sorting') return;
    for (const sl of m.tutorialHints(999)) {
      if (!m.grab(sl.itemId)) continue;
      this.game.hideFromTray(sl.itemId);
      m.drop(sl.tier, Infinity);
    }
    this.relayoutShelf();
    this.finish();
  }

  // ---------- команды ----------
  shake(): void {
    const m = this.match;
    if (this.blocked || !m.shake()) return;
    // в ландшафте сначала ящик едет обратно (450 мс): звук и брызги — в начале самой встряски
    this.game.shake(m.orderSeed, () => this.onShakeBegin());
  }

  private onShakeBegin(): void {
    this.deps.events.cue('shelf_shake');
    // TODO(gate): рывок стеллажа в коде не выделен (качка — синусоида), пыль играет один раз на старте встряски; вопрос в отчёт
    this.deps.events.cue(CUE_DUST);
    this.deps.events.cue(CUE_BED); // сыпучий фон кучи: один раз на встряску со стартом падения
    this.fx.lite = this.game.stage.profileName !== 'full';
    this.fx.shakeBurst(this.game.layout);
  }

  /** Выход из уровня (в меню): подсветка, свечение финала и частицы убираются. */
  leave(): void {
    this.resetView();
  }

  /** «Ещё раз» и «Заново»: тот же набор, куча из снимка, без встряски. До встряски снимка нет — уровень начинается с тем же набором. */
  restart(): void {
    const m = this.match;
    if (!this.game.snapshot) {
      m.startLevel(m.level, m.setSeed, m.orderSeed);
      this.loadSet();
      this.resetView();
      this.deps.analytics.send('level_start', { level: m.level });
      this.deps.platform.levelStarted(m.level);
      return;
    }
    m.again();
    this.game.restoreSnapshot();
    for (const [id, p] of m.slots()) this.game.items?.setShelf(id, { ...p, back: backOf(m.setSeed, id) });
    this.resetView();
    this.deps.analytics.send('level_start', { level: m.level });
    this.deps.platform.levelStarted(m.level);
  }

  private finish(byButton = false): void {
    const m = this.match;
    const r = m.done();
    if (r.kind === 'blocked') {
      if (byButton) this.deps.events.cue('ui_click');
      return;
    }
    if (r.kind === 'almost') {
      // Ф3е-6: < 1★ — звук отказа (слот audio.refuse_sound), плашка и подсветка целей; правила не меняются
      if (byButton) this.deps.events.cue(CUE_REFUSE);
      this.highlight = new Set(r.missing);
      ({ bannerUntil: this.bannerUntil, highlightUntil: this.highlightUntil } = nearTimeline(this.clockMs, config.ui.near_banner_ms, config.ui.near_highlight_ms));
      return;
    }
    if (byButton) this.deps.events.cue('ui_click');
    const ms = this.firstGrabAt === null ? 0 : this.deps.now() - this.firstGrabAt;
    const st = (this.stats[m.level] ??= { runs: 0, stars: [], lastMs: 0, lastMoves: 0 });
    st.runs++;
    st.stars.push(r.stars);
    st.lastMs = ms;
    st.lastMoves = this.moves;
    this.onStat?.(m.level, st);
    this.deps.analytics.send('level_end', { level: m.level, stars: r.stars });
    if (r.passed) {
      this.deps.platform.levelCompleted(m.level);
      this.deps.events.finished(m.level, r.stars);
    }
    this.finaleMs = 0;
    this.finaleChimed = false;
    this.resultShown = 0;
    this.glow.start(style.motion.finale.glow_by_stars[Math.min(3, r.stars)]!); // R-21: доля warm_alpha по звёздам — из данных
    // блик и подскок волной по книгам в порядке чтения цели
    const F = style.motion.finale;
    let i = 0;
    for (const row of m.shelf) for (const it of row) this.game.items?.hop(it.id, F.wave_delay_ms + F.wave_step_ms * i++);
  }

  /** Награда за рекламу: показ через AdFlow; выдаётся только после rewarded и когда сцена снова активна. */
  private async askReward(kind: 'hint' | 'reshake'): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    try {
      const ok = await requestReward(this.deps, kind);
      if (!ok || this.blocked) return;
      if (kind === 'hint') this.match.hint(); // слоты не светятся: метка — на следующих взятых книгах (tryGrab)
      else if (this.match.reshake(newSeed())) {
        this.clearHints();
        const lv = config.levels.find((l) => l.id === this.match.level)!;
        const specs = buildSpecs(this.game.lib, this.match.allItems());
        this.game.setItems(specs, neatSlots(this.match.set, lv.tiers, config));
        // новый набор подменяется в начале обратного переезда (TODO(gate): безопасное значение, вопрос в отчёт)
        this.game.shake(this.match.orderSeed, () => this.onShakeBegin());
      }
    } finally {
      this.adBusy = false;
    }
  }

  // ---------- подсказка ----------
  private showHints(slots: { itemId: number; tier: number; index: number }[]): void {
    this.clearHints();
    const cap = config.geometry.tier_cap_u;
    for (const s of slots) {
      const row = this.match.shelf[s.tier] ?? [];
      let x = -cap / 2;
      for (let i = 0; i < Math.min(s.index, row.length); i++) x += row[i]!.w;
      this.hints.push({ id: s.itemId, tier: s.tier, x });
      const g = this.game.stage.lib.instance('ui_insert_line');
      g.matrixAutoUpdate = false;
      this.hintLines.add(g);
      this.hintGroups.push(g);
    }
  }
  private clearHints(): void {
    this.tutKey = '';
    this.markHeld = false;
    this.hints = [];
    for (const g of this.hintGroups) this.hintLines.remove(g);
    this.hintGroups = [];
  }
  private hintPos(i: number): [number, number] {
    const st = this.game.stage;
    const l = st.layout!;
    const sh = l.zones.shelf;
    const zs = l.worldScale;
    const h = this.hints[i]!;
    const cx = sh[0] + sh[2] / 2 + st.shelfOffsetPx[0];
    return [cx + h.x * PXU * zs, sh[1] + (h.tier + 1) * style.geometry.tier_pitch_px * zs - style.geometry.layouts.slot_hint.lift_px * zs];
  }
  private placeHints(): void {
    const st = this.game.stage;
    if (!st.layout) return;
    this.hints.forEach((_, i) => {
      const [x, y] = this.hintPos(i);
      this.hintGroups[i]!.matrix.copy(st.layerMatrix([x, y], DEPTH.shelf_front + 2, st.layout!.worldScale));
      this.hintGroups[i]!.matrixWorldNeedsUpdate = true;
    });
    this.placeHand();
  }

  // ---------- обучение ур. 1 ----------
  private setHand(on: boolean): void {
    if (on && !this.handModel) {
      this.handModel = this.game.stage.lib.instance('icon_hand');
      this.handModel.matrixAutoUpdate = false;
      this.hintLines.add(this.handModel);
    }
    if (this.handModel) this.handModel.visible = on;
  }
  /** Призрачная рука тянет первую книгу из лотка в светящийся слот (в ландшафте путь идёт справа налево — лоток справа). */
  private placeHand(): void {
    const st = this.game.stage;
    const l = st.layout;
    const show = this.tutorial && this.hints.length > 0 && this.moves === 0 && this.match.hand === null && !this.frozen;
    this.setHand(show);
    if (!show || !l || !this.handModel) return;
    const tr = trayScreenRect(l);
    const from: [number, number] = [tr[0] + tr[2] / 2, tr[1] + tr[3] * 0.55];
    const to = this.hintPos(0);
    const e = handProgress(this.clockMs, config.tutorial.hand_period_ms, config.tutorial.hand_pause);
    const ease = e * e * (3 - 2 * e);
    const x = from[0] + (to[0] - from[0]) * ease;
    const y = from[1] + (to[1] - from[1]) * ease;
    const D = style.render3d.depth_u;
    this.handModel.matrix.copy(st.layerMatrix([x, y], (D as { tutorial_hand_front_v23?: number }).tutorial_hand_front_v23 ?? D.hand_drag + D.tutorial_hand_lift, (l.zoneScale * style.ui.icons.use_px.hand) / style.ui.icons.size_px));
    this.handModel.matrixWorldNeedsUpdate = true;
  }
  /** Следующий слот по порядку эталона, бесплатно, пока книги остались в лотке. Решено Ильясом 17.11.2026: подсветка по одному по порядку, следующая — после постановки предыдущей. */
  private updateTutorial(): void {
    const m = this.match;
    if (!this.tutorial || this.frozen) return;
    if (m.phase !== 'sorting' || m.hand !== null) return;
    const slot = m.tutorialHints(1)[0];
    const key = slot ? `${slot.itemId}:${slot.tier}:${slot.index}` : '';
    if (key === this.tutKey) return;
    this.clearHints();
    this.tutKey = key;
    if (slot) this.showHints([slot]);
  }

  // ---------- стыки ----------
  /** Свет стыков открыт: show after, уровень ≥ from_level, ввод открыт после встряски, до «Готово» (spec «Стыки: живой отклик»). */
  private seamsOpen(): boolean {
    const J = config.junction;
    return this.on && J.show === 'after' && this.match.level >= J.from_level && this.match.phase === 'sorting' && this.finaleMs < 0;
  }

  /**
   * Пересчёт по текущей полке домена: предмет в руке на полке не стоит, поэтому предпросмотра нет,
   * а стык бывших соседей появляется сразу. Стыки предмета, который ещё едет на место, ждут конца привязки.
   */
  private updateSeams(dt: number): void {
    const st = this.game.stage;
    if (!st.layout) return;
    for (const [id, until] of this.snapping) if (this.clockMs >= until) this.snapping.delete(id);
    const m = this.match;
    const lv = config.levels.find((l) => l.id === m.level)!;
    const list = this.seamsOpen() ? junctions(m.shelf, lv.goals, config).filter((j) => !this.snapping.has(m.shelf[j.a[0]]![j.a[1]]!.id) && !this.snapping.has(m.shelf[j.b[0]]![j.b[1]]!.id)) : [];
    const rows: GlowItem[][] = m.shelf.map((row) => row.map((it) => ({ w: it.w, small: it.kind === 'item', hgt: Math.max(0, it.hgt), id: it.id })));
    const J = style.render3d.junction_v26;
    this.seams.setProfile(st.profileName);
    this.seams.set(glowSeams(rows, list, config.geometry.tier_cap_u, style.geometry.height_px, J.height_k));
    this.seams.update(dt / 1000, st.layout);
  }

  // ---------- кадр ----------
  private frame(): void {
    const g = this.game;
    const m = this.match;
    const dt = g.lastFrameMs;
    this.frameMs = dt;
    if (this.frozen) {
      this.hud.update(g.layout, this.hudState(), 0);
      return;
    }
    this.clockMs += dt;
    if (m.phase === 'shaking' && g.tray.bodies.size > 0) m.released();
    // ввод открывается в max(shake.fall_ms, старт переезда + forward_ms): в ландшафте — когда ящик доехал (spec «Завал в лотке»)
    if (m.phase === 'falling' && g.phase === 'heap' && g.tray.clockMs >= config.shake.fall_ms && !g.inputLocked) m.settled();
    if ((this.deps.pause.paused || !this.enabled) && m.hand !== null) this.cancelGesture();
    if (this.lastOrient && this.lastOrient !== g.layout.orientation && m.hand !== null) this.cancelGesture();
    this.lastOrient = g.layout.orientation;
    if (m.hand !== null && this.pointer) this.updateHand();
    else if (this.handShadow) this.handShadow.visible = false;
    this.fx.update(dt);
    this.glow.update(dt, g.layout);
    this.updateSeams(dt);
    if (this.markHeld && m.hand === null) this.clearHints();
    this.updateTutorial();
    this.placeHints();

    // финал: после stars_from_ms появляется результат, звёзды по очереди
    const F = style.motion.finale;
    if (this.finaleMs >= 0) {
      this.finaleMs += dt;
      // колокольчики финала — на ★★★, вместе с блик-волной (она стартует через wave_delay_ms); на ★ и ★★ тишина
      const chimeAt = finaleChimeAtMs(m.stars, F.wave_delay_ms);
      if (!this.finaleChimed && chimeAt !== null && this.finaleMs >= chimeAt) {
        this.finaleChimed = true;
        this.deps.events.cue(CUE_FINALE);
      }
      if (this.finaleMs >= F.stars_from_ms) {
        const shown = Math.min(m.stars, Math.floor((this.finaleMs - F.stars_from_ms) / F.stars_step_ms) + 1);
        if (shown !== this.resultShown) {
          this.lastStarAt = this.finaleMs;
          if (shown > this.resultShown) this.deps.events.cue(`star_${Math.min(3, shown)}`);
        }
        this.resultShown = shown;
      }
    }
    this.hud.update(g.layout, this.hudState(), dt);
  }

  private goalsView(): HudGoal[] {
    const lv = config.levels.find((l) => l.id === this.match.level)!;
    const ev = evalLevel(lv, this.match.shelf, config);
    // пустая полка (после встряски) показывает 0 %, а не «100 % — пар нет»
    const empty = this.match.phase !== 'ready' && this.match.shelf.flat().filter((it) => it.kind !== 'item').length < 2;
    return lv.goals.map((goal) => {
      // уют на чипе — доля от порога ★★★ (spec «Уют на чипе»); оценка и звёзды прежние
      const gauge = goalGauge(goal.id, empty ? 0 : (ev.scores[goal.id] ?? 0), lv.stars);
      return {
        id: goal.id,
        score: gauge.value,
        notches: gauge.notches,
        highlight: this.highlight.has(goal.id) && this.clockMs < this.highlightUntil,
        example: chipExample(goal),
      };
    });
  }

  private hudState(): HudState {
    const m = this.match;
    const ready = m.phase === 'ready';
    const sorting = m.phase === 'sorting';
    const done = sorting && m.canDone();
    // три кнопки в ряд (R-17): места фиксированы, взятая награда исчезает; без поддержки rewarded обеих нет
    const rb = rewardButtons({ supported: this.deps.ads.isRewardedSupported, phase: m.phase, handHeld: m.hand !== null, hintUsed: m.hintUsed, reshakeUsed: m.reshakeUsed });
    const rewards: HudState['rewards'] = {
      hint: rb.hint && { lines: splitRewardLabel(t('ui.ad_hint')), active: rb.hint.active },
      reshake: rb.reshake && { lines: splitRewardLabel(t('ui.ad_reshake')), active: rb.reshake.active },
    };
    this.rewardsShown = { hint: !!rewards.hint, reshake: !!rewards.reshake };
    const showResult = this.finaleMs >= style.motion.finale.stars_from_ms;
    return {
      goals: this.goalsView(),
      primary: ready ? 'shake' : 'done',
      primaryActive: ready || done,
      primaryPulse: ready || (done && m.hand === null),
      rewards,
      banner: this.clockMs < this.bannerUntil ? t('ui.almost') : null,
      muted: this.deps.isMuted(),
      labels: { shake: t('ui.shake'), done: t('ui.done') },
      result: showResult ? { stars: m.stars, shown: this.resultShown, sinceLastMs: this.finaleMs - this.lastStarAt, goals: this.goalsView(), covered: this.covered } : null,
      resultLabels: { next: t('ui.next'), again: t('ui.again') },
    };
  }

  // ---------- ввод ----------
  private css(e: PointerEvent): [number, number] {
    const r = this.game.canvas0.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private buttons(): { id: Btn; css: Rect }[] {
    const l = this.game.layout;
    const h = this.hud.hitRects();
    const min = style.render3d.ui.min_hit_css_px;
    const result = this.finaleMs >= style.motion.finale.stars_from_ms;
    const list: { id: Btn; r: Rect }[] = result
      ? [
          { id: 'next', r: h.next },
          { id: 'again', r: h.again },
        ]
      : [
          { id: 'pause', r: h.pause },
          { id: 'sound', r: h.sound },
          ...(this.rewardsShown.hint ? [{ id: 'adHint' as const, r: h.adHint }] : []),
          ...(this.rewardsShown.reshake ? [{ id: 'adReshake' as const, r: h.adReshake }] : []),
          { id: 'primary', r: h.primary },
        ];
    const css = separate(list.map((b) => hitRectCss(b.r, l.k, min)));
    return list.map((b, i) => ({ id: b.id, css: css[i]! }));
  }

  private hit(x: number, y: number): Btn | null {
    for (const b of this.buttons()) if (inRect(b.css, x, y)) return b.id;
    return null;
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    const now = this.deps.now();
    if (this.blocked || this.deps.guard.blocked(now) || this.pointer) return;
    const [x, y] = this.css(e);
    this.game.canvas0.setPointerCapture(e.pointerId);
    this.pointer = { x, y, id: e.pointerId };
    const b = this.hit(x, y);
    if (b) {
      this.down = b;
      return;
    }
    this.down = null;
    if (this.match.phase === 'sorting' && this.match.hand === null) this.tryGrab(x, y);
  }

  private onMove(e: PointerEvent): void {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const [x, y] = this.css(e);
    this.pointer.x = x;
    this.pointer.y = y;
  }

  private onUp(e: PointerEvent, cancelled: boolean): void {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const [x, y] = this.css(e);
    const p = this.pointer;
    this.pointer = null;
    if (this.match.hand !== null) {
      if (cancelled) this.restoreHand();
      else this.dropHand(x, y);
      return;
    }
    const down = this.down;
    this.down = null;
    if (!cancelled && down && this.hit(x, y) === down) this.press(down);
    void p;
  }

  private press(b: Btn): void {
    const m = this.match;
    const reward = b === 'adHint' ? this.hudState().rewards.hint : b === 'adReshake' ? this.hudState().rewards.reshake : null;
    const dead = (b === 'adHint' || b === 'adReshake') && !reward?.active;
    // «Готово» в сортировке озвучивает finish(): done() нельзя вызвать дважды (фиксирует результат), а звук зависит от него (Ф3е-6)
    const finishing = b === 'primary' && m.phase === 'sorting';
    if (b !== 'sound' && !dead && !finishing) this.deps.events.cue('ui_click');
    if (b === 'primary') {
      if (m.phase === 'ready') {
        void this.motion.requestFromGesture();
        this.shake();
      } else if (m.phase === 'sorting') this.finish(true);
    } else if ((b === 'adHint' || b === 'adReshake') && m.phase === 'sorting' && m.hand === null) {
      const which = b === 'adHint' ? 'hint' : 'reshake';
      if (this.hudState().rewards[which]?.active) void this.askReward(which);
    } else if (b === 'next') this.deps.events.next();
    else if (b === 'again') this.deps.events.again();
    else if (b === 'pause') this.deps.events.pause();
    else if (b === 'sound') this.deps.events.sound();
  }

  /** Поворот, потеря касания, пауза: предмет возвращается туда, откуда взят. */
  cancelGesture(): void {
    this.pointer = null;
    this.down = null;
    if (this.match.hand !== null) this.restoreHand();
  }

  // ---------- геометрия полки ----------
  private shelfBox(): { cx: number; top: number; zs: number; left: number; right: number } {
    const l = this.game.layout;
    const sh = l.zones.shelf;
    return { cx: sh[0] + sh[2] / 2, top: sh[1], zs: l.worldScale, left: sh[0], right: sh[0] + sh[2] };
  }
  /** css px → ярус и X в u от центра стеллажа (ярус null — вне ярусов). */
  private shelfPoint(xCss: number, yCss: number): { tier: number | null; xu: number; yPx: number } {
    const l = this.game.layout;
    const b = this.shelfBox();
    const lx = xCss / l.k;
    const ly = yCss / l.k;
    const yPx = (ly - b.top) / b.zs;
    const inside = lx >= b.left && lx <= b.right;
    const tier = inside ? tierAtY(yPx, this.match.shelf.length, style.geometry.tier_pitch_px) : null;
    return { tier, xu: (lx - b.cx) / b.zs / PXU, yPx };
  }

  private tryGrab(xCss: number, yCss: number): void {
    const m = this.match;
    const p = this.shelfPoint(xCss, yCss);
    let id: number | null = null;
    let fromShelf = false;
    if (p.tier !== null) {
      const slots = m.slots();
      const items: PickItem[] = (m.shelf[p.tier] ?? []).map((it) => ({ id: it.id, x: slots.get(it.id)!.x, w: it.w }));
      id = pickOnTier(items, p.xu, config.input.pick_min_u);
      fromShelf = id !== null;
    }
    if (id === null) {
      id = this.game.pickBody(xCss, yCss);
      if (id !== null && m.trayIds.indexOf(id) < 0) id = null;
    }
    if (id === null || !m.grab(id)) return;
    this.deps.events.cue('book_grab');
    if (this.firstGrabAt === null) this.firstGrabAt = this.deps.now();
    this.clearHints();
    this.liftAt = this.clockMs;
    this.liftFrom = IHV ? (fromShelf ? IHV.from_depth_u.shelf : IHV.from_depth_u.tray) : HAND_DEPTH;
    if (!fromShelf) this.game.hideFromTray(id);
    else this.relayoutShelf(id);
    this.updateHand();
    const mark = m.hintMark();
    if (mark) {
      this.showHints([mark]);
      this.markHeld = true;
    }
  }

  /** Позиции всех предметов яруса по домену; плавная привязка. */
  private relayoutShelf(skip?: number): void {
    const m = this.match;
    for (const [id, s] of m.slots()) {
      if (id === skip) continue;
      this.game.items?.setShelf(id, { ...s, back: backOf(m.setSeed, id) }, false);
    }
  }

  private handMatrix(): Matrix4 {
    const l = this.game.layout;
    const p = this.pointer!;
    const id = this.match.hand!;
    const box = this.game.items!.boxOf(id);
    const rot = style.geometry.in_hand.rot_deg;
    const sc = style.geometry.in_hand.scale;
    let depth = HAND_DEPTH;
    let scl = sc;
    let lift = 1;
    if (IHV) {
      lift = smootherstep((this.clockMs - this.liftAt) / IHV.lift_ms);
      depth = this.liftFrom + (HAND_DEPTH - this.liftFrom) * lift;
      scl = IHV.scale_from + (IHV.scale_to - IHV.scale_from) * lift;
    }
    this.placeHandShadow(p.x / l.k, p.y / l.k, lift, box, rot, scl);
    const m = this.game.stage.layerMatrix([p.x / l.k, p.y / l.k], depth, l.worldScale * scl);
    m.multiply(new Matrix4().makeRotationZ((rot * Math.PI) / 180));
    m.multiply(new Matrix4().makeTranslation(0, -(box[1] / 2) * U, 0));
    return m;
  }

  /** Тень книги в руке: мягкое пятно позади книги, со смещением и прозрачностью по ходу выезда (in_hand_v23.shadow) */
  private placeHandShadow(xPx: number, yPx: number, lift: number, box: [number, number, number], rotDeg: number, scl: number): void {
    if (!IHV) return;
    const st = this.game.stage;
    if (!this.handShadow) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 6, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      const mat = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
      this.handShadow = new Mesh(new PlaneGeometry(1, 1), mat);
      this.handShadow.matrixAutoUpdate = false;
      this.hintLines.add(this.handShadow);
    }
    const sh = IHV.shadow;
    const mat = this.handShadow.material as MeshBasicMaterial;
    mat.opacity = sh.alpha * lift;
    const l = st.layout!;
    const w = (box[0] + 2 * sh.blur_px / PXU) * U * scl;
    const h = (box[1] + 2 * sh.blur_px / PXU) * U * scl;
    const m = st.layerMatrix([xPx + sh.offset_px[0] * l.zoneScale, yPx + sh.offset_px[1] * l.zoneScale], sh.depth_u, l.worldScale);
    m.multiply(new Matrix4().makeRotationZ((rotDeg * Math.PI) / 180));
    m.multiply(new Matrix4().makeScale(w, h, 1));
    this.handShadow.matrix.copy(m);
    this.handShadow.matrixWorldNeedsUpdate = true;
    this.handShadow.visible = true;
  }

  private updateHand(): void {
    const id = this.match.hand;
    if (id === null || !this.pointer) return;
    this.game.items?.setFree(id, this.handMatrix());
  }

  private trayXu(xCss: number, yCss: number): number {
    const l = this.game.layout;
    if (l.trayV12) return this.game.trayXAt(xCss, yCss);
    const tr = l.zones.tray;
    return (xCss / l.k - (tr[0] + tr[2] / 2)) / l.zoneScale / PXU;
  }

  private dropHand(xCss: number, yCss: number): void {
    const m = this.match;
    const id = m.hand!;
    const origin = m.handOrigin;
    const p = this.shelfPoint(xCss, yCss);
    const res = m.drop(p.tier, p.xu);
    const items = this.game.items!;
    if (res.kind === 'placed') {
      this.deps.events.cue(CUE_PLACE); // audio.place_sound вместо book_snap
      this.moves++;
      items.setFree(id, null);
      const s = m.slots().get(id)!;
      items.setShelf(id, { ...s, back: backOf(m.setSeed, id) }, true);
      items.fly(id, p.xu, p.yPx);
      this.snapping.set(id, this.clockMs + config.input.snap_ms);
      this.relayoutShelf(id);
      const row = m.shelf[res.tier]!;
      if (row[res.index - 1]) items.jiggle(row[res.index - 1]!.id, -1);
      if (row[res.index + 1]) items.jiggle(row[res.index + 1]!.id, 1);
    } else if (res.kind === 'rejected') {
      this.deps.events.cue('book_return');
      // не помещается: возвращается откуда взят за input.reject_ms, ярус мягко подпрыгивает
      if (origin?.kind === 'shelf') {
        items.setFree(id, null);
        const s = m.slots().get(id)!;
        items.setShelf(id, { ...s, back: backOf(m.setSeed, id) }, true);
        items.fly(id, p.xu, p.yPx, config.input.reject_ms);
        this.snapping.set(id, this.clockMs + config.input.reject_ms);
        this.relayoutShelf(id);
        (m.shelf[p.tier ?? s.tier] ?? []).forEach((it, i) => items.jiggle(it.id, i % 2 ? 1 : -1));
      } else this.game.returnToTray(id, this.trayXu(xCss, yCss));
    } else {
      this.deps.events.cue('book_return');
      this.game.returnToTray(id, this.trayXu(xCss, yCss));
      this.relayoutShelf();
    }
  }

  private restoreHand(): void {
    const m = this.match;
    const id = m.hand!;
    const origin = m.handOrigin;
    m.cancel();
    this.deps.events.cue('book_return');
    const items = this.game.items!;
    if (origin?.kind === 'shelf') {
      items.setFree(id, null);
      const s = m.slots().get(id)!;
      items.setShelf(id, { ...s, back: backOf(m.setSeed, id) }, true);
      this.snapping.set(id, this.clockMs + config.input.snap_ms);
      this.relayoutShelf(id);
    } else this.game.returnToTray(id, 0);
  }
}

