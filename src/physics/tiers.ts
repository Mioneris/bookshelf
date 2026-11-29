import RAPIER from '@dimforge/rapier3d-compat';
import { initRapier, type BodySpec, type PhysicsParams, type Pose, type Surfaces } from './tray';
import { stuckOnShelf } from './shelfShake';
import { style } from '../data/style';

// Мир ярусов (Ф2ж): предметы на досках — тела Rapier, стеллаж — кинематическое тело (позиционное).
// Система координат — та же, что у ящика: x от центра, y вверх от верха пола ящика, z от задней стенки ящика
// (задняя стенка ящика стоит на кромке нижней доски; доски лежат на z < 0). Единицы снаружи — u.
// Мир не знает про ориентацию экрана и про сцену; шагает только во время встряски (шаги делает вызывающий).

/** Геометрия стеллажа в системе ящика. Числа приходят из данных (style.json, catalog.json, config.json). */
export interface TierGeom {
  tiers: number;
  /** y верха пола яруса i (верх доски под ним), u */
  floorY: number[];
  /** толщина доски по виду, u (верх — floorY, коллайдер уходит вниз на collider_t_u) */
  board_u: number;
  /** половина ширины доски (bounds_u модели), u */
  board_half_w_u: number;
  /** половина внутренней ширины между боковинами, u */
  inner_half_w_u: number;
  /** z заднего и переднего края доски в системе ящика (передний = 0) */
  board_back_z: number;
  board_front_z: number;
  /** z плоскости задника, u (коллайдер уходит назад на collider_t_u) */
  back_z: number;
  /** толщина коллайдеров стеллажа, u (≥ 25, допущение 25: config.tray.wall_u) */
  collider_t_u: number;
  /** y низа нижней доски */
  bottom_y: number;
  /** шаг ярусов, u */
  pitch_u: number;
  /** y верха блока */
  top_y: number;
}


export interface TierGeomInput {
  tiers: number;
  px_per_u: number;
  tier_pitch_px: number;
  board_px: number;
  /** bounds_u доски: min.x, max.x, min.z, max.z */
  board_bounds: { min: [number, number, number]; max: [number, number, number] };
  inner_w_px: number;
  /** z задника в системе стеллажа (фасад = 0): −(shelf_front − 2) */
  back_z_shelf: number;
  /** фасад → кромка доски: z_offset_u − shelf_front */
  z_offset_u: number;
  shelf_front_u: number;
  wall_u: number;
  /** подъём ярусов над опорным положением, u (0 для 3 ярусов) */
  lift_u: number;
}

export function buildTierGeom(i: TierGeomInput): TierGeom {
  const pitch = i.tier_pitch_px / i.px_per_u;
  const board = i.board_px / i.px_per_u;
  // lift_u: ящик стоит по опорной (3 яруса) высоте полки, ярусы короткой полки — выше на эту разницу (Ф3ж)
  const bottom = style.render3d.tray.below_shelf_u + i.lift_u;
  const floorY: number[] = [];
  for (let t = 0; t < i.tiers; t++) floorY.push(bottom + board + (i.tiers - 1 - t) * pitch);
  // кромка доски = z_offset_u в стенной системе → 0 в системе ящика; доска простирается назад на её bounds_u
  const front = 0;
  const depth = i.board_bounds.max[2] - i.board_bounds.min[2];
  return {
    tiers: i.tiers,
    floorY,
    board_u: board,
    board_half_w_u: (i.board_bounds.max[0] - i.board_bounds.min[0]) / 2,
    inner_half_w_u: i.inner_w_px / i.px_per_u / 2,
    board_back_z: front - depth,
    board_front_z: front,
    back_z: i.back_z_shelf + (i.shelf_front_u - i.z_offset_u),
    collider_t_u: i.wall_u,
    bottom_y: bottom,
    pitch_u: pitch,
    top_y: bottom + board + i.tiers * pitch,
  };
}

