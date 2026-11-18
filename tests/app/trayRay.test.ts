import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import styleJson from '../../assets/style.json';
import { config } from '../../src/data/config';
import { slideContext } from '../../src/data/slideContext';
import { computeGameLayout, type LayoutData, type SlideData } from '../../src/layout/layout';
import { slideLayout } from '../../src/layout/slide';
import { U } from '../../src/scene/coords';
import { applyCamera, cameraSetup, rayInTray, trayFrameV12, trayXFromRay } from '../../src/scene/frames';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const P = (styleJson.geometry.layouts.landscape as unknown as { slide: SlideData }).slide.progress;
const none = { top: 0, right: 0, bottom: 0, left: 0 };

describe('захват в системе ящика на пути переезда', () => {
  for (const [w, h] of [[712, 360], [568, 320], [915, 412]] as const) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      it(`${w}×${h}, t = ${t}: точка ящика → экран → луч возвращает ту же точку и тот же x`, () => {
        const a = computeGameLayout(data, w, h, none, 'shake', slideContext);
        const b = computeGameLayout(data, w, h, none, 'work', slideContext);
        const l = slideLayout(a, b, t, P, slideContext);
        const cam = new PerspectiveCamera();
        applyCamera(cam, cameraSetup(l));
        const m = trayFrameV12(l, 3);
        const cssW = w;
        const cssH = h;
        for (const [x, y, z] of [[0, 30, config.tray.depth_u / 2], [-120, 80, config.tray.depth_u / 2], [90, 10, config.tray.depth_u / 2]] as const) {
          const world = new Vector3(x * U, y * U, z * U).applyMatrix4(m);
          const ndc = world.clone().project(cam);
          const cssX = ((ndc.x + 1) / 2) * cssW;
          const cssY = ((1 - ndc.y) / 2) * cssH;
          const { o, d } = rayInTray(cam, m, cssX, cssY, cssW, cssH);
          // точка лежит на луче
          const toP = new Vector3(x, y, z).sub(o);
          const dist = toP.clone().sub(d.clone().multiplyScalar(toP.dot(d))).length();
          expect(dist).toBeLessThan(1e-3);
          if (y === 30) expect(trayXFromRay(o, d)).toBeCloseTo(x, 3);
        }
      });
    }
  }
});
