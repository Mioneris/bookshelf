import { config } from '../data/config';
import { style } from '../data/style';
import { Flow, interstitialFor, isOpen, playLevel, type Cmd, type Effect, type FlowProgress } from '../domain/flow';
import { collectionComplete, editionIds, rareChance, rollRare } from '../domain/rare';
import { bannerFor } from '../domain/tutorial';
import { bannerExample, bannerExampleK, exampleSize, placeExample, type Example } from '../layout/goalExample';
import { exampleLook } from '../scene/hud';
import { getLang, setLang, t, type Lang } from '../i18n/strings';
import { hitRectCss, separate } from '../layout/hud';
import type { GameLayout } from '../layout/layout';
import { allDoneView, collectionView, confirmView, frameOf, loadingView, menuView, pauseView, resultExtrasView, revealOverPanelView, zoomView, type ShelfFamily } from '../layout/screens';
import { emptyView, type View } from '../layout/view';
import type { AdsPort, AnalyticsPort, PlatformPort } from '../platform/ports';
import { requestReward } from './rewards';
import type { InputGuard } from '../platform/inputGuard';
import type { PauseGate } from '../platform/pauseGate';
import type { Profile } from '../platform/profile';
import type { VolumeController } from '../platform/volume';
import { UiKit } from '../scene/ui';
import { goalBannerDepthU } from '../scene/coords';
import type { Game } from './game';
import { pickHit } from './inputMath';
import { revealActive, revealTap } from './reveal';
import { buildFamilies } from './collection';
import type { Play } from './play';
import { uiNumbers } from './uiNumbers';
import type { ScreenMode } from '../scene/stage';
import { trayDrawn } from '../scene/screenLight';

const FAMILIES = (style as unknown as { collection: { shelves: string[] } }).collection.shelves;
const LANGS: Lang[] = ['en', 'ru'];

export interface ShellDeps {
  game: Game;
  play: Play;
  profile: Profile;
  platform: PlatformPort;
  analytics: AnalyticsPort;
  volume: VolumeController;
  ads: AdsPort;
  guard: InputGuard;
  pause: PauseGate;
  now: () => number;
  /** звуковые эффекты */
  sfx: { play(name: string): void; stop(): void };
}

type OfferPhase = 'none' | 'offer' | 'revealed';

/** Оболочка: поток экранов (domain/flow), сейв, розыгрыш редкого, виды экранов и их ввод. Партию ведёт Play. */
export class Shell {
  readonly flow: Flow;
  readonly kit: UiKit;
  /** экран загрузки, пока не готов первый играбельный кадр */
  ready = false;
  loadProgress = 0;
  private langOpen = false;
  private banner: { text: string; example: Example; until: number } | null = null;
  private offer: { phase: OfferPhase; stars: number; family: string; chance: number; edition: string | null } = { phase: 'none', stars: 0, family: 'wood', chance: 0, edition: null };
  /** «Крупно» после «Открыть» (R-33): открыто, пока не нажали в любом месте */
  private reveal = false;
  private stageKey = '';
  private pending: string | null = null;
  private rewardBusy = false;
  /** interstitial в ходе: ввод закрыт, команда выполнится после показа */
  private interstitialBusy = false;
  private readonly progress: FlowProgress;

  constructor(private readonly d: ShellDeps) {
    this.progress = { stars: d.profile.stars, levelCount: config.levels.length, passStar: config.progress.pass_star };
    this.flow = new Flow(this.progress);
    this.flow.startLoading();
    this.kit = new UiKit(d.game.stage);
    const c = d.game.canvas0;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', () => (this.pending = null));
    d.game.onStep(() => this.frame());
  }

  /** События партии → поток экранов и сейв. */
  readonly events = {
    pause: (): void => this.send({ t: 'pause' }),
    sound: (): void => this.toggleSound(),
    next: (): void => this.send({ t: 'next' }),
    again: (): void => this.send({ t: 'again' }),
    finished: (level: number, stars: number): void => this.onFinished(level, stars),
    tutorialEnd: (): void => undefined,
    cue: (name: string): void => this.d.sfx.play(name),
  };