const G_BODY = 0x0004;
const G_SHELF = 0x0008;
const maskTierBody = (G_BODY << 16) | (G_BODY | G_SHELF);
const maskShelf = (G_SHELF << 16) | G_BODY;

export interface TierInit {
  spec: BodySpec;
  tier: number;
  /** центр по x, u */
  x: number;
  /** сдвиг назад по книге (ShelfSlot.back), u */
  back: number;
  /** z центра коллайдера не от слота, если известен (вернуть/поставить) */
  z?: number;
}

/** Книга/мелочь стоит корешком на book_spine: центр коллайдера по z в системе ящика. */
export function slotCenterZ(spec: BodySpec, back: number, bookSpineZ: number, zOffsetU: number): number {
  return bookSpineZ - back - spec.box[2] / 2 - zOffsetU;
}

export class TierWorld {
  readonly world: RAPIER.World;
  readonly bodies = new Map<number, { body: RAPIER.RigidBody; spec: BodySpec; tier: number; halfZ: number }>();
  private readonly shelf: RAPIER.RigidBody;
  private readonly dt: number;
  private readonly m: number;
  /** шагов в секунду */
  readonly hz: number;
  /** сколько шагов сделано / активность */
  active = false;
  clockMs = 0;
  steps = 0;
  /** смещение стеллажа сейчас, u */
  offset: [number, number, number] = [0, 0, 0];

  constructor(private readonly ph: PhysicsParams, private readonly geom: TierGeom, private readonly surf: Surfaces) {
    this.m = ph.m_per_u;
    this.dt = 1 / ph.hz;
    this.hz = ph.hz;
    this.world = new RAPIER.World({ x: 0, y: -ph.g, z: 0 });
    this.world.timestep = this.dt;
    this.world.integrationParameters.numSolverIterations = ph.solver_iters;
    this.shelf = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.buildShelf();
  }

