import RAPIER from '@dimforge/rapier3d-compat';

// Лоток на Rapier 3D. Единицы снаружи — u (1 u = physics.m_per_u метров), система — «ящик»:
// x от центра, y вверх от верха пола, z от стены (внутри ящика z ∈ [0, depth_u]).
// Движок рендера не знает: three здесь не импортируется.

/** Правило выпуска B: config.json → tray.release (R-14). Все числа — данные, в коде их нет. */
export interface ReleaseRule {
  above_rim_u: number;
  free_margin_u: number;
  roll_rad: number;
  tilt_rad: number;
  yaw_rad: number;
  vy_u_s: [number, number];
  vx_wave_u_s: [number, number];
  vx_rand_u_s: number;
  spin_y_rad_s: number;
  spin_z_rand_rad_s: number;
  spin_z_per_roll: number;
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
  /** правило выпуска (config.json → tray.release) */
  release: ReleaseRule;
  /** Rapier lengthUnit, м (config.json → physics.length_unit) */
  length_unit: number;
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
/** Начало контакта тела с телом или стенкой: относительная скорость по нормали контакта, м/с. */
export interface ContactEvent {
  /** id тела (у пары тело–тело — первого) */
  body: number;
  speedMps: number;
  /** тело — мелочь (spec.isItem) */
  isItem: boolean;
}
export interface Stats {
  insuranceCount: number;
  freezeCount: number;
  stepMs: number;
}

interface Pose0 {
  p: [number, number, number];
  q: [number, number, number, number];
  /** крен вокруг z, рад: от него зависит вращение при выпуске */
  roll: number;
}

interface Pending {
  spec: BodySpec;
  pose?: Pose0;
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
  /** сторона волны: −1 — слева направо, 1 — справа налево */
  private waveSide: -1 | 1 = 1;
  /** тела, созданные в этом шаге: в запросах сцены (BVH) они появятся только после world.step() */
  private spawnedThisStep: { p: [number, number, number]; box: [number, number, number] }[] = [];
  readonly stepSamples: number[] = [];
  /** Приёмник событий контакта (звук кучи): без него очередь событий не создаётся и шаг ничего не считает. */
  private contactSink: ((e: ContactEvent) => void) | null = null;
  private events: RAPIER.EventQueue | null = null;
  private readonly colliderBody = new Map<number, number>();
  /** скорости тел до шага: после шага решатель уже погасил скорость удара */
  private readonly preVel = new Map<number, [number, number, number]>();

  constructor(private readonly ph: PhysicsParams, private readonly tr: TrayParams, private readonly surf: Surfaces) {
    this.m = ph.m_per_u;
    this.dt = 1 / ph.hz;
    this.world = new RAPIER.World({ x: 0, y: -ph.g, z: 0 });
    this.world.timestep = this.dt;
    this.world.integrationParameters.numSolverIterations = ph.solver_iters;
    this.world.integrationParameters.lengthUnit = tr.length_unit;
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
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid((spec.box[0] / 2) * m, (spec.box[1] / 2) * m, (spec.box[2] / 2) * m)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)
        .setDensity(1)
        .setFriction(this.surf.falling.friction)
        .setRestitution(spec.isItem ? this.surf.falling.restitution_item : this.surf.falling.restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(maskBody),
      body,
    );
    this.colliderBody.set(collider.handle, spec.id);
    this.bodies.set(spec.id, { body, spec });
    return body;
  }

  /** Выпуск по расписанию: тело появится не раньше atMs и когда место свободно (≤ release_wait_ms ожидания). */
  scheduleRelease(spec: BodySpec, atMs: number, x: number): void {
    this.pending.push({ spec, atMs, x, waitedFrom: atMs });
    this.pending.sort((a, b) => a.atMs - b.atMs);
  }

  /** Тело ушло с яруса (Ф2ж): продолжает падение в ящике с той же позой и скоростью (u, u/с, рад/с). */
  adopt(spec: BodySpec, p: [number, number, number], q: [number, number, number, number], v: [number, number, number], w: [number, number, number]): void {
    const b = this.createBody(spec, p, q, false);
    const m = this.m;
    b.setLinvel({ x: v[0] * m, y: v[1] * m, z: v[2] * m }, true);
    b.setAngvel({ x: w[0], y: w[1], z: w[2] }, true);
    this.settledAtMs = null;
    this.active = true;
  }

  /** Игрок бросил предмет в лоток: падает сверху над точкой x (u от центра ящика), по тому же правилу выпуска. */
  dropIn(spec: BodySpec, x: number): void {
    const pose = this.spawnPose(spec);
    const half = this.tr.inner_w_u / 2 - spec.box[0] / 2 - 1;
    pose.p[0] = Math.max(-half, Math.min(half, x));
    this.pending.push({ spec, pose, atMs: this.clockMs, x, waitedFrom: this.clockMs });
    this.pending.sort((a, b) => a.atMs - b.atMs);
    this.settledAtMs = null;
    this.active = true;
  }

