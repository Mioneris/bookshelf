import { Group, Matrix4, Mesh, type MeshStandardMaterial } from 'three';
import { style } from '../data/style';
import { t } from '../i18n/strings';
import { DEPTH } from './coords';
import type { Stage } from './stage';
import { CanvasText } from './text/canvasText';

interface Tablet {
  group: Group;
  text: CanvasText;
  place: (l: NonNullable<Stage['layout']>) => [number, number];
  label: () => string;
  scale: number;
}

/**
 * Проба правила начала у табличек и текста: ui_button_accent_156 с подписью и ui_chip_plaque с «62%».
 * Модель: центр лицевой грани, тело назад на thick; лицо на ui_face (18 u), спина на отступе 4 u.
 * Текст — «холст → текстура», неосвещённый, на 0,3 u перед гранью.
 */
export class UiProbe {
  readonly group = new Group();
  private readonly tablets: Tablet[] = [];

  constructor(private readonly stage: Stage) {
    const lib = stage.lib;
    const mk = (model: string, wPx: number, hPx: number, size: number, color: string, label: () => string, place: Tablet['place'], clone: boolean) => {
      const g = lib.instance(model);
      if (clone) {
        // чипу — клон материала atlas с envMapIntensity 1,0 (render3d.models.env_note)
        g.traverse((o) => {
          const m = o as Mesh;
          if (!m.isMesh) return;
          const c = (m.material as MeshStandardMaterial).clone();
          c.envMapIntensity = style.render3d.models.env_intensity[model] ?? 1;
          m.material = c;
        });
      }
      g.traverse((o) => ((o as Mesh).isMesh && ((o as Mesh).receiveShadow = true, (o as Mesh).castShadow = true)));
      const text = new CanvasText(wPx, hPx, { size, color });
      g.add(text);
      this.group.add(g);
      this.tablets.push({ group: g, text, place, label, scale: 0 });
    };
    mk('ui_button_accent_156', 156, 44, 15, '#FFFFFF', () => t('ui.shake'), (l) => [l.zones.buttons[0] + l.zones.buttons[2] - 78 * l.zoneScale, l.zones.buttons[1] + 22 * l.zoneScale], false);
    mk('ui_chip_plaque', 112, 34, 13, '#3A2A1E', () => '62%', (l) => [l.zones.top_bar[0] + 76 * l.zoneScale, l.zones.top_bar[1] + 17 * l.zoneScale], true); // левее шнура лампы
    stage.root.add(this.group);
  }

  update(): void {
    const l = this.stage.layout;
    if (!l) return;
    const dpr = this.stage.dpr;
    for (const tb of this.tablets) {
      const [x, y] = tb.place(l);
      const m: Matrix4 = this.stage.layerMatrix([x, y], DEPTH.ui_face, l.zoneScale);
      tb.group.matrixAutoUpdate = false;
      tb.group.matrix.copy(m);
      tb.group.matrixWorldNeedsUpdate = true;
      const scale = l.k * dpr * l.zoneScale;
      const label = tb.label();
      if (Math.abs(scale - tb.scale) > 1e-3 || tb.text.userData['label'] !== label) {
        tb.scale = scale;
        tb.text.userData['label'] = label;
        tb.text.setText(label, scale);
      }
    }
  }

  dispose(): void {
    this.stage.root.remove(this.group);
  }
}

