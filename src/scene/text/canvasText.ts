import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { U } from '../coords';
import { PX } from '../coords';
import { style } from '../../data/style';

export interface TextStyle {
  /** кегль в логических px раскладки */
  size: number;
  weight?: 400 | 700;
  color?: string;
  align?: 'center' | 'left';
}

/**
 * Текст «холст → текстура»: плоскость на 0,3 u перед гранью, неосвещённый материал
 * (MeshBasicMaterial, transparent, depthWrite false — render3d.ui.text_material = unlit).
 * Холст перерисовывается под размер окна и DPR: `redraw(pixelsPerLogicalPx)`.
 */
export class CanvasText extends Mesh {
  private readonly canvas = document.createElement('canvas');
  private readonly tex: CanvasTexture;
  private text = '';

  constructor(
    /** размер области текста, логические px */
    private readonly wPx: number,
    private readonly hPx: number,
    private readonly st: TextStyle,
  ) {
    const tex = new CanvasTexture(document.createElement('canvas'));
    super(
      new PlaneGeometry(wPx * PX, hPx * PX),
      new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.tex = tex;
    this.tex.image = this.canvas;
    this.tex.colorSpace = SRGBColorSpace;
    this.tex.minFilter = LinearFilter;
    this.tex.generateMipmaps = false;
    // 0,3 u перед гранью (render3d.ui.text_material_note)
    this.position.z = 0.3 * U;
    this.renderOrder = 20;
  }

  setText(s: string, scale: number): void {
    this.text = s;
    this.redraw(scale);
  }

  /** scale — физических пикселей на один логический (k · DPR). */
  redraw(scale: number): void {
    const w = Math.max(2, Math.round(this.wPx * scale));
    const h = Math.max(2, Math.round(this.hPx * scale));
    const c = this.canvas;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      this.tex.dispose(); // хранилище текстуры в WebGL2 неизменяемо: новый размер — новая выделенная память
    }
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `${this.st.weight ?? 700} ${this.st.size * scale}px Rubik, sans-serif`;
    ctx.fillStyle = this.st.color ?? '#FFFFFF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = this.st.align ?? 'center';
    const x = (this.st.align ?? 'center') === 'center' ? w / 2 : 0;
    ctx.fillText(this.text, x, h / 2 + this.st.size * scale * 0.04);
    this.tex.needsUpdate = true;
  }
}

export const TEXT_MATERIAL = style.render3d.ui.text_material;
