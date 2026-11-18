import { AdditiveBlending, CanvasTexture, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { style } from '../data/style';
import type { GameLayout } from '../layout/layout';
import { PX } from './coords';
import { LAYER, type Stage } from './stage';

const FX = style.motion.fx;
const MAX = 96;
const FX_DEPTH = 70;

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: [number, number];
  rot: number;
  vr: number;
  age: number;
  life: number;
  sway: number;
  phase: number;
  kind: 'dust' | 'sheet' | 'puff';
}

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const circle = (): CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.7)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
};

/** Пыль, листки и облачка при ударе — частицы в одном InstancedMesh (один вызов отрисовки). Координаты — логические px окна. */
export class Fx {
  readonly group = new Group();
  private readonly mesh: InstancedMesh;
  private readonly parts: P[] = [];
  /** lite урезает частицы вдвое, но не убирает отклик */
  lite = false;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly tint = {
    dust: new Color(FX.dust.color),
    sheet: new Color(FX.sheets.color),
    puff: new Color(1, 1, 1),
  };

  constructor(private readonly stage: Stage) {
    const mat = new MeshBasicMaterial({ map: circle(), transparent: true, depthWrite: false, toneMapped: false, opacity: FX.dust.alpha });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), mat, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 8;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, this.tint.dust);
    this.group.add(this.mesh);
    stage.root.add(this.group);
  }

  private add(p: P): void {
    if (this.parts.length >= MAX) return;
    this.parts.push(p);
  }

  /** Встряска: пыль и листки сыплются от стеллажа. */
  shakeBurst(l: GameLayout): void {
    const f = this.lite ? 0.5 : 1;
    const s = l.zones.shelf;
    for (let i = 0; i < Math.round(FX.dust.count * f); i++) {
      const r = rnd(FX.dust.radius[0], FX.dust.radius[1]);
      this.add({ x: rnd(s[0], s[0] + s[2]), y: rnd(s[1], s[1] + s[3] * 0.8), vx: rnd(-6, 6), vy: rnd(FX.dust.fall_px_s[0], FX.dust.fall_px_s[1]), size: [r * 2, r * 2], rot: 0, vr: 0, age: -rnd(0, 700), life: rnd(FX.dust.life_ms[0], FX.dust.life_ms[1]), sway: 0, phase: 0, kind: 'dust' });
    }
    for (let i = 0; i < Math.round(FX.sheets.count * f); i++) {
      this.add({ x: rnd(s[0] + 20, s[0] + s[2] - 20), y: rnd(s[1], s[1] + s[3] * 0.6), vx: 0, vy: rnd(FX.sheets.fall_px_s[0], FX.sheets.fall_px_s[1]), size: [FX.sheets.size[0], FX.sheets.size[1]], rot: rnd(-1, 1), vr: rnd(-1.5, 1.5), age: -rnd(100, 600), life: FX.sheets.life_ms, sway: FX.sheets.sway_px, phase: rnd(0, 6), kind: 'sheet' });
    }
  }

  /** Облачко при ударе (координаты окна, px). */
  puff(x: number, y: number): void {
    const r = rnd(FX.impact_puff.radius[0], FX.impact_puff.radius[1]);
    this.add({ x, y, vx: rnd(-8, 8), vy: rnd(-14, -4), size: [r * 2, r * 2], rot: 0, vr: 0, age: 0, life: FX.impact_puff.life_ms, sway: 0, phase: 0, kind: 'puff' });
  }

  update(dtMs: number): void {
    const base = this.stage.layerMatrix([0, 0], FX_DEPTH, 1);
    this.mesh.matrix.copy(base);
    this.mesh.matrixWorldNeedsUpdate = true;
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]!;
      p.age += dtMs;
      if (p.age >= p.life) {
        this.parts.splice(i, 1);
        continue;
      }
    }
    for (const p of this.parts) {
      if (p.age < 0) continue;
      const dt = dtMs / 1000;
      p.y += p.vy * dt;
      p.x += p.vx * dt + (p.sway ? Math.cos(p.phase + p.age / 400) * p.sway * dt : 0);
      p.rot += p.vr * dt;
      const k = p.age / p.life;
      const sc = p.kind === 'puff' ? 0.5 + k : 1 - k * k;
      this.q.setFromAxisAngle(new Vector3(0, 0, 1), p.rot);
      this.m.compose(new Vector3(p.x * PX, -p.y * PX, 0), this.q, new Vector3(p.size[0] * PX * sc, p.size[1] * PX * sc, 1));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.tint[p.kind]);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = n > 0;
  }

  clear(): void {
    this.parts.length = 0;
  }
}

/** Тёплое свечение лампы в финале: мягкое пятно, нарастает за warm_ramp_ms; сила ≤ warm_alpha. */
export class Glow {
  readonly mesh: Mesh;
  private t = -1;
  private strength = 0;
  constructor(private readonly stage: Stage) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 63);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const mat = new MeshBasicMaterial({ map: new CanvasTexture(c), color: style.motion.finale.warm_color, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0 });
    this.mesh = new Mesh(new PlaneGeometry(1, 1), mat);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 9;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.layers.set(LAYER.glow); // свечение финала: поверх сцены и bloom, под интерфейсом
    stage.root.add(this.mesh);
  }

  /** strength: доля warm_alpha (style.json → motion.finale.glow_by_stars). */
  start(strength: number): void {
    this.t = 0;
    this.strength = strength;
  }

  stop(): void {
    this.t = -1;
    this.mesh.visible = false;
  }

  update(dtMs: number, l: GameLayout): void {
    if (this.t < 0) return;
    this.t += dtMs;
    const F = style.motion.finale;
    const k = Math.min(1, this.t / F.warm_ramp_ms);
    (this.mesh.material as MeshBasicMaterial).opacity = F.warm_alpha * F.warm_gain * this.strength * k; // warm_gain — style.json (R-24), раньше 0,6 в коде
    this.mesh.visible = true;
    const [w, h] = l.window;
    const m = this.stage.layerMatrix([l.lamp.pivotX, l.lamp.pivotY + l.lamp.cord], 100, 1);
    m.multiply(new Matrix4().makeScale(Math.max(w, h) * 1.4 * PX, Math.max(w, h) * 1.4 * PX, 1));
    this.mesh.matrix.copy(m);
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
