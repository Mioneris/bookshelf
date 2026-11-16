import RAPIER from '@dimforge/rapier3d-compat';

// Лоток на Rapier 3D. Единицы снаружи — u (1 u = physics.m_per_u метров), система — «ящик»:
// x от центра, y вверх от верха пола, z от стены (внутри ящика z ∈ [0, depth_u]).
// Движок рендера не знает: three здесь не импортируется.

// TODO(gate): скоростей выпуска в данных нет (motion.physics.release — числа 2D-эталона, не годятся).
// Всё, что влияет на форму кучи при выпуске, — здесь одной константой; числа идут в отчёт Ф2а.
export const RELEASE: ReleaseTuning = {
  /** случайный наклон при выпуске, рад (по осям x и z), равномерно ±tiltRad */
  tiltRad: 0.06,
  /** случайный поворот вокруг вертикали, рад */
  yawRad: 0.04,
  /** дрейф по X при выпуске, u/с, равномерно ± */
  driftU: 6,
  /** начальная скорость вниз, u/с (0 = просто отпустить) */
  vyU: 150,
  /** угловая скорость при выпуске, рад/с, равномерно ± по осям */
  spinRad: 0.4,
  /** на сколько u выше края ящика появляется нижняя точка тела */
  aboveRimU: 14,
  /** запас при проверке «место свободно», u */
  freeMarginU: 3,
  /** откуда берётся X выпуска: 'slot' — X предмета на ярусе, 'uniform' — случайно по ширине ящика */
  xMode: 'uniform',
  /** наклон вперёд (к камере) при выпуске: от 0 до этого значения, рад — книга вываливается вперёд */
  fwdTiltRad: 0,
  /** угловая скорость вперёд при выпуске: от 0 до этого значения, рад/с */
  fwdSpin: 0,
  /** Rapier lengthUnit (типичный размер тел в метрах): масштабирует пороги сна и допуски; 1 — по умолчанию */
  lengthUnit: 0.2,
};

export interface ReleaseTuning {
  tiltRad: number;
  yawRad: number;
  driftU: number;
  vyU: number;
  spinRad: number;
  aboveRimU: number;
  freeMarginU: number;
  xMode: 'slot' | 'uniform';
  fwdTiltRad: number;
  fwdSpin: number;
  lengthUnit: number;
}

export interface PhysicsParams {
  hz: number;
  m_per_u: number;
  solver_iters: number;
  ccd: boolean;
  lin_damping: number;
  ang_damping: number;
  g: number;
}
export interface TrayParams {
  /** внутренняя ширина ящика, u (render3d.tray.inner_w_u) */
  inner_w_u: number;
  rim_h_u: number;
  depth_u: number;
  /** толщина коллайдера стенок наружу, u (config.json → tray.wall_u) */
  wall_u: number;
  release_wait_ms: number;
  freeze_ms: number;
}
export interface Surfaces {
  falling: { friction: number; restitution: number; restitution_item: number };
  tray: { friction: number; restitution: number };
}

export interface BodySpec {
  id: number;
  /** коллайдер: ширина × высота × глубина, u */
  box: [number, number, number];
  isItem: boolean;
}
export interface Pose {
  id: number;
  p: [number, number, number];
  q: [number, number, number, number];
}
export interface Stats {
  insuranceCount: number;
  freezeCount: number;
  stepMs: number;
}

interface Pending {
  spec: BodySpec;
  pose?: { p: [number, number, number]; q: [number, number, number, number] };
  atMs: number;
  /** где хотим появиться (x от центра ящика) */
  x: number;
  waitedFrom: number;
}

const GROUP_BODY = 0x0001;
const GROUP_WALL = 0x0002;
const maskBody = (GROUP_BODY << 16) | (GROUP_BODY | GROUP_WALL);
const maskWall = (GROUP_WALL << 16) | GROUP_BODY;
const rayMask = (GROUP_BODY << 16) | GROUP_BODY;

let rapierReady: Promise<void> | null = null;
export function initRapier(): Promise<void> {
  return (rapierReady ??= RAPIER.init());
}

/** Мир лотка: стенки, пол и невидимое стекло, свободные тела-коробки, выпуск, сон, заморозка, страховка. */
export class TrayWorld {
  readonly world: RAPIER.World;
  readonly bodies = new Map<number, { body: RAPIER.RigidBody; spec: BodySpec }>();
  readonly stats: Stats = { insuranceCount: 0, freezeCount: 0, stepMs: 0 };
  /** время от начала встряски, мс (идёт только пока встряска активна) */
  clockMs = 0;
  active = false;
  /** все выпущены и уснули (после начала встряски) */
  settledAtMs: number | null = null;
  frozen = false;
  private pending: Pending[] = [];
  private acc = 0;
  private readonly m: number;
  private readonly dt: number;
  private rngState = 1;
  /** тела, созданные в этом шаге: в запросах сцены (BVH) они появятся только после world.step() */
  private spawnedThisStep: { p: [number, number, number]; box: [number, number, number] }[] = [];
  readonly stepSamples: number[] = [];

