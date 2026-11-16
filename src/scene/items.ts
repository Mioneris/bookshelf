import {
  BatchedMesh,
  Group,
  Matrix4,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { DEPTH, U } from './coords';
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
  mode: 'shelf' | 'body';
  slot?: ShelfSlot;
  pos: Vector3;
  quat: Quaternion;
  visible: boolean;
}

const tmpM = new Matrix4();
const tmpQ = new Quaternion();

/**
 * Предметы на полке и тела в лотке. Слияние вызовов: BatchedMesh — один вызов на материал атласа
 * (книги/журналы/комиксы — atlas, мелочи — atlas_flat), и в основном проходе, и в тени.
 */
export class ItemField {
  readonly group = new Group();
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
    stage.root.add(this.group);
  }

  specs(): ItemSpec[] {
    return [...this.entries.values()].map((e) => e.spec);
  }

  setShelf(id: number, slot: ShelfSlot): void {
    const e = this.entries.get(id)!;
    e.mode = 'shelf';
    e.slot = slot;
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
    e.batch.setVisibleAt(e.instance, v);
  }

  /** Записать матрицы в батчи: полка — по текущей (возможно промежуточной) раскладке, тела — по ящику. */
  update(): void {
    const l = this.stage.layout;
    if (!l) return;
    const shelf = l.zones.shelf;
    const shelfLayer = this.stage.layerMatrix([shelf[0] + shelf[2] / 2 + this.stage.shelfOffsetPx[0], shelf[1] - this.stage.shelfOffsetPx[1]], DEPTH.book_spine, l.zoneScale);
    const m = this.stage.shelfMetrics();
    const pxu = style.geometry.px_per_u;
    for (const e of this.entries.values()) {
      if (e.mode === 'shelf' && e.slot) {
        const floorU = m.floorPx(e.slot.tier) / pxu; // вниз от верха блока
        tmpM.makeTranslation(e.slot.x * U, -floorU * U, -e.slot.back * U);
        tmpM.premultiply(shelfLayer);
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
    }
  }

  dispose(): void {
    this.stage.root.remove(this.group);
    for (const b of this.batches) b.dispose();
    this.entries.clear();
    this.batches.length = 0;
  }
}