  isMuted = (): boolean => this.d.profile.save.settings.muted;

  /** Конец загрузки: первый запуск — сразу ур. 1; иначе меню. dev: старт с нужного уровня или экрана. */
  async begin(dev?: { level?: number; screen?: string }): Promise<void> {
    if (dev?.level) {
      this.flow.state = { screen: 'game', overlay: 'none', level: dev.level, zoom: null };
      await this.runEffects([{ k: 'startLevel', level: dev.level }]);
    } else if (dev?.screen === 'menu' || dev?.screen === 'collection') {
      this.flow.state = { screen: dev.screen, overlay: 'none', level: 1, zoom: null };
    } else {
      await this.runEffects(this.flow.send({ t: 'loaded' }));
    }
    this.loadProgress = 1;
    this.ready = true;
    this.sync();
  }

  // ---------- команды ----------
  private send(cmd: Cmd): void {
    if (this.interstitialBusy) return;
    const ad = interstitialFor(this.flow.state, cmd, this.progress);
    if (ad) {
      this.interstitialBusy = true;
      void this.d.ads.showInterstitial(ad).finally(() => {
        this.interstitialBusy = false;
        this.sendNow(cmd);
      });
      return;
    }
    this.sendNow(cmd);
  }

  private sendNow(cmd: Cmd): void {
    const before = this.flow.state;
    const fx = this.flow.send(cmd);
    this.sync();
    const after = this.flow.state;
    if (before.overlay !== 'pause' && after.overlay === 'pause') this.d.platform.levelPaused(after.level);
    if (before.overlay === 'pause' && after.overlay === 'none') this.d.platform.levelResumed(after.level);
    void this.runEffects(fx);
  }

  private async runEffects(fx: Effect[]): Promise<void> {
    for (const e of fx) {
      if (e.k === 'startLevel') {
        this.offer = { ...this.offer, phase: 'none' };
        await this.d.play.startLevel(e.level);
        this.d.play.tutorial = e.level === 1 && !this.d.profile.save.progress.tutorialDone;
        const b = bannerFor(e.level, this.d.profile.save.progress.seenGoals);
        if (b) {
          const goals = config.levels.find((lv) => lv.id === e.level)!.goals;
          this.banner = { text: t(b.text), example: bannerExample(b.key, goals), until: this.d.now() + config.ui.banner_ms };
          this.d.profile.goalSeen(b.key);
        } else this.banner = null;
      } else if (e.k === 'leaveLevel') {
        this.d.play.leave();
      } else if (e.k === 'restartLevel') {
        this.offer = { ...this.offer, phase: 'none' };
        this.d.play.restart();
      }
    }
    this.sync();
  }

  /** Ввод и заморозка партии по состоянию потока. */
  private sync(): void {
    const s = this.flow.state;
    const inGame = s.screen === 'game' || s.screen === 'result';
    this.d.play.enabled = this.ready && inGame;
    this.d.play.frozen = s.overlay !== 'none';
    const frozen = s.overlay === 'pause' || s.overlay === 'confirm_restart' || s.overlay === 'confirm_menu';
    if (frozen && !this.d.game.frozen) this.d.sfx.stop(); // заморозка посреди падения: фон кучи не доигрывается
    this.d.game.frozen = frozen;
  }

  private toggleSound(): void {
    const next = !this.isMuted();
    this.d.volume.set('player', next);
    void this.d.profile.muted(next);
    this.d.sfx.play('ui_click');
  }

  private onFinished(level: number, stars: number): void {
    void this.d.profile.result(level, stars);
    if (level === 1 && !this.d.profile.save.progress.tutorialDone) void this.d.profile.tutorialDone();
    const family = config.levels.find((l) => l.id === level)?.theme ?? 'wood';
    const coll = this.d.profile.save.collection;
    const chance = collectionComplete(coll, FAMILIES, config) ? 0 : rareChance(stars, coll, false, config);
    this.offer = { phase: chance > 0 ? 'offer' : 'none', stars, family, chance, edition: null };
    this.reveal = false;
    this.send({ t: 'finished', level, stars });
  }