  constructor(private readonly ph: PhysicsParams, private readonly tr: TrayParams, private readonly surf: Surfaces) {
    this.m = ph.m_per_u;
    this.dt = 1 / ph.hz;
    this.world = new RAPIER.World({ x: 0, y: -ph.g, z: 0 });
    this.world.timestep = this.dt;
    this.world.integrationParameters.numSolverIterations = ph.solver_iters;
    this.world.integrationParameters.lengthUnit = RELEASE.lengthUnit;
    this.buildWalls();
  }

  /** Все ГСЧ выпуска — от seed (order_seed). */
  seed(s: number): void {
    this.rngState = (s >>> 0) || 1;
  }
  private rnd(): number {
    // mulberry32
    let a = (this.rngState = (this.rngState + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    a = ((t ^ (t >>> 14)) >>> 0);
    return a / 4294967296;
  }
  private sym(): number {
    return this.rnd() * 2 - 1;
  }

  private buildWalls(): void {
    const { inner_w_u: W, depth_u: D, wall_u: T, rim_h_u: H } = this.tr;
    const m = this.m;
    const tall = H + 900; // стенки и стекло выше края: наружу тело не выпадет
    const mk = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void => {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx * m, cy * m, cz * m));
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx * m, hy * m, hz * m)
          .setFriction(this.surf.tray.friction)
          .setRestitution(this.surf.tray.restitution)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
          .setCollisionGroups(maskWall),
        body,
      );
    };
    // пол: верх на y = 0, толщина T вниз
    mk(0, -T / 2, D / 2, W / 2 + T, T / 2, D / 2 + T);
    // боковые стенки
    for (const s of [-1, 1]) mk(s * (W / 2 + T / 2), tall / 2 - T, D / 2, T / 2, tall / 2, D / 2 + T);
    // задняя стенка и невидимое стекло спереди
    mk(0, tall / 2 - T, -T / 2, W / 2 + T, tall / 2, T / 2);
    mk(0, tall / 2 - T, D + T / 2, W / 2 + T, tall / 2, T / 2);
  }

  // ---------- тела ----------
  private createBody(spec: BodySpec, p: [number, number, number], q: [number, number, number, number], sleeping: boolean): RAPIER.RigidBody {
    const m = this.m;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p[0] * m, p[1] * m, p[2] * m)
      .setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
      .setLinearDamping(this.ph.lin_damping)
      .setAngularDamping(this.ph.ang_damping)
      .setCcdEnabled(this.ph.ccd)
      .setSleeping(sleeping);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid((spec.box[0] / 2) * m, (spec.box[1] / 2) * m, (spec.box[2] / 2) * m)
        .setDensity(1)
        .setFriction(this.surf.falling.friction)
        .setRestitution(spec.isItem ? this.surf.falling.restitution_item : this.surf.falling.restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(maskBody),
      body,
    );
    this.bodies.set(spec.id, { body, spec });
    return body;
  }

  /** Выпуск по расписанию: тело появится не раньше atMs и когда место свободно (≤ release_wait_ms ожидания). */
  scheduleRelease(spec: BodySpec, atMs: number, x: number): void {
    this.pending.push({ spec, atMs, x, waitedFrom: atMs });
    this.pending.sort((a, b) => a.atMs - b.atMs);
  }

  /** Начало встряски: часы с нуля, заморозка и сон отсчитываются от этого момента. */
  beginShake(): void {
    this.clockMs = 0;
    this.active = true;
    this.settledAtMs = null;
    this.frozen = false;
    this.stats.insuranceCount = 0;
    this.stats.freezeCount = 0;
  }

  private spawnPose(spec: BodySpec, x: number): { p: [number, number, number]; q: [number, number, number, number] } {
    const { inner_w_u: W, depth_u: D, rim_h_u: H } = this.tr;
    const [bw, bh, bd] = spec.box;
    const halfX = W / 2 - bw / 2 - 1;
    const px = RELEASE.xMode === 'uniform' ? this.sym() * halfX : Math.max(-halfX, Math.min(halfX, x));
    const zr = Math.max(0, (D - bd) / 2 - 1);
    const pz = D / 2 + this.sym() * zr;
    const py = H + RELEASE.aboveRimU + bh / 2;
    // малый случайный наклон от seed
    const rx = this.sym() * RELEASE.tiltRad + this.rnd() * RELEASE.fwdTiltRad;
    const rz = this.sym() * RELEASE.tiltRad;
    const ry = this.sym() * RELEASE.yawRad;
    const q = eulerToQuat(rx, ry, rz);
    return { p: [px, py, pz], q };
  }

  private isFree(spec: BodySpec, p: [number, number, number]): boolean {
    const m = this.m;
    const mg = RELEASE.freeMarginU;
    const shape = new RAPIER.Cuboid(((spec.box[0] + mg) / 2) * m, ((spec.box[1] + mg) / 2) * m, ((spec.box[2] + mg) / 2) * m);
    let hit = false;
    this.world.intersectionsWithShape({ x: p[0] * m, y: p[1] * m, z: p[2] * m }, { x: 0, y: 0, z: 0, w: 1 }, shape, () => ((hit = true), false), undefined, rayMask);
    if (hit) return false;
    const mgn = RELEASE.freeMarginU;
    for (const o of this.spawnedThisStep) {
      if (
        Math.abs(o.p[0] - p[0]) < (o.box[0] + spec.box[0] + mgn) / 2 &&
        Math.abs(o.p[1] - p[1]) < (o.box[1] + spec.box[1] + mgn) / 2 &&
        Math.abs(o.p[2] - p[2]) < (o.box[2] + spec.box[2] + mgn) / 2
      ) {
        return false;
      }
    }
    return true;
  }

  private release(pen: Pending): void {
    const { p, q } = pen.pose ?? this.spawnPose(pen.spec, pen.x);
    const b = this.createBody(pen.spec, p, q, false);
    this.spawnedThisStep.push({ p, box: pen.spec.box });
    const m = this.m;
    b.setLinvel({ x: this.sym() * RELEASE.driftU * m, y: -RELEASE.vyU * m, z: 0 }, true);
    b.setAngvel({ x: this.sym() * RELEASE.spinRad + this.rnd() * RELEASE.fwdSpin, y: this.sym() * RELEASE.spinRad, z: this.sym() * RELEASE.spinRad }, true);
  }

  // ---------- шаг ----------
  /** dtMs — реальное время кадра; шаг 1/hz с накоплением. Возвращает число сделанных шагов. */
  advance(dtMs: number): number {
    this.acc += Math.min(dtMs, 100) / 1000;
    let n = 0;
    while (this.acc >= this.dt && n < 8) {
      this.acc -= this.dt;
      this.step();
      n++;
    }
    if (n === 8) this.acc = 0;
    return n;
  }

  /** Один шаг 1/hz. */
  step(): void {
    const t0 = performance.now();
    if (this.active) this.clockMs += this.dt * 1000;
    this.spawnedThisStep.length = 0;
    this.processPending();
    this.world.step();
    this.insurance();
    if (this.active) this.checkSettle();
    const ms = performance.now() - t0;
    this.stats.stepMs = ms;
    if (this.stepSamples.length < 20000) this.stepSamples.push(ms);
  }

  private processPending(): void {
    while (this.pending.length && this.pending[0]!.atMs <= this.clockMs) {
      const pen = this.pending[0]!;
      pen.pose ??= this.spawnPose(pen.spec, pen.x);
      const waited = this.clockMs - pen.waitedFrom;
      if (this.isFree(pen.spec, pen.pose.p) || waited >= this.tr.release_wait_ms) {
        this.pending.shift();
        this.release(pen);
      } else {
        // место занято: ждём, остальные — тоже (порядок выпуска по расписанию сохраняется)
        break;
      }
    }
  }

  /** Страховка: центр вне ящика или ниже пола → вернуть сверху, считаем случаи. */
  private insurance(): void {
    const { inner_w_u: W, depth_u: D } = this.tr;
    const m = this.m;
    for (const { body, spec } of this.bodies.values()) {
      const t = body.translation();
      const x = t.x / m;
      const y = t.y / m;
      const z = t.z / m;
      if (!Number.isFinite(x + y + z) || Math.abs(x) > W / 2 || z < 0 || z > D || y < 0) {
        this.stats.insuranceCount++;
        const { p, q } = this.spawnPose(spec, Number.isFinite(x) ? x : 0);
        body.setTranslation({ x: p[0] * m, y: p[1] * m, z: p[2] * m }, true);
        body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
  }

  allAsleep(): boolean {
    for (const { body } of this.bodies.values()) if (!body.isSleeping()) return false;
    return true;
  }

  private checkSettle(): void {
    if (this.pending.length) return;
    if (this.settledAtMs === null && this.bodies.size > 0 && this.allAsleep()) this.settledAtMs = this.clockMs;
    if (this.settledAtMs === null && !this.frozen && this.clockMs >= this.tr.freeze_ms) {
      // не уснувшие замораживаются как есть; на счёт не влияет
      for (const { body } of this.bodies.values()) {
        if (!body.isSleeping()) {
          body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          body.sleep();
        }
      }
      this.frozen = true;
      this.stats.freezeCount++;
      this.settledAtMs = this.clockMs;
    }
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** Выпустить всё сейчас (принудительно к fall_ms). */
  flushPending(): void {
    while (this.pending.length) this.release(this.pending.shift()!);
  }

  // ---------- запросы ----------
  poses(): Pose[] {
    const m = this.m;
    const out: Pose[] = [];
    for (const [id, { body }] of this.bodies) {
      const t = body.translation();
      const r = body.rotation();
      out.push({ id, p: [t.x / m, t.y / m, t.z / m], q: [r.x, r.y, r.z, r.w] });
    }
    return out;
  }

  sleepingCount(): number {
    let n = 0;
    for (const { body } of this.bodies.values()) if (body.isSleeping()) n++;
    return n;
  }

  /** Луч (в системе ящика, u) → id первого тела на луче или null. Стенки и стекло луч не берёт. */
  pick(origin: [number, number, number], dir: [number, number, number], maxU = 5000): number | null {
    const m = this.m;
    const len = Math.hypot(...dir) || 1;
    const ray = new RAPIER.Ray({ x: origin[0] * m, y: origin[1] * m, z: origin[2] * m }, { x: dir[0] / len, y: dir[1] / len, z: dir[2] / len });
    const hit = this.world.castRay(ray, maxU * m, true, undefined, rayMask);
    if (!hit) return null;
    const parent = hit.collider.parent();
    if (!parent) return null;
    for (const [id, e] of this.bodies) if (e.body.handle === parent.handle) return id;
    return null;
  }

  remove(id: number): void {
    const e = this.bodies.get(id);
    if (!e) return;
    this.world.removeRigidBody(e.body);
    this.bodies.delete(id);
    // после снятия тела соседей будит Rapier; отсчёт сна — заново
    this.settledAtMs = null;
    this.frozen = false;
    this.clockMs = 0;
    this.active = true;
  }

  /** Снимок позы кучи: id, позиция, кватернион (heap_snapshot). */
  snapshot(): Pose[] {
    return this.poses();
  }

  /** Восстановление: тела появляются спящими, куча не доосядет. */
  restore(snap: Pose[], specs: Map<number, BodySpec>): void {
    this.clear();
    for (const s of snap) {
      const spec = specs.get(s.id);
      if (spec) this.createBody(spec, s.p, s.q, true);
    }
    this.active = false;
  }

  clear(): void {
    for (const { body } of this.bodies.values()) this.world.removeRigidBody(body);
    this.bodies.clear();
    this.pending = [];
    this.settledAtMs = null;
    this.frozen = false;
    this.active = false;
    this.clockMs = 0;
    this.acc = 0;
  }

  /** Максимум перелива над краем, u (0, если куча ниже края). Верх тела — по повёрнутой коробке. */
  overflowU(): number {
    const m = this.m;
    let top = 0;
    for (const { body, spec } of this.bodies.values()) {
      const t = body.translation();
      const r = body.rotation();
      const hy = (Math.abs(rotY(r, 0)) * spec.box[0] + Math.abs(rotY(r, 1)) * spec.box[1] + Math.abs(rotY(r, 2)) * spec.box[2]) / 2;
      top = Math.max(top, t.y / m + hy);
    }
    return Math.max(0, top - this.tr.rim_h_u);
  }

  /** Есть ли тело, чей центр выше края. */
  anyCenterAboveRim(): boolean {
    const m = this.m;
    for (const { body } of this.bodies.values()) if (body.translation().y / m > this.tr.rim_h_u) return true;
    return false;
  }

  dispose(): void {
    this.world.free();
  }
}

/** Компонента Y мировой оси в локальной оси `axis` (0 x, 1 y, 2 z) для кватерниона r. */
function rotY(r: { x: number; y: number; z: number; w: number }, axis: number): number {
  const { x, y, z, w } = r;
  if (axis === 0) return 2 * (x * y + w * z);
  if (axis === 1) return 1 - 2 * (x * x + z * z);
  return 2 * (y * z - w * x);
}

export function eulerToQuat(x: number, y: number, z: number): [number, number, number, number] {
  const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
