import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  HemisphereLight,
  HalfFloatType,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  BasicShadowMap,
  PCFShadowMap,
  VSMShadowMap,
  type ShadowMapType,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SpotLight,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
  type Object3D,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { resolveScreenLight, type ScreenLightEntry } from './screenLight';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wallUrl } from '../data/assets';
import { style, type Profile, type Theme, type ThemeId } from '../data/style';
import type { GameLayout } from '../layout/layout';
import { CAMERA_DISTANCE_U, DEPTH, PX, U, depthFactor } from './coords';
import type { ModelLibrary } from './models/library';
import { buildShelf, shelfMetrics } from './shelfBuilder';
import { config } from '../data/config';
import { TRAY_BELOW_SHELF_U } from '../data/trayDrop';
import type { ProfileName } from './quality';
import { recolorModels } from './theme';

const R = style.render3d;
/** render3d.shadow.type — имя константы three; запасной — PCFShadowMap. */
const SHADOW_TYPES: Record<string, ShadowMapType> = { PCFShadowMap, BasicShadowMap, VSMShadowMap };
const G = style.geometry;

/** Положение зон в мире: матрицы систем координат, в которых работают предметы и тела. */

/** Слои рисования (Ф2е): сцена и свечение лампы (bloom действует только на сцену), свечение финала, интерфейс поверх. */
export const LAYER = { scene: 0, ui: 1, glow: 2 } as const;

/** Проход, который рисует только один слой камеры; остальные слои остаются нетронутыми. */
class LayerPass extends RenderPass {
  constructor(scene: Scene, camera: PerspectiveCamera, private readonly layer: number, clearFirst: boolean) {
    super(scene, camera);
    this.clear = clearFirst;
  }
  override render(...a: Parameters<RenderPass['render']>): void {
    const mask = this.camera.layers.mask;
    this.camera.layers.set(this.layer);
    super.render(...a);
    this.camera.layers.mask = mask;
  }
}

export interface Frames {
  /** начало — центр верха блока стеллажа по X, верх по Y, фасад по Z; единицы мира */
  shelf: Matrix4;
  /** начало — центр пола ящика по X, верх пола по Y, стена по Z (внутри ящика z ∈ [0, depth_u]) */
  tray: Matrix4;
  eye: Vector3;
}

export interface StageOptions {
  canvas: HTMLCanvasElement;
  lib: ModelLibrary;
}

