import {
  BatchedMesh,
  Color,
  Group,
  Matrix4,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { DEPTH, U } from './coords';
import { flightAt } from './flight';
import type { ModelLibrary } from './models/library';
import type { Stage } from './stage';
import { style } from '../data/style';

export type ItemKind = 'book' | 'mag' | 'comic' | 'item';

/** Предмет уровня: что нужно сцене и физике. Источник набора (genSet) — Ф2б; пока dev-заглушка. */
export interface ItemSpec {
  id: number;
  kind: ItemKind;
  /** имя модели в каталоге */
  model: string;
  hue: number;
  hgt: number;
  /** ширина на ярусе, u */
  w: number;
  /** коллайдер в лотке: ширина × высота × глубина, u — без запаса */
  box: [number, number, number];
}

export interface ShelfSlot {
  tier: number;
  /** центр предмета по X от центра стеллажа, u */
  x: number;
  /** разброс назад, u (≤ 2,4) */
  back: number;
}

interface Entry {
  spec: ItemSpec;
  instance: number;
  batch: BatchedMesh;
  /** смещение от центра коллайдера до начала модели, u */
  anchor: Vector3;
  mode: 'shelf' | 'body' | 'free';
  slot?: ShelfSlot;
  pos: Vector3;
  quat: Quaternion;
  visible: boolean;
  /** что записано в батч (видимость с учётом hideHeap) */
  shown?: boolean;
  /** сглаженный X на ярусе (привязка за input.snap_ms) */
  curX?: number;
  /** рука: готовая матрица мира */
  free?: Matrix4;
  fly?: { t0: number; fromX: number; fromY: number; dur: number };
  stomp?: number;
  jiggle?: { t0: number; dir: number };
  hop?: number;
  flash?: number;
}

/** Эффекты отклика на полке: числа из style.json → motion.place / finale. */
const PLACE = style.motion.place;
/** R-44 п. 1 (v23): влёт спереди без дуги и притопа; нет ключа — прежний полёт */
const PV = (style.motion as unknown as { place_v23?: { flight_ms: number; z_until: number; arc_px: number; stomp_amp: number; scale_from: number; rot_from_deg: number } }).place_v23;
const HAND_FRONT = (style.render3d.depth_u as unknown as { hand_front_v23?: number }).hand_front_v23;
const FINALE = style.motion.finale;
const FLASH = new Color(1.9, 1.75, 1.3);
const WHITE = new Color(1, 1, 1);

const tmpM = new Matrix4();
const tmpQ = new Quaternion();
const tmpR = new Matrix4();
const tmpV = new Vector3();
const tmpC = new Color();

/**
 * Предметы на полке и тела в лотке. Слияние вызовов: BatchedMesh — один вызов на материал атласа
 * (книги/журналы/комиксы — atlas, мелочи — atlas_flat), и в основном проходе, и в тени.
 */
export class ItemField {
  readonly group = new Group();
  /** время поля, мс (растёт в update) */
  nowMs = 0;
  /** R-32: куча в ящике не рисуется (экран результата); физика и сама куча не меняются */
  hideHeap = false;
  /** привязка: за сколько мс предмет едет на место (input.snap_ms) */
  snapMs = 120;
  private readonly entries = new Map<number, Entry>();
  private readonly batches: BatchedMesh[] = [];

  constructor(private readonly stage: Stage, private readonly lib: ModelLibrary, specs: ItemSpec[]) {
    this.group.name = 'items';
    // по материалам: оценка буферов
    const byMat = new Map<Material, { geos: Map<string, number>; count: number; v: number; i: number }>();
    const matOf = (model: string): Material => lib.baked(model)[0]!.material;
    for (const s of specs) {
      const mat = matOf(s.model);
      let b = byMat.get(mat);
      if (!b) byMat.set(mat, (b = { geos: new Map(), count: 0, v: 0, i: 0 }));
      b.count++;
      if (!b.geos.has(s.model)) {
        b.geos.set(s.model, 1);
        for (const p of lib.baked(s.model)) {
          b.v += p.geometry.getAttribute('position').count;
          b.i += p.geometry.getIndex()?.count ?? 0;
        }
      }
    }
    const batchOf = new Map<Material, BatchedMesh>();
    const geoIds = new Map<string, number>();
    for (const [mat, b] of byMat) {
      const bm = new BatchedMesh(b.count, b.v, b.i, mat);
      bm.perObjectFrustumCulled = false;
      bm.sortObjects = false;
      bm.frustumCulled = false;
      bm.castShadow = true;
      bm.receiveShadow = true;
      this.group.add(bm);
      this.batches.push(bm);
      batchOf.set(mat, bm);
    }
    for (const s of specs) {
      const mat = matOf(s.model);
      const bm = batchOf.get(mat)!;
      const key = s.model;
      let gid = geoIds.get(key);
      if (gid === undefined) {
        const parts = lib.baked(s.model);
        gid = bm.addGeometry(parts[0]!.geometry); // у предметов атласа одна часть
        geoIds.set(key, gid);
      }
      const inst = bm.addInstance(gid);
      this.entries.set(s.id, {
        spec: s,
        instance: inst,
        batch: bm,
        anchor: new Vector3(0, -s.box[1] / 2, s.box[2] / 2), // начало модели относительно центра коллайдера
        mode: 'shelf',
        pos: new Vector3(),
        quat: new Quaternion(),
        visible: true,
      });
    }
    for (const e of this.entries.values()) e.batch.setColorAt(e.instance, WHITE);
    stage.root.add(this.group);
  }

  specs(): ItemSpec[] {
    return [...this.entries.values()].map((e) => e.spec);
  }

  /** jump — без плавной привязки (старт набора, возврат на место). */
  setShelf(id: number, slot: ShelfSlot, jump = true): void {
    const e = this.entries.get(id)!;
    e.mode = 'shelf';
    e.slot = slot;
    if (jump || e.curX === undefined) e.curX = slot.x;
  }

  /** Рука: матрица мира задаёт игра (Play) каждый кадр. null — вернуть на полку/в тело. */
  setFree(id: number, m: Matrix4 | null): void {
    const e = this.entries.get(id);
    if (!e) return;
    if (m) {
      e.mode = 'free';
      e.free = m;
    } else if (e.mode === 'free') {
      e.mode = e.slot ? 'shelf' : 'body';
    }
  }

  /** Высота предмета в u (по коллайдеру), для руки. */
  boxOf(id: number): [number, number, number] {
    return this.entries.get(id)!.spec.box;
  }

  /** Полёт по дуге place.flight_ms из точки (x u, y px вниз от верха блока), затем притоп, соседи вздрагивают, блик. */
  fly(id: number, fromXu: number, fromYpx: number, dur = PV ? PV.flight_ms : PLACE.flight_ms): void {
    const e = this.entries.get(id);
    if (!e) return;
    e.fly = { t0: this.nowMs, fromX: fromXu, fromY: fromYpx, dur };
    e.stomp = this.nowMs + dur;
    e.flash = this.nowMs + dur;
  }

  jiggle(id: number, dir: number): void {
    const e = this.entries.get(id);
    if (e) e.jiggle = { t0: this.nowMs, dir };
  }

  /** Подскок финальной волны через delay мс. */
  hop(id: number, delayMs: number): void {
    const e = this.entries.get(id);
    if (e) {
      e.hop = this.nowMs + delayMs;
      e.flash = this.nowMs + delayMs;
    }
  }

  /** Все ли отклики (полёт, притоп, блик) закончились. */
  settled(): boolean {
    for (const e of this.entries.values()) {
      if (e.fly && this.nowMs < e.fly.t0 + e.fly.dur) return false;
    }
    return true;
  }

  /** Поза тела в системе ящика: позиция центра коллайдера (u) и кватернион. */
  setBody(id: number, p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }): void {
    const e = this.entries.get(id)!;
    e.mode = 'body';
    e.pos.set(p.x, p.y, p.z);
    e.quat.set(q.x, q.y, q.z, q.w);
  }

  setVisible(id: number, v: boolean): void {
    const e = this.entries.get(id);
    if (!e) return;
    e.visible = v;
    this.applyVisible(e);
  }

  private applyVisible(e: Entry): void {
    const v = e.visible && !(this.hideHeap && e.mode === 'body');
    if (e.shown === v) return;
    e.shown = v;
    e.batch.setVisibleAt(e.instance, v);
  }

  /** Записать матрицы в батчи: полка — по текущей (возможно промежуточной) раскладке, тела — по ящику. dt — мс. */
  update(dtMs = 16.7): void {
    const l = this.stage.layout;
    if (!l) return;
    this.nowMs += dtMs;
    const now = this.nowMs;
    const shelf = l.zones.shelf;
    const shelfLayer = this.stage.layerMatrix([shelf[0] + shelf[2] / 2 + this.stage.shelfOffsetPx[0], shelf[1] - this.stage.shelfOffsetPx[1]], DEPTH.book_spine, l.worldScale);
    const m = this.stage.shelfMetrics();
    const pxu = style.geometry.px_per_u;
    const ease = 1 - Math.exp(-dtMs / Math.max(1, this.snapMs / 3));
    for (const e of this.entries.values()) {
      this.applyVisible(e);
      if (e.mode === 'free' && e.free) {
        tmpM.copy(e.free);
      } else if (e.mode === 'shelf' && e.slot) {
        if (e.curX === undefined) e.curX = e.slot.x;
        else e.curX += (e.slot.x - e.curX) * ease;
        if (Math.abs(e.slot.x - e.curX) < 0.02) e.curX = e.slot.x;
        let x = e.curX;
        let floorU = m.floorPx(e.slot.tier) / pxu; // вниз от верха блока
        let flyM: Matrix4 | null = null;
        if (e.fly) {
          const k = (now - e.fly.t0) / e.fly.dur;
          if (k >= 1) e.fly = undefined;
          else if (PV && HAND_FRONT !== undefined && k >= 0) {
            // R-44 п. 1: из руки (глубина HAND_FRONT, масштаб in_hand.scale, поворот) на полку; z приходит к полке к z_until, дуги и притопа нет
            const { q, depth } = flightAt(k, PV.z_until, HAND_FRONT, DEPTH.book_spine);
            const fx = e.fly.fromX + (x - e.fly.fromX) * q;
            const fy0 = e.fly.fromY + (e.spec.box[1] / 2) * pxu * PV.scale_from; // начало модели — низ книги: h/2 ниже точки руки
            const fy = fy0 + (floorU * pxu - fy0) * q; // px вниз от верха блока
            const sh = this.stage.layout!.zones.shelf;
            const cxPx = sh[0] + sh[2] / 2 + this.stage.shelfOffsetPx[0];
            const ws = l.worldScale;
            const scale = (PV.scale_from + (1 - PV.scale_from) * q) * ws;
            flyM = this.stage.layerMatrix([cxPx + fx * pxu * ws, sh[1] - this.stage.shelfOffsetPx[1] + fy * ws], depth, scale);
            flyM.multiply(tmpR.makeRotationZ((PV.rot_from_deg * (1 - q) * Math.PI) / 180));
          } else {
            const q = k < 0 ? 0 : k * k * (3 - 2 * k);
            x = e.fly.fromX + (x - e.fly.fromX) * q;
            const fromU = e.fly.fromY / pxu;
            floorU = fromU + (floorU - fromU) * q + (PLACE.arc_px / pxu) * Math.sin(Math.PI * q) * -1;
          }
        }
        if (e.hop !== undefined) {
          const k = (now - e.hop) / FINALE.hop_ms;
          if (k >= 1) e.hop = undefined;
          else if (k >= 0) floorU -= (FINALE.hop_px / pxu) * Math.sin(Math.PI * k);
        }
        let rotZ = 0;
        let sy = 1;
        if (e.stomp !== undefined && now >= e.stomp) {
          const ts = (now - e.stomp) / 1000;
          sy = 1 - (PV ? PV.stomp_amp : PLACE.stomp_amp) * Math.exp(-PLACE.stomp_decay * ts) * Math.sin(PLACE.stomp_freq * ts);
          if (ts > 1.2) e.stomp = undefined;
        }
        if (e.jiggle) {
          const ts = (now - e.jiggle.t0) / 1000;
          rotZ = e.jiggle.dir * PLACE.neighbor_jiggle_rad * Math.exp(-PLACE.jiggle_decay * ts) * Math.sin(PLACE.jiggle_freq * ts);
          if (ts > 1.2) e.jiggle = undefined;
        }
        tmpM.makeTranslation(x * U, -floorU * U, -e.slot.back * U);
        if (rotZ !== 0 || sy !== 1) {
          tmpR.makeRotationZ(rotZ);
          tmpR.scale(tmpV.set(1, sy, 1));
          tmpM.multiply(tmpR);
        }
        if (flyM) tmpM.copy(flyM);
        else tmpM.premultiply(shelfLayer);
      } else {
        // центр коллайдера → начало модели: сначала поворот тела, затем смещение анкера в системе тела
        const off = e.anchor.clone().applyQuaternion(e.quat);
        tmpM.compose(
          new Vector3((e.pos.x + off.x) * U, (e.pos.y + off.y) * U, (e.pos.z + off.z) * U),
          tmpQ.copy(e.quat),
          new Vector3(1, 1, 1),
        );
        tmpM.premultiply(this.stage.frames.tray);
      }
      e.batch.setMatrixAt(e.instance, tmpM);
      if (e.flash !== undefined) {
        const k = (now - e.flash) / PLACE.flash_ms;
        if (k >= 1) {
          e.flash = undefined;
          e.batch.setColorAt(e.instance, WHITE);
        } else if (k >= 0) {
          e.batch.setColorAt(e.instance, tmpC.copy(FLASH).lerp(WHITE, k));
        }
      }
    }
  }

  dispose(): void {
    this.stage.root.remove(this.group);
    for (const b of this.batches) b.dispose();
    this.entries.clear();
    this.batches.length = 0;
  }
}
