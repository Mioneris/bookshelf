// R-49 п. 3 (style v26): свет верных стыков — стержень вдоль шва и пятно на доске, аддитивно, слой glow (над сценой и bloom, под интерфейсом).
// Список швов даёт `glowSeams` (layout) по `junctions()` домена (R-48); этот класс только рисует. Числа — style.json → render3d.junction_v26.
import { AdditiveBlending, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { style } from '../data/style';
import { glowFade, glowLevel, type Seam } from '../layout/junctionGlow';
import type { GameLayout } from '../layout/layout';
import { PX } from './coords';
import type { ProfileName } from './quality';
import { LAYER, type Stage } from './stage';

const J = style.render3d.junction_v26;

const gradientTexture = (w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  return new CanvasTexture(c);
};
const lineTexture = (): CanvasTexture =>
  gradientTexture(J.sprite.line_px[0], J.sprite.line_px[1], (g) => {
    const [w, h] = J.sprite.line_px;
    const gx = g.createLinearGradient(0, 0, w, 0);
    for (const [at, a] of J.sprite.line_x_stops) gx.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = gx;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in';
    const gy = g.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of J.sprite.line_y_stops) gy.addColorStop(at, `rgba(0,0,0,${a})`);
    g.fillStyle = gy;
    g.fillRect(0, 0, w, h);
  });
const footTexture = (): CanvasTexture =>
  gradientTexture(J.sprite.foot_px[0], J.sprite.foot_px[1], (g) => {
    const [w, h] = J.sprite.foot_px;
    const gr = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    for (const [at, a] of J.sprite.foot_stops) gr.addColorStop(at, `rgba(255,255,255,${a})`);
    g.save();
    g.scale(1, h / w);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
    g.restore();
  });

interface Glow {
  key: string;
  seam: Seam;
  age: number;
  fadeAge: number | null;
  line: Mesh;
  foot: Mesh;
}

/** Ключ шва: пара id предметов (Ф3н), иначе ярус, вид и место. Пока стык верен, свет тот же и не мигает при пересчёте и сдвиге. */
export const seamKey = (s: Seam): string => s.key ?? `${s.tier}:${s.kind}:${Math.round(s.xU * 100)}`;

export class JunctionGlow {
  readonly group = new Group();
  private readonly glows = new Map<string, Glow>();
  private readonly geo = new PlaneGeometry(1, 1);
  private readonly lineMat: MeshBasicMaterial;
  private readonly footMat: MeshBasicMaterial;
  private profile: ProfileName = 'full';

  constructor(private readonly stage: Stage) {
    const base = { transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending, color: new Color(J.color) };
    this.lineMat = new MeshBasicMaterial({ ...base, map: lineTexture() });
    this.footMat = new MeshBasicMaterial({ ...base, map: footTexture() });
    this.group.layers.set(LAYER.glow);
    stage.root.add(this.group);
  }

  setProfile(p: ProfileName): void {
    this.profile = p;
  }

  /** Новый список швов: новые появляются, пропавшие гаснут за fade, прежние остаются. */
  set(seams: Seam[]): void {
    const now = new Set(seams.map(seamKey));
    for (const [k, g] of this.glows) if (!now.has(k) && g.fadeAge === null) g.fadeAge = 0;
    for (const s of seams) {
      const k = seamKey(s);
      const g = this.glows.get(k);
      if (g) {
        g.seam = s;
        g.fadeAge = null;
        continue;
      }
      const mk = (m: MeshBasicMaterial): Mesh => {
        const mesh = new Mesh(this.geo, m.clone());
        mesh.matrixAutoUpdate = false;
        mesh.layers.set(LAYER.glow);
        mesh.renderOrder = J.render_order;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      };
      this.glows.set(k, { key: k, seam: s, age: 0, fadeAge: null, line: mk(this.lineMat), foot: mk(this.footMat) });
    }
  }

  clear(): void {
    for (const g of this.glows.values()) this.drop(g);
    this.glows.clear();
  }

  private drop(g: Glow): void {
    this.group.remove(g.line, g.foot);
    (g.line.material as MeshBasicMaterial).dispose();
    (g.foot.material as MeshBasicMaterial).dispose();
  }

  /** dt — секунды. Положение — как у метки подсказки слота: низ яруса = верх стеллажа + (tier + 1) × tier_pitch_px − lift_px, в px × worldScale. */
  update(dt: number, l: GameLayout): void {
    const sh = l.zones.shelf;
    const zs = l.worldScale;
    const cx = sh[0] + sh[2] / 2 + this.stage.shelfOffsetPx[0];
    const pf = J.profiles[this.profile];
    for (const [k, g] of this.glows) {
      g.age += dt * 1000;
      if (g.fadeAge !== null) g.fadeAge += dt * 1000;
      const k2 = (g.fadeAge === null ? 1 : glowFade(g.fadeAge, J.timing_ms)) * glowLevel(g.age, J.timing_ms) * pf.alpha_k;
      if (g.fadeAge !== null && k2 <= 0) {
        this.drop(g);
        this.glows.delete(k);
        continue;
      }
      const x = cx + g.seam.xU * style.geometry.px_per_u * zs;
      const yb = sh[1] + (g.seam.tier + 1) * style.geometry.tier_pitch_px * zs - J.lift_px * zs;
      const put = (mesh: Mesh, ox: number, oy: number, wpx: number, hpx: number, vis: boolean): void => {
        mesh.visible = vis;
        mesh.matrix.copy(this.stage.layerMatrix([ox, oy], J.depth_u, zs)).scale(new Vector3(wpx * PX, hpx * PX, 1));
        mesh.matrixWorldNeedsUpdate = true;
        (mesh.material as MeshBasicMaterial).opacity = Math.min(1, k2);
        (mesh.material as MeshBasicMaterial).color.set(J.color).multiplyScalar(Math.max(1, k2));
      };
      put(g.line, x, yb - (g.seam.hPx * zs) / 2, J.halo_w_px, g.seam.hPx, true);
      put(g.foot, x, yb, J.foot.w_px, J.foot.w_px * J.foot.h_k, pf.foot);
    }
  }
}