  private buildShelf(): void {
    const g = this.geom;
    const m = this.m;
    const T = g.collider_t_u;
    const add = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void => {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx * m, hy * m, hz * m)
          .setTranslation(cx * m, cy * m, cz * m)
          .setFriction(this.surf.tray.friction)
          .setRestitution(this.surf.tray.restitution)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
          .setCollisionGroups(maskShelf),
        this.shelf,
      );
    };
    const depth = g.board_front_z - g.board_back_z;
    // верхи досок: полы ярусов и верх самой верхней (потолок яруса 0). Коллайдер доски — по виду (board_u) вниз, чтобы не
    // залезать в проём нижнего яруса (зазор 89 u при книгах до 87 u); нижняя доска — толщиной collider_t_u (под ней ничего нет).
    // Допущение 25 (≥ 25 u) относится к стенкам и полу ящика; доски стеллажа — коллайдер по виду ≈ 13,7 u при включённом CCD (reports/F2zh-answers.md).
    const tops = [...g.floorY, g.floorY[0]! + g.pitch_u];
    tops.forEach((top, k) => {
      const t = k === g.tiers - 1 ? T : g.board_u;
      add(0, top - t / 2, g.board_back_z + depth / 2, g.board_half_w_u, t / 2, depth / 2);
    });
    const h = g.top_y - g.bottom_y + T;
    const cy = g.bottom_y - T + h / 2;
    for (const s of [-1, 1]) add(s * (g.inner_half_w_u + T / 2), cy, g.board_back_z + depth / 2, T / 2, h / 2, depth / 2);
    add(0, cy, g.back_z - T / 2, g.board_half_w_u, h / 2, T / 2);
  }

  /** Тело на ярусе: спящее, коробка по collider_u (как в ящике). */
  addItem(it: TierInit): void {
    const m = this.m;
    const { spec } = it;
    const y = this.geom.floorY[it.tier]! + spec.box[1] / 2;
    const z = it.z ?? 0;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(it.x * m, y * m, z * m)
      .setLinearDamping(this.ph.lin_damping)
      .setAngularDamping(this.ph.ang_damping)
      .setCcdEnabled(this.ph.ccd)
      .setSleeping(true);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid((spec.box[0] / 2) * m, (spec.box[1] / 2) * m, (spec.box[2] / 2) * m)
        .setDensity(1)
        .setFriction(this.surf.falling.friction)
        .setRestitution(spec.isItem ? this.surf.falling.restitution_item : this.surf.falling.restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(maskTierBody),
      body,
    );
    this.bodies.set(spec.id, { body, spec, tier: it.tier, halfZ: spec.box[2] / 2 });
  }

  remove(id: number): void {
    const e = this.bodies.get(id);
    if (!e) return;
    this.world.removeRigidBody(e.body);
    this.bodies.delete(id);
  }

  clear(): void {
    for (const { body } of this.bodies.values()) this.world.removeRigidBody(body);
    this.bodies.clear();
    this.active = false;
    this.clockMs = 0;
    this.steps = 0;
    this.setShelfOffset(0, 0, 0);
    this.shelf.setTranslation({ x: 0, y: 0, z: 0 }, true);
  }

  /** Начало встряски: тела просыпаются, часы с нуля. */
  begin(): void {
    this.active = true;
    this.clockMs = 0;
    this.steps = 0;
    for (const { body } of this.bodies.values()) body.wakeUp();
  }

  /** Остановить мир (все ушли, страховка или конец): ярус больше не шагает. */
  stop(): void {
    this.active = false;
    this.setShelfOffset(0, 0, 0);
    this.shelf.setTranslation({ x: 0, y: 0, z: 0 }, true);
  }

  setShelfOffset(x: number, y: number, z: number): void {
    this.offset = [x, y, z];
    this.shelf.setNextKinematicTranslation({ x: x * this.m, y: y * this.m, z: z * this.m });
  }

  /** Один шаг 1/hz: часы идут, стеллаж уже поставлен в положение setShelfOffset. */
  step(): void {
    if (!this.active) return;
    this.clockMs += this.dt * 1000;
    this.steps++;
    this.world.step();
  }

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

  dynamicCount(): number {
    let n = 0;
    for (const { body } of this.bodies.values()) if (!body.isSleeping()) n++;
    return n;
  }

  /**
   * Ушедшие с яруса тела: центр ниже пола яруса и дальше кромки доски (с учётом сдвига стеллажа) — они в падении, ящик их ждёт.
   * Возвращает позу и скорость для передачи в мир ящика.
   */
  departed(): { id: number; p: [number, number, number]; q: [number, number, number, number]; v: [number, number, number]; w: [number, number, number] }[] {
    const m = this.m;
    const out: ReturnType<TierWorld['departed']> = [];
    for (const [id, e] of this.bodies) {
      const t = e.body.translation();
      const y = t.y / m;
      const z = t.z / m;
      const floor = this.geom.floorY[e.tier]! + this.offset[1];
      const front = this.geom.board_front_z + this.offset[2];
      if (y < floor && z > front + e.halfZ) {
        const r = e.body.rotation();
        const v = e.body.linvel();
        const w = e.body.angvel();
        out.push({ id, p: [t.x / m, y, z], q: [r.x, r.y, r.z, r.w], v: [v.x / m, v.y / m, v.z / m], w: [w.x, w.y, w.z] });
      }
    }
    return out;
  }

  /** Страховка B (шаг 5): тела, не ушедшие с яруса к fall_ms (чистый предикат stuckOnShelf). */
  stuck(): number[] {
    const m = this.m;
    const ids: number[] = [];
    for (const [id, e] of this.bodies) {
      const t = e.body.translation();
      const b = { y: t.y / m, floorY: this.geom.floorY[e.tier]! + this.offset[1], z: t.z / m, boardFrontZ: this.geom.board_front_z + this.offset[2], halfZ: e.halfZ };
      if (stuckOnShelf(b)) ids.push(id);
    }
    return ids;
  }

  dispose(): void {
    this.world.free();
  }
}

export { initRapier };