  /** «Открыть» и «Реклама: двойной шанс»: один розыгрыш на результат. */
  private roll(doubled: boolean): void {
    const o = this.offer;
    if (o.phase !== 'offer') return;
    const r = rollRare(o.stars, o.family, FAMILIES, this.d.profile.save.collection, doubled, Math.random, config);
    void this.d.profile.roll(r.collection);
    this.offer = { ...o, phase: 'revealed', edition: r.edition };
    this.reveal = !!r.edition; // выпало — «Крупно»; нет — «Не выпало» в блоке, без затемнения
    if (r.edition) this.d.sfx.play('rare_drop');
    this.d.analytics.send('rare_roll', { level: this.flow.state.level, stars: o.stars, chance: Math.round(r.chance * 100), hit: r.edition ? 1 : 0, doubled: doubled ? 1 : 0 });
  }

  /** показ «Крупно» открыт: выпало издание, экран результата открыт, окон нет */
  private revealOpen(): boolean {
    const s = this.flow.state;
    return revealActive(this.reveal, { screen: s.screen, overlay: s.overlay, resultOpen: this.d.play.resultOpen, phase: this.offer.phase, edition: this.offer.edition });
  }

  private async askDouble(): Promise<void> {
    if (this.rewardBusy) return;
    this.rewardBusy = true;
    try {
      if (await requestReward(this.d, 'double_chance')) this.roll(true);
    } finally {
      this.rewardBusy = false;
    }
  }

