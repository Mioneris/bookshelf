import { BufferGeometry, CanvasTexture, Group, LinearFilter, Material, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameLayout } from '../layout/layout';
import type { HitEl, ModelEl, RectEl, TextEl, View } from '../layout/view';
import { TEXT_LINE_K } from '../layout/screens';
import { PX } from './coords';
import type { Stage } from './stage';

const TEXT_DEPTH = 280;
const FONT = 'Rubik, sans-serif';

interface Slot {
  group: Group;
  used: boolean;
}

/**
 * Рисует View: модели (пул экземпляров, нажимаемое), слитые неподвижные модели (один меш на материал),
 * текст — один холст на экран (один вызов отрисовки), затемнение. Сам View — чистые данные (src/layout/screens.ts).
 */
export class UiKit {
  readonly group = new Group();
  hits: HitEl[] = [];
  /** последний показанный вид (стенд кадров `npm run shots` читает прямоугольники и тексты) */
  lastView: View | null = null;
  private readonly pool = new Map<string, Slot[]>();
  private readonly mergedGroup = new Group();
  private mergedKey = '';
  private readonly mergedMats = new Map<string, Material>();
  private readonly canvas = document.createElement('canvas');
  private readonly tex = new CanvasTexture(this.canvas);
  private readonly textMesh: Mesh;
  private readonly dim: Mesh;
  private textKey = '';
  private dimAlpha = -1;