/** Рендер: камера, свет, стена, стеллаж, ящик, лампа, луч, виньетка, пост. Предметы — в ItemField. */
export type ScreenMode = 'game' | 'result' | 'pause' | 'menu' | 'collection' | 'loading';

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 0.5, 20);
  // камера видит все слои; послойные проходы композера сужают её на время прохода (LayerPass)
  readonly lib: ModelLibrary;
  readonly root = new Group();
  readonly frames: Frames = { shelf: new Matrix4(), tray: new Matrix4(), eye: new Vector3() };

  themeId: ThemeId = 'wood';
  theme: Theme = style.themes.wood;
  profileName: ProfileName = 'full';
  profile: Profile = R.profiles.full;
  tiers = 3;
  /** качание полки при встряске, логические px (x, y вверх) */
  shelfOffsetPx: [number, number] = [0, 0];
  /** смещение стеллажа физикой (Ф2ж, портрет), u: перекрывает shelfOffsetPx, ящик не двигает */
  shelfOffsetU: [number, number, number] | null = null;
  layout: GameLayout | null = null;
  cssSize: [number, number] = [1, 1];

  private readonly uiRoots: Object3D[] = [];
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly hemi = new HemisphereLight();
  private readonly spot = new SpotLight();
  private readonly wall: Mesh;
  private readonly wallMat = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  private readonly wallTextures = new Map<string, Texture>();
  private readonly envTex: Texture;
  private readonly lampPivot = new Group();
  private lampBody = new Group();
  private lampModel: Object3D | null = null;
  private readonly cord: Mesh;
  private readonly beam: Mesh;
  private readonly beamMat: ShaderMaterial;
  private readonly vignette: Mesh;
  private shelfGroup: Group | null = null;
  private shelfKey = '';
  private readonly tray = new Group();
  private readonly trayMats = { back: new MeshStandardMaterial({ roughness: 0.9 }), line: new MeshStandardMaterial({ roughness: 0.9 }) };
  private lampAngle = 0;
  private lampVel = 0;
  private time = 0;
  private lampSide = 1;
  private baseSpot = 1;
  private screenMul = { light: 1, beam: 1, bloom: 1, hemisphere: 1, env: 1 };
  private envScale = 1;
  private lampOverride: { pivotX: number; cord: number } | null = null;
  screen: ScreenMode = 'game';
  private contextLost = false;
  /** подписчики: вызвать после смены темы */
  onTheme: (() => void)[] = [];

  constructor(o: StageOptions) {
    this.lib = o.lib;
    this.renderer = new WebGLRenderer({ canvas: o.canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    const r = this.renderer;
    this.camera.layers.enableAll();
    // тени берут объекты по слоям камеры, а проходы композера её сужают: на время карты теней камера видит все слои,
    // чтобы плашки интерфейса отбрасывали тень на стену, как до разделения проходов
    const sm = r.shadowMap;
    const shadowRender = sm.render.bind(sm);
    sm.render = (lights, scene, camera) => {
      const mask = camera.layers.mask;
      camera.layers.enableAll();
      shadowRender(lights, scene, camera);
      camera.layers.mask = mask;
    };
    r.toneMapping = NeutralToneMapping;
    r.toneMappingExposure = R.light.exposure;
    r.shadowMap.enabled = true;
    // тип тени — имя константы three из render3d.shadow.type (R-16, v9): PCFShadowMap
    r.shadowMap.type = SHADOW_TYPES[R.shadow.type] ?? PCFShadowMap;
    r.outputColorSpace = SRGBColorSpace;

    // свет
    const pm = new PMREMGenerator(r);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.add(this.hemi, this.spot, this.spot.target, this.root);
    this.spot.angle = R.light.spot.angle_rad;
    this.spot.penumbra = R.light.spot.penumbra;
    this.spot.decay = R.light.spot.decay;
    this.spot.distance = R.light.spot.distance_u * U;
    this.spot.castShadow = true;
    this.spot.shadow.radius = R.shadow.radius;
    this.spot.shadow.bias = R.shadow.bias;
    this.spot.shadow.normalBias = R.shadow.normal_bias;
    this.spot.shadow.camera.near = R.shadow.near_u * U;
    this.spot.shadow.camera.far = R.shadow.far_u * U;

    // стена: z = 0, на всё логическое окно
    this.wall = new Mesh(new PlaneGeometry(1, 1), this.wallMat);
    this.wall.receiveShadow = true;
    this.wall.renderOrder = -10;
    this.root.add(this.wall);

    // ящик
    this.tray.name = 'tray';
    this.root.add(this.tray);
    this.buildTray();

    // лампа
    this.lampPivot.name = 'lamp';
    this.root.add(this.lampPivot);
    this.lampPivot.add(this.lampBody);
    this.cord = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    this.lampPivot.add(this.cord);

    // луч: конус-сетка под лампочкой, прозрачность по углу к взгляду и по длине
    this.beamMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      toneMapped: false,
      uniforms: { uColor: { value: new Color(1, 1, 1) }, uStrength: { value: R.beam.strength } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vT;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
        vT = 0.5 - position.y / ${(R.beam.length_u * U).toFixed(6)}; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying vec3 vN; varying vec3 vV; varying float vT;
        void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float fade = pow(1.0 - clamp(vT,0.0,1.0), 1.4);
        gl_FragColor = vec4(uColor, uStrength * edge * fade); }`,
    });
    this.beam = new Mesh(new CylinderGeometry(R.beam.top_r_u * U, R.beam.bottom_r_u * U, R.beam.length_u * U, 40, 1, true), this.beamMat);
    this.beam.scale.z = R.beam.flatten_z;
    this.beam.renderOrder = -5;
    this.beam.frustumCulled = false;
    this.root.add(this.beam);

    // виньетка — экранный прямоугольник
    this.vignette = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uStart: { value: R.post.vignette.start },
          uEnd: { value: R.post.vignette.end },
          uAlpha: { value: R.post.vignette.alpha },
          uColor: { value: new Color(...R.post.vignette.color) },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform float uStart; uniform float uEnd; uniform float uAlpha; uniform vec3 uColor; varying vec2 vUv;
          void main(){ float d = length((vUv - 0.5) * 2.0) / 1.41421356; float a = smoothstep(uStart, uEnd, d * 1.2) * uAlpha; gl_FragColor = vec4(uColor, a); }`,
      }),
    );
    this.vignette.renderOrder = 1000;
    this.vignette.layers.set(LAYER.ui); // виньетка накрывает всё, в том числе интерфейс: рисуется последним проходом
    this.vignette.frustumCulled = false;
    this.scene.add(this.vignette);

    this.setTheme('wood');
    this.setProfile('full');
  }

  get gl(): WebGL2RenderingContext {
    return this.renderer.getContext() as WebGL2RenderingContext;
  }

  // ---------- тема ----------
  async setTheme(id: ThemeId): Promise<void> {
    this.themeId = id;
    const t = (this.theme = style.themes[id]);
    recolorModels(this.lib, t);
    // окружение: 0,55 × ambient[0] / 0,52; интенсивность материала — render3d.models.env_intensity
    this.envScale = (0.55 * t.ambient[0]) / 0.52;
    for (const [, m] of this.lib.materials) if ('envMapIntensity' in m) (m as MeshStandardMaterial).envMap = this.envTex;
    for (const m of [this.wallMat, this.trayMats.back, this.trayMats.line]) m.envMap = this.envTex;
    // необязательный ключ темы themes.<id>.exposure (R-19): множитель к экспозиции тонмаппинга, по умолчанию 1
    this.renderer.toneMappingExposure = R.light.exposure * ((t as { exposure?: number }).exposure ?? 1);
    this.hemi.color.setRGB(...t.ambient);
    this.hemi.groundColor.setRGB(t.ambient[0] * R.light.hemisphere.ground_factor[0], t.ambient[1] * R.light.hemisphere.ground_factor[1], t.ambient[2] * R.light.hemisphere.ground_factor[2]);
    this.spot.color.setRGB(...t.light);
    this.baseSpot = R.light.spot.intensity * t.light_power;
    this.applyScreenLight();
    this.beamMat.uniforms.uColor!.value.setRGB(...t.light);
    (this.cord.material as MeshBasicMaterial).color.set(t.cord ?? style.lamp.cord_color);
    this.trayMats.back.color.set(t.tray);
    this.trayMats.line.color.set(t.tray_line);
    this.setupLamp();
    this.shelfKey = ''; // перестроить стеллаж
    await this.loadWall(t);
    this.onTheme.forEach((f) => f());
  }

  private async loadWall(t: Theme): Promise<void> {
    const w = this.wallMat;
    if (t.wall_pattern === 'plain' || !t.wall_file) {
      w.map = null;
      w.color.set(t.wall);
      w.needsUpdate = true;
      return;
    }
    let tex = this.wallTextures.get(t.wall_file);
    if (!tex) {
      tex = await new TextureLoader().loadAsync(wallUrl(t.wall_file));
      tex.colorSpace = SRGBColorSpace;
      tex.wrapS = tex.wrapT = RepeatWrapping;
      tex.anisotropy = Math.min(R.models.anisotropy, this.renderer.capabilities.getMaxAnisotropy());
      this.wallTextures.set(t.wall_file, tex);
    }
    if (this.theme !== t) return; // за время загрузки тема сменилась (в т.ч. на plain без плитки): чужую текстуру не ставим
    w.map = tex;
    w.color.set(0xffffff);
    w.needsUpdate = true;
    this.updateWallRepeat();
  }

  private updateWallRepeat(): void {
    const tex = this.wallMat.map;
    const tile = this.theme.wall_tile_px as [number, number] | undefined;
    if (!tex || !this.layout || !tile) return;
    const [tw, th] = tile;
    const f = depthFactor(DEPTH.wall) * 1.03;
    tex.repeat.set((this.layout.window[0] * f) / tw, (this.layout.window[1] * f) / th);
  }

  // ---------- лампа ----------
  private setupLamp(): void {
    if (this.lampModel) this.lampBody.remove(this.lampModel);
    const name = style.lamp.models[this.theme.lamp];
    const inst = this.lib.instance(name);
    inst.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = !R.shadow.no_cast.includes((m.material as Material).name);
      m.receiveShadow = false;
    });
    this.lampModel = inst;
    this.lampBody.add(inst);
  }

  /** Лампа и луч на экране результата скрыты (STYLE «Экраны»). */
  setLampVisible(v: boolean): void {
    this.lampPivot.visible = v;
    this.beam.visible = v;
  }

  /**
   * Режим экрана (style.json → render3d.ui.screens): стеллаж и ящик есть только в игре и на результате;
   * сила света, луча и свечения — множители экрана; лампа на своём подвесе (меню, «Моя полка», загрузка).
   */
  setScreen(mode: ScreenMode, lamp: { pivotX: number; cord: number } | null = null): void {
    const sc = (style.render3d.ui as unknown as { screens: Record<string, ScreenLightEntry> }).screens;
    const e = resolveScreenLight(sc, mode);
    this.screenMul = { light: e.light, beam: e.beam, bloom: e.bloom, hemisphere: e.hemisphere, env: e.env };
    const inGame = mode === 'game' || mode === 'result' || mode === 'pause';
    if (this.shelfGroup) this.shelfGroup.visible = inGame;
    this.tray.visible = inGame;
    this.setLampVisible(e.lamp);
    const changed = this.screen !== mode || JSON.stringify(lamp) !== JSON.stringify(this.lampOverride);
    this.screen = mode;
    this.lampOverride = lamp;
    this.applyScreenLight();
    if (changed && this.layout) this.setLayout(this.layout, this.tiers);
  }

  private applyScreenLight(): void {
    this.spot.intensity = this.baseSpot * this.screenMul.light;
    this.hemi.intensity = R.light.hemisphere.intensity * this.screenMul.hemisphere;
    const env = this.envScale * this.screenMul.env;
    for (const [name, m] of this.lib.materials) if ('envMapIntensity' in m) (m as MeshStandardMaterial).envMapIntensity = (R.models.env_intensity[name] ?? 1) * env;
    for (const m of [this.wallMat, this.trayMats.back, this.trayMats.line]) m.envMapIntensity = env;
    this.beamMat.uniforms.uStrength!.value = R.beam.strength * this.screenMul.beam;
    if (this.bloom) this.bloom.strength = R.post.bloom.strength * this.screenMul.bloom;
  }

  /** Толчок лампе в сторону волны (motion.shake.lamp_kick_deg_s). */
  kickLamp(side: number): void {
    this.lampVel += (style.motion.shake.lamp_kick_deg_s * Math.PI) / 180 * side;
    this.lampSide = side;
  }

  // ---------- ящик ----------
  private buildTray(): void {
    const t = R.tray;
    const w = t.inner_w_u * U;
    const wall = t.wall_u * U;
    const rim = t.rim_h_u * U;
    const d = config.tray.depth_u * U; // Ф2ж: глубина ящика — из config.json (style.json → render3d.tray.depth_u устарел)
    const backH = config.tray.back_h_u * U;
    // начало — центр пола ящика (верх), z = 0 — стена; дно и боковые — один меш (цвет tray_line), задняя — второй
    const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number): BoxGeometry => {
      const g = new BoxGeometry(sx, sy, sz);
      g.translate(x, y, z);
      return g;
    };
    const line = mergeGeometries([
      box(w + 2 * wall, wall, d, 0, -wall / 2, d / 2), // дно
      ...[-1, 1].map((s) => box(wall, rim + wall, d, s * (w / 2 + wall / 2), (rim - wall) / 2, d / 2)), // боковые
    ])!;
    const back = box(w, backH, 0.005, 0, backH / 2, 0.0045);
    for (const [g, mat] of [[line, this.trayMats.line], [back, this.trayMats.back]] as const) {
      const m = new Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      this.tray.add(m);
    }
  }

  // ---------- профили и размер ----------
  setProfile(name: ProfileName): void {
    this.profileName = name;
    const p = (this.profile = R.profiles[name] as Profile);
    this.spot.castShadow = p.shadow_px > 0;
    if (p.shadow_px > 0) {
      this.spot.shadow.mapSize.set(p.shadow_px, p.shadow_px);
      this.spot.shadow.map?.dispose();
      this.spot.shadow.map = null;
    }
    this.renderer.shadowMap.enabled = p.shadow_px > 0;
    this.vignette.visible = p.vignette !== false;
    this.buildComposer();
    this.applySize();
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.traverse((o) => {
      const m = (o as Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    if (!this.profile.bloom && this.profile.msaa === 0) return;
    const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: this.profile.msaa });
    const c = new EffectComposer(this.renderer, rt);
    if (this.profile.bloom) {
      // сцена → bloom → свечение финала → интерфейс: bloom не действует на плашки, кнопки и текст, свечение лежит под ними
      const b = R.post.bloom;
      c.addPass(new LayerPass(this.scene, this.camera, LAYER.scene, true));
      this.bloom = new UnrealBloomPass(new Vector2(4, 4), b.strength * this.screenMul.bloom, b.radius, b.threshold);
      c.addPass(this.bloom);
      c.addPass(new LayerPass(this.scene, this.camera, LAYER.glow, false));
      c.addPass(new LayerPass(this.scene, this.camera, LAYER.ui, false));
    } else c.addPass(new RenderPass(this.scene, this.camera)); // без bloom слои не нужны: все видны одной камерой
    c.addPass(new OutputPass());
    this.composer = c;
  }

  get dpr(): number {
    return Math.min(globalThis.devicePixelRatio || 1, this.profile.dpr_max);
  }

  /** Размер холста в css px (из контейнера). Сцену не пересоздаёт. */
  setSize(cssW: number, cssH: number): void {
    this.cssSize = [Math.max(1, cssW), Math.max(1, cssH)];
    this.applySize();
  }

  private applySize(): void {
    const [w, h] = this.cssSize;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.dpr);
    this.composer?.setSize(w, h);
    if (this.bloom) this.bloom.resolution.set(Math.floor(w * this.dpr * R.post.bloom.scale), Math.floor(h * this.dpr * R.post.bloom.scale));
  }

  // ---------- раскладка → мир ----------
  /** Камера и зоны по текущей (возможно промежуточной при переезде) раскладке. */
  setLayout(l: GameLayout, tiers: number): void {
    this.layout = l;
    this.tiers = tiers;
    const [ww, wh] = l.window;
    const shelf = l.zones.shelf;
    const zs = l.zoneScale;
    const ws = l.worldScale;

    // камера смотрит прямо; глаз на eye_above_shelf_px выше верха стеллажа; кадр сдвинут (setViewOffset)
    const eyeX = (ww * PX) / 2;
    const eyeY = -(shelf[1] - l.eyeAbovePx) * PX;
    const dist = CAMERA_DISTANCE_U * U;
    const halfW = Math.max(eyeX, ww * PX - eyeX);
    const halfH = Math.max(Math.abs(0 - eyeY), Math.abs(-wh * PX - eyeY));
    const fullW = halfW * 2;
    const fullH = halfH * 2;
    const cam = this.camera;
    cam.aspect = fullW / fullH;
    cam.fov = (2 * Math.atan(fullH / 2 / dist) * 180) / Math.PI;
    cam.position.set(eyeX, eyeY, dist + DEPTH.shelf_front * U);
    cam.rotation.set(0, 0, 0);
    const S = 1000; // «пиксели» полного кадра (любой масштаб, лишь бы согласованный)
    cam.setViewOffset(fullW * S, fullH * S, (halfW - eyeX) * S, (eyeY + halfH) * S, ww * PX * S, wh * PX * S);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.frames.eye.set(eyeX, eyeY, 0);

    // стена на z = 0: зона на глубине 0 множится на depthFactor (стена дальше фасада → больше), с запасом 3%
    const fw = depthFactor(DEPTH.wall);
    const cx = (ww * PX) / 2;
    const cy = -(wh * PX) / 2;
    this.wall.scale.set(ww * PX * fw * 1.03, wh * PX * fw * 1.03, 1);
    this.wall.position.set(eyeX + (cx - eyeX) * fw, eyeY + (cy - eyeY) * fw, DEPTH.wall * U);
    this.updateWallRepeat();

    // стеллаж: центр верха по X, верх по Y, фасад по Z
    const sx = (shelf[0] + shelf[2] / 2) * PX;
    const sy = -shelf[1] * PX;
    const su = this.shelfOffsetU;
    const dx = su && l.trayV12 ? su[0] * U * ws : this.shelfOffsetPx[0] * PX;
    const dy = su && l.trayV12 ? su[1] * U * ws : this.shelfOffsetPx[1] * PX;
    const dz = su && l.trayV12 ? su[2] * U * ws : 0;
    this.frames.shelf.makeScale(ws, ws, ws).setPosition(sx + dx, sy + dy, DEPTH.shelf_front * U + dz);
    if (l.trayV12) {
      // ящик перед кромкой досок (R-18 п. 3): в системе стеллажа без своего масштаба; стена ящика на z = z_offset_u,
      // верх пола — TRAY_BELOW_SHELF_U ниже нижнего края стеллажа. Не качается вместе со стеллажом.
      const base = new Matrix4().makeScale(ws, ws, ws).setPosition(sx, sy, DEPTH.shelf_front * U);
      const local = new Matrix4().makeTranslation(0, -(shelfMetrics(tiers).heightPx * PX + TRAY_BELOW_SHELF_U * U), (config.tray.z_offset_u - DEPTH.shelf_front) * U);
      this.frames.tray.copy(base).multiply(local);
    } else {
      // ящик: центр пола по X, верх пола по Y, стена по Z
      const tr = l.zones.tray;
      const floorTop = tr[1] + tr[3] - R.tray.wall_u * G.px_per_u * zs;
      this.frames.tray.makeScale(zs, zs, zs).setPosition((tr[0] + tr[2] / 2) * PX, -floorTop * PX, 0);
    }
    this.tray.matrixAutoUpdate = false;
    this.tray.matrix.copy(this.frames.tray);
    this.tray.matrixWorldNeedsUpdate = true;

    // стеллаж пересобираем при смене темы, ярусов или ориентации (ширина досок)
    const key = `${this.themeId}|${tiers}|${l.orientation}`;
    if (key !== this.shelfKey) {
      if (this.shelfGroup) {
        this.root.remove(this.shelfGroup);
        this.shelfGroup.traverse((o) => (o as Mesh).geometry?.dispose());
      }
      this.shelfGroup = buildShelf(this.lib, this.themeId, tiers, l.orientation === 'landscape');
      this.shelfGroup.visible = this.screen === 'game' || this.screen === 'result' || this.screen === 'pause';
      this.root.add(this.shelfGroup);
      this.shelfKey = key;
    }
    this.shelfGroup!.matrixAutoUpdate = false;
    this.shelfGroup!.matrix.copy(this.frames.shelf);
    this.shelfGroup!.matrixWorldNeedsUpdate = true;

    // лампа: ось — верх безопасной зоны; провод вниз до точки подвеса модели
    const f = depthFactor(DEPTH.lamp);
    const lampL = this.lampOverride ? { pivotX: this.lampOverride.pivotX, pivotY: l.lamp.pivotY, cord: this.lampOverride.cord } : l.lamp;
    const px = lampL.pivotX * PX;
    const py = -lampL.pivotY * PX;
    this.lampPivot.position.set(eyeX + (px - eyeX) * f, eyeY + (py - eyeY) * f, DEPTH.lamp * U);
    this.lampPivot.scale.setScalar(f * zs);
    this.lampBody.position.set(0, -lampL.cord * PX / zs, 0);
    const cordLen = (lampL.cord * PX) / zs;
    this.cord.scale.set(0.012, cordLen, 0.012);
    this.cord.position.set(0, -cordLen / 2, 0);
  }

  /** Точка системы ящика (u) → css px холста / k раскладки (логические px окна). Для облачков удара. */
  trayToLayoutPx(xu: number, yu: number, zu: number): [number, number] {
    const v = new Vector3(xu * U, yu * U, zu * U).applyMatrix4(this.frames.tray).project(this.camera);
    const [cw, ch] = this.cssSize;
    const k = this.layout?.k ?? 1;
    return [(((v.x + 1) / 2) * cw) / k, (((1 - v.y) / 2) * ch) / k];
  }

  /** Системы координат уровней слоёв: матрица «плоскость раскладки на глубине d». */
  layerMatrix(originPx: [number, number], depthU: number, scale: number): Matrix4 {
    const f = depthFactor(depthU);
    const e = this.frames.eye;
    const x = originPx[0] * PX;
    const y = -originPx[1] * PX;
    return new Matrix4().makeScale(f * scale, f * scale, f * scale).setPosition(e.x + (x - e.x) * f, e.y + (y - e.y) * f, depthU * U);
  }

  // ---------- кадр ----------
  /** Маятник лампы и свет. dt — секунды. */
  update(dt: number): void {
    this.time += dt;
    const L = style.lamp;
    const maxA = (L.max_deg * Math.PI) / 180;
    const idle = ((L.idle_deg * Math.PI) / 180) * Math.sin((this.time * 2 * Math.PI * 1000) / L.idle_period_ms);
    // пружина к нулю с затуханием; покой — лёгкое колебание
    const acc = -L.spring_k * this.lampAngle - L.damping * this.lampVel;
    this.lampVel += acc * dt;
    this.lampAngle += this.lampVel * dt;
    this.lampAngle = Math.max(-maxA, Math.min(maxA, this.lampAngle));
    this.lampPivot.rotation.z = this.lampAngle + idle;
    this.lampPivot.updateMatrixWorld(true);

    // лампочка и свет: луч и прожектор следуют за лампой
    const bulbLocal = new Vector3(0, -(this.lib.catalog.get(style.lamp.models[this.theme.lamp])?.bulb_from_pivot_u ?? 91.43) * U, 0);
    const bulb = this.lampBody.localToWorld(bulbLocal.clone());
    this.spot.position.copy(bulb);
    const tg = R.light.spot.target_from_bulb_u;
    this.spot.target.position.set(bulb.x + tg[0] * U, bulb.y + tg[1] * U, bulb.z + tg[2] * U);
    this.spot.target.updateMatrixWorld();
    const f = this.lampPivot.scale.x;
    this.beam.position.set(bulb.x, bulb.y - (R.beam.length_u * U * f) / 2, bulb.z);
    this.beam.scale.set(f, f, f * R.beam.flatten_z);
    this.beam.rotation.z = this.lampPivot.rotation.z * 0.15;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Узел интерфейса: сам и все потомки (в том числе добавленные позже) рисуются проходом интерфейса, без bloom. */
  registerUi(root: Object3D): void {
    this.uiRoots.push(root);
  }

  private syncUiLayers(): void {
    for (const r of this.uiRoots) r.traverse((o) => { if (o.layers.mask !== 1 << LAYER.ui) o.layers.set(LAYER.ui); });
  }

  render(): void {
    if (this.contextLost) return;
    this.syncUiLayers();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  setContextLost(v: boolean): void {
    this.contextLost = v;
  }

  /** Ресурсы рендера после потери контекста: пересоздать то, что живёт в видеопамяти. */
  rebuildAfterContextRestore(): void {
    this.envTex.dispose();
    this.composer?.dispose();
    this.buildComposer();
    this.applySize();
    this.scene.traverse((o) => {
      const m = (o as Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
    this.renderer.shadowMap.needsUpdate = true;
  }

  shelfMetrics() {
    return shelfMetrics(this.tiers);
  }

  dispose(): void {
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