  // ---------- нажатия ----------
  private hitTest(x: number, y: number): string | null {
    const l = this.d.game.layout;
    return pickHit(this.kit.hits, (rs) => separate(rs.map((r) => hitRectCss(r, l.k, style.render3d.ui.min_hit_css_px))), x, y);
  }
  private css(e: PointerEvent): [number, number] {
    const r = this.d.game.canvas0.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  private onDown(e: PointerEvent): void {
    if (!this.ready || this.d.pause.paused || this.d.guard.blocked(this.d.now())) return;
    this.pending = this.hitTest(...this.css(e));
  }
  private onUp(e: PointerEvent): void {
    const id = this.pending;
    this.pending = null;
    if (!id || !this.ready || this.d.pause.paused) return;
    if (this.hitTest(...this.css(e)) !== id) return;
    this.tap(id);
  }

  private tap(id: string): void {
    if (this.interstitialBusy) return;
    const s = this.flow.state;
    if (id === 'reveal_close') {
      this.reveal = revealTap(this.revealOpen(), id, this.reveal); // касание в любом месте → блок rare_kept
      return void this.d.sfx.play('ui_click');
    }
    if (id === 'sound') return this.toggleSound();
    this.d.sfx.play('ui_click');
    if (s.overlay === 'pause') return void (id === 'resume' ? this.send({ t: 'resume' }) : id === 'restart' ? this.send({ t: 'restart' }) : id === 'menu' && this.send({ t: 'toMenuFromPause' }));
    if (s.overlay === 'confirm_restart' || s.overlay === 'confirm_menu') return this.send({ t: id === 'confirm' ? 'confirm' : 'back' });
    if (s.overlay === 'zoom') return this.send({ t: 'closeZoom' });
    switch (s.screen) {
      case 'menu':
        if (this.langOpen) {
          this.langOpen = false;
          // решено Ильясом 17.11.2026: язык действует до перезагрузки и в сейв не пишется (язык — только platform.language)
          if (id.startsWith('lang:')) setLang(id.slice(5) as Lang);
          return;
        }
        if (id === 'play') return this.send({ t: 'play' });
        if (id === 'collection') return this.send({ t: 'collection' });
        if (id === 'lang') return void (this.langOpen = true);
        if (id.startsWith('level:')) return this.send({ t: 'pick', level: Number(id.slice(6)) });
        return;
      case 'collection':
        if (id === 'back') return this.send({ t: 'back' });
        if (id === 'play') return this.send({ t: 'play' });
        if (id.startsWith('edition:')) return this.send({ t: 'zoom', id: id.slice(8) });
        return;
      case 'allDone':
        if (id === 'to_menu') this.send({ t: 'toMenu' });
        return;
      case 'result':
        if (id === 'to_menu') return this.send({ t: 'toMenu' });
        if (id === 'rare_open') return this.roll(false);
        if (id === 'rare_ad') return void this.askDouble();
        return;
      default:
    }
  }

  // ---------- кадр ----------
  private owned(): string[] {
    return this.d.profile.save.collection.owned;
  }

  private families(): ShelfFamily[] {
    // мелочь яруса — по теме (style.json → geometry.layouts.collection_trinkets), всегда, место и масштаб прежние (R-33 б)
    return buildFamilies({
      families: FAMILIES,
      owned: this.owned(),
      trinkets: style.geometry.layouts.collection_trinkets,
      items: style.items.list,
      editionIds: (f) => editionIds(f, config),
      name: (f) => t(`theme.${f}`),
      back: (f) => (style.themes as Record<string, { back: string }>)[(style.theme_families as unknown as Record<string, string[]>)[f]![0]!]!.back,
    });
  }

  private lampFor(mode: ScreenMode, l: GameLayout): { pivotX: number; cord: number } | null {
    if (mode === 'game' || mode === 'result' || mode === 'pause') return null;
    const key = mode === 'collection' ? 'collection' : mode === 'loading' ? 'loading' : 'menu';
    const o = style.geometry.layouts[l.orientation] as unknown as Record<string, { lamp_pivot_x: number; lamp_cord_px: number; lamp_cord_px_v20?: number }>;
    const f = frameOf({ ref_screen: style.geometry.ref_screen, layouts: style.geometry.layouts } as never, l);
    // R-35 (v20): у «Моей полки» шнур короче (лампа не перед изданием) — lamp_cord_px_v20 вместо lamp_cord_px
    const cord = key === 'collection' ? o.collection!.lamp_cord_px_v20! : o[key]!.lamp_cord_px;
    return { pivotX: f.p(o[key]!.lamp_pivot_x, 0)[0], cord: cord * f.zs };
  }

  private frame(): void {
    const g = this.d.game;
    const l = g.layout;
    const s = this.flow.state;
    const data = { ref_screen: style.geometry.ref_screen, layouts: style.geometry.layouts } as never;
    const n = uiNumbers;
    const loading = !this.ready || s.screen === 'loading' || s.screen === 'boot';
    const inGame = !loading && (s.screen === 'game' || s.screen === 'result');
    const mode: ScreenMode = loading ? 'loading' : inGame && s.overlay !== 'none' ? 'pause' : s.screen === 'result' && this.d.play.resultOpen ? 'result' : inGame ? 'game' : s.screen === 'collection' ? 'collection' : 'menu';
    const lamp = this.lampFor(mode, l);
    const key = `${mode}|${lamp?.pivotX.toFixed(1)}|${lamp?.cord.toFixed(1)}`;
    if (key !== this.stageKey) {
      this.stageKey = key;
      g.stage.setScreen(mode, lamp);
    }
    const revealOpen = this.revealOpen();
    this.d.play.covered = revealOpen; // под затемнением нажатия и текст панели закрыты
    this.d.play.hud.group.visible = inGame;
    if (g.items) {
      g.items.group.visible = inGame;
      g.items.hideHeap = !trayDrawn(mode); // R-32: на результате куча не рисуется
    }

    let view: View | null = null;
    const muted = this.isMuted();
    if (loading) view = loadingView(data, l, this.loadProgress, n);
    else if (inGame) {
      if (s.overlay === 'pause') view = pauseView(data, l, { muted, labels: { resume: t('ui.continue'), restart: t('ui.restart'), menu: t('ui.menu') } }, n);
      else if (s.overlay === 'confirm_restart' || s.overlay === 'confirm_menu') {
        const r = s.overlay === 'confirm_restart';
        view = confirmView(data, l, { title: t(r ? 'confirm.restart.title' : 'confirm.menu.title'), body: t('confirm.body'), yes: t(r ? 'confirm.restart.yes' : 'confirm.menu.yes'), back: t('confirm.back') }, n);
      } else if (s.screen === 'result' && this.d.play.resultOpen) {
        const o = this.offer;
        const ed = o.edition ? { id: o.edition, name: t(`rare.${o.edition}`) } : null;
        const extras = {
          chance: o.phase === 'none' ? null : o.chance,
          phase: o.phase,
          edition: ed,
          adAvailable: this.d.ads.isRewardedSupported,
          oneStar: o.phase === 'none' && o.stars === 1 ? t('ui.result_one_star') : null,
          labels: { chance: t('ui.chance').replace('{n}', String(Math.round(o.chance * 100))), open: t('ui.open'), ad: t('ui.ad_double'), toMenu: t('ui.menu'), miss: t('ui.rare_miss'), fresh: t('ui.new_edition') },
        };
        view = revealOpen ? revealOverPanelView(data, l, extras, { edition: ed!, labels: { fresh: t('ui.new_edition'), hint: t('ui.tap_continue') } }, n) : resultExtrasView(data, l, extras, n);
      } else if (this.banner && this.d.now() < this.banner.until && s.screen === 'game') view = this.bannerView(l);
    } else if (s.screen === 'menu') {
      const stars = config.levels.map((lv) => this.d.profile.stars(lv.id));
      const open = config.levels.map((lv) => isOpen(lv.id, this.progress));
      view = menuView(data, l, { stars, open, current: playLevel(this.progress), muted, lang: getLang(), langOpen: this.langOpen, labels: { play: t('ui.play'), language: t('ui.language'), langNames: Object.fromEntries(LANGS.map((c) => [c, t(`lang.${c}`)])) } }, n);
    } else if (s.screen === 'collection') {
      const zoom = s.overlay === 'zoom' && s.zoom ? { id: s.zoom, name: t(`rare.${s.zoom}`) } : null;
      view = collectionView(data, l, { families: this.families(), title: t('my_shelf'), playLabel: t('ui.play'), zoom }, n);
      if (zoom) {
        const z = zoomView(data, l, zoom.id, zoom.name, n);
        // под затемнением остаются модели «Моей полки»; подписи и зоны — только у крупного издания
        view = { models: [...view.models, ...z.models], texts: z.texts, hits: z.hits, dim: z.dim };
      }
    } else if (s.screen === 'allDone') {
      view = allDoneView(data, l, { title: t('ui.all_done.title'), body: t('ui.all_done.body'), button: t('ui.to_menu') }, n);
    }
    this.kit.show(view, l);
  }

  /** Разовый баннер цели (config.ui.banner_ms): плашка, пример цели мини-корешками и подпись; числа — style.json → geometry.layouts.goal_banner, ui.hud_v26. */
  private bannerView(l: GameLayout): View {
    const b = this.banner!;
    const G = style.geometry.layouts.goal_banner;
    const GX = style.ui.hud_v26.goal_example;
    const v = emptyView();
    const zs = l.zoneScale;
    const tb = l.zones.top_bar;
    const cx = l.safe[0] + l.safe[2] / 2;
    const cy = tb[1] + tb[3] + G.below_top_bar_px * zs;
    const d = goalBannerDepthU();
    v.models.push({ model: G.model, cx, cy, depth: d, scale: zs });
    const chipLook = exampleLook(this.d.game.stage.lib, GX.scale_k);
    const look = { ...chipLook, k: bannerExampleK(b.example, chipLook, style.ui.size.chip[1], G.size_px[1]) };
    // пример — на месте прежней иконки (icon_dx_px), но не левее поля left_px от края плашки
    const exW = exampleSize(b.example, look)[0] * zs;
    const left = Math.max(cx + G.icon_dx_px * zs - exW / 2, cx - (G.size_px[0] / 2 - GX.left_px) * zs);
    for (const p of placeExample(b.example, look, left, cy + GX.dy_px * zs, zs)) {
      v.models.push({ model: p.model, cx: p.cx, cy: p.bottom, depth: d + GX.z_px / style.geometry.px_per_u, scale: zs * p.k });
    }
    v.texts.push({ text: b.text, cx: cx + G.text_dx_px * zs, cy, size: style.ui.font.sizes.goal_banner * zs, weight: 700, color: uiNumbers.colors.ink, maxW: G.text_max_w_px * zs });
    return v;
  }
}