  /** Сторона волны (releaseSchedule().side): −1 — слева направо, снос по X туда же. */
  setWaveSide(side: -1 | 1): void {
    this.waveSide = side;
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

  private spawnPose(spec: BodySpec): Pose0 {
    const { inner_w_u: W, depth_u: D, rim_h_u: H, release: R } = this.tr;
    const [bw, bh, bd] = spec.box;
    const halfX = W / 2 - bw / 2 - 1;
    // X и Z случайные (от seed), нижняя точка на above_rim_u над краем
    const px = this.sym() * halfX;
    const zr = Math.max(0, (D - bd) / 2 - 1);
    const pz = D / 2 + this.sym() * zr;
    const py = H + R.above_rim_u + bh / 2;
    // крен вокруг z, наклон по x, поворот по y — равномерно ± из данных
    const roll = this.sym() * R.roll_rad;
    const q = eulerToQuat(this.sym() * R.tilt_rad, this.sym() * R.yaw_rad, roll);
    return { p: [px, py, pz], q, roll };
  }

  private isFree(spec: BodySpec, p: [number, number, number]): boolean {
    const m = this.m;
    const mg = this.tr.release.free_margin_u;
    const shape = new RAPIER.Cuboid(((spec.box[0] + mg) / 2) * m, ((spec.box[1] + mg) / 2) * m, ((spec.box[2] + mg) / 2) * m);
    let hit = false;
    this.world.intersectionsWithShape({ x: p[0] * m, y: p[1] * m, z: p[2] * m }, { x: 0, y: 0, z: 0, w: 1 }, shape, () => ((hit = true), false), undefined, rayMask);
    if (hit) return false;
    const mgn = this.tr.release.free_margin_u;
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
    const { p, q, roll } = pen.pose ?? this.spawnPose(pen.spec);
    const b = this.createBody(pen.spec, p, q, false);
    this.spawnedThisStep.push({ p, box: pen.spec.box });
    const R = this.tr.release;
    const m = this.m;
    // вниз равномерно; по X: знак хода волны × равномерно vx_wave + равномерно ±vx_rand (side −1 — слева направо, то есть к +x)
    const vy = this.range(R.vy_u_s);
    const vx = -this.waveSide * this.range(R.vx_wave_u_s) + this.sym() * R.vx_rand_u_s;
    b.setLinvel({ x: vx * m, y: -vy * m, z: 0 }, true);
    b.setAngvel({ x: 0, y: this.sym() * R.spin_y_rad_s, z: this.sym() * R.spin_z_rand_rad_s + R.spin_z_per_roll * roll }, true);
  }

  private range([lo, hi]: [number, number]): number {
    return lo + this.rnd() * (hi - lo);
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
    const sink = this.contactSink;
    if (sink) this.snapshotVelocities();
    this.world.step(sink ? this.events! : undefined);
    if (sink) this.drainContacts(sink);
    this.insurance();
    if (this.active) this.checkSettle();
    const ms = performance.now() - t0;
    this.stats.stepMs = ms;
    if (this.stepSamples.length < 20000) this.stepSamples.push(ms);
  }

  /** Включить (fn) или выключить (null) события контакта. Тела на динамику не влияют. */
  setContactSink(fn: ((e: ContactEvent) => void) | null): void {
    this.contactSink = fn;
    if (fn && !this.events) this.events = new RAPIER.EventQueue(true);
    if (!fn) this.preVel.clear();
  }

  private snapshotVelocities(): void {
    for (const [id, e] of this.bodies) {
      const v = e.body.linvel();
      const a = this.preVel.get(id);
      if (a) {
        a[0] = v.x;
        a[1] = v.y;
        a[2] = v.z;
      } else this.preVel.set(id, [v.x, v.y, v.z]);
    }
  }

  private drainContacts(sink: (e: ContactEvent) => void): void {
    this.events!.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const b1 = this.colliderBody.get(h1);
      const b2 = this.colliderBody.get(h2);
      if (b1 === undefined && b2 === undefined) return;
      const v1 = (b1 !== undefined && this.preVel.get(b1)) || [0, 0, 0];
      const v2 = (b2 !== undefined && this.preVel.get(b2)) || [0, 0, 0];
      const rel = [v1[0]! - v2[0]!, v1[1]! - v2[1]!, v1[2]! - v2[2]!];
      let speed = Math.hypot(rel[0]!, rel[1]!, rel[2]!);
      const c1 = this.world.getCollider(h1);
      const c2 = this.world.getCollider(h2);
      if (c1 && c2) {
        this.world.contactPair(c1, c2, (manifold) => {
          const n = manifold.normal();
          speed = Math.abs(rel[0]! * n.x + rel[1]! * n.y + rel[2]! * n.z);
        });
      }
      const body = (b1 ?? b2)!;
      sink({ body, speedMps: speed, isItem: this.bodies.get(body)?.spec.isItem ?? false });
    });
  }

  private processPending(): void {
    // независимый выпуск: каждое тело ждёт место само (release_wait_ms на тело), остальные не задерживает
    for (let i = 0; i < this.pending.length && this.pending[i]!.atMs <= this.clockMs; ) {
      const pen = this.pending[i]!;
      pen.pose ??= this.spawnPose(pen.spec);
      const waited = this.clockMs - pen.waitedFrom;
      if (this.isFree(pen.spec, pen.pose.p) || waited >= this.tr.release_wait_ms) {
        this.pending.splice(i, 1);
        this.release(pen);
      } else {
        i++;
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
        const { p, q } = this.spawnPose(spec);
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

  /** Число не спящих тел (Г8). */
  awakeCount(): number {
    let n = 0;
    for (const { body } of this.bodies.values()) if (!body.isSleeping()) n++;
    return n;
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

  private forget(body: RAPIER.RigidBody): void {
    const c = body.numColliders() > 0 ? body.collider(0) : null;
    if (c) this.colliderBody.delete(c.handle);
  }

  remove(id: number): void {
    const e = this.bodies.get(id);
    if (!e) return;
    this.forget(e.body);
    this.world.removeRigidBody(e.body);
    this.bodies.delete(id);
    this.preVel.delete(id);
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
    for (const { body } of this.bodies.values()) {
      this.forget(body);
      this.world.removeRigidBody(body);
    }
    this.bodies.clear();
    this.preVel.clear();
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