  constructor(private readonly stage: Stage, private readonly renderOrder = 30) {
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.minFilter = LinearFilter;
    this.tex.generateMipmaps = false;
    this.textMesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false }));
    this.textMesh.matrixAutoUpdate = false;
    this.textMesh.renderOrder = renderOrder + 10;
    this.textMesh.frustumCulled = false;
    this.dim = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    this.dim.matrixAutoUpdate = false;
    this.dim.renderOrder = renderOrder;
    this.dim.frustumCulled = false;
    this.mergedGroup.matrixAutoUpdate = false;
    this.group.add(this.mergedGroup, this.dim, this.textMesh);
    stage.root.add(this.group);
    stage.registerUi(this.group);
  }

  /** Число экземпляров нажимаемых моделей и слитых мешей (для панели замеров и отчёта). */
  get stats(): { models: number; merged: number } {
    let models = 0;
    for (const list of this.pool.values()) for (const s of list) if (s.used) models++;
    return { models, merged: this.mergedGroup.children.length };
  }

  private slot(el: ModelEl): Group {
    const key = `${el.model}|${el.alpha ?? ''}|${el.tint ?? ''}`;
    let list = this.pool.get(key);
    if (!list) this.pool.set(key, (list = []));
    let s = list.find((x) => !x.used);
    if (!s) {
      const g = this.stage.lib.instance(el.model);
      g.matrixAutoUpdate = false;
      g.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        // плитки уровней и издания тени не бросают: 15 и 12 отдельных мешей иначе удваивают вызовы (бюджет 60, CLAUDE.md п. 5)
        m.castShadow = el.model !== 'ui_tile_level' && !el.model.startsWith('rare_');
        m.receiveShadow = true;
        if (el.alpha !== undefined || el.tint) m.material = this.variant(m.material as Material, el);
      });
      this.group.add(g);
      s = { group: g, used: false };
      list.push(s);
    }
    s.used = true;
    return s.group;
  }

  private variant(base: Material, el: Pick<ModelEl, 'alpha' | 'tint'>): Material {
    const c = (base as MeshStandardMaterial).clone();
    if (el.alpha !== undefined) {
      c.transparent = true;
      c.opacity = el.alpha;
    }
    if (el.tint) (c as MeshStandardMaterial).color.set(el.tint);
    return c;
  }

  private matrixOf(el: ModelEl): Matrix4 {
    const m = this.stage.layerMatrix([el.cx, el.cy], el.depth, el.scale);
    if (el.ry) m.multiply(new Matrix4().makeRotationY(el.ry));
    if (el.sx !== undefined || el.sy !== undefined || el.sz !== undefined) m.multiply(new Matrix4().makeScale(el.sx ?? 1, el.sy ?? 1, el.sz ?? 1));
    return m;
  }

  /** Показать вид; null — скрыть всё. */
  show(view: View | null, l: GameLayout): void {
    for (const list of this.pool.values()) for (const s of list) s.used = false;
    this.hits = view?.hits ?? [];
    this.lastView = view;
    if (!view) {
      this.hideAll();
      return;
    }
    this.group.visible = true;
    const merged: ModelEl[] = [];
    for (const el of view.models) {
      if (el.merge) {
        merged.push(el);
        continue;
      }
      const g = this.slot(el);
      g.visible = true;
      g.matrix.copy(this.matrixOf(el));
      g.matrixWorldNeedsUpdate = true;
    }
    for (const list of this.pool.values()) for (const s of list) if (!s.used) s.group.visible = false;
    this.buildMerged(merged, l);
    this.drawText(view.texts, view.rects ?? [], l);
    this.placeDim(view.dim, l);
  }

  private hideAll(): void {
    for (const list of this.pool.values()) for (const s of list) s.group.visible = false;
    this.group.visible = false;
  }

  // ---------- слияние неподвижного ----------
  private buildMerged(els: ModelEl[], l: GameLayout): void {
    const key = `${l.window}|${l.k}|${l.zoneScale}|${l.safe}|` + els.map((e) => `${e.model},${e.cx.toFixed(2)},${e.cy.toFixed(2)},${e.depth},${e.scale.toFixed(4)},${e.sx ?? ''},${e.sy ?? ''},${e.alpha ?? ''},${e.tint ?? ''}`).join(';');
    if (key === this.mergedKey) return;
    this.mergedKey = key;
    for (const ch of [...this.mergedGroup.children]) {
      this.mergedGroup.remove(ch);
      (ch as Mesh).geometry.dispose();
    }
    const buckets = new Map<string, { mat: Material; geos: BufferGeometry[] }>();
    for (const el of els) {
      const m = this.matrixOf(el);
      for (const part of this.stage.lib.baked(el.model)) {
        const g = part.geometry.clone();
        g.applyMatrix4(m);
        const bk = `${part.material.uuid}|${el.alpha ?? ''}|${el.tint ?? ''}`;
        let b = buckets.get(bk);
        if (!b) {
          let mat = part.material;
          if (el.alpha !== undefined || el.tint) {
            mat = this.mergedMats.get(bk) ?? this.variant(part.material, el);
            this.mergedMats.set(bk, mat);
          }
          buckets.set(bk, (b = { mat, geos: [] }));
        }
        b.geos.push(g);
      }
    }
    for (const { mat, geos } of buckets.values()) {
      const mesh = new Mesh(mergeGeometries(geos, false), mat);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.mergedGroup.add(mesh);
      geos.forEach((g) => g.dispose());
    }
  }

  // ---------- текст и затемнение ----------
  private placePlane(mesh: Mesh, depth: number, l: GameLayout, over = 1): void {
    const [w, h] = l.window;
    const m = this.stage.layerMatrix([0, 0], depth, 1);
    m.multiply(new Matrix4().makeTranslation((w * PX) / 2, -(h * PX) / 2, 0));
    m.multiply(new Matrix4().makeScale(w * PX * over, h * PX * over, 1));
    mesh.matrix.copy(m);
    mesh.matrixWorldNeedsUpdate = true;
  }

  private placeDim(dim: View['dim'], l: GameLayout): void {
    this.dim.visible = !!dim;
    if (!dim) return;
    (this.dim.material as MeshBasicMaterial).opacity = dim.alpha;
    this.dimAlpha = dim.alpha;
    this.placePlane(this.dim, dim.depth, l, 1.1);
  }

  private drawText(texts: TextEl[], rects: RectEl[], l: GameLayout): void {
    this.textMesh.visible = texts.length + rects.length > 0;
    if (!texts.length && !rects.length) return;
    this.placePlane(this.textMesh, TEXT_DEPTH, l);
    const key = JSON.stringify([l.window, l.k, this.stage.dpr, texts, rects]);
    if (key === this.textKey) return;
    this.textKey = key;
    const scale = l.k * this.stage.dpr;
    const w = Math.max(2, Math.round(l.window[0] * scale));
    const h = Math.max(2, Math.round(l.window[1] * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.tex.dispose();
    }
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, l.window[0], l.window[1]);
    ctx.textBaseline = 'middle';
    for (const r of rects) {
      ctx.fillStyle = r.color;
      ctx.fillRect(r.rect[0], r.rect[1], r.rect[2], r.rect[3]);
    }
    for (const t of texts) {
      ctx.globalAlpha = t.alpha ?? 1;
      ctx.font = `${t.weight ?? 400} ${t.size}px ${FONT}`;
      ctx.fillStyle = t.color;
      ctx.textAlign = t.align ?? 'center';
      const lines = t.maxW ? wrap(ctx, t.text, t.maxW) : [t.text];
      const lh = t.size * TEXT_LINE_K;
      lines.forEach((line, i) => ctx.fillText(line, t.cx, t.cy + (i - (lines.length - 1) / 2) * lh));
    }
    ctx.globalAlpha = 1;
    this.tex.needsUpdate = true;
  }

  dispose(): void {
    this.stage.root.remove(this.group);
  }
}

/** Перенос по словам (для строк без пробелов — как есть). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

