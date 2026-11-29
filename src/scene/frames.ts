// Камера и системы координат по раскладке (Ф2з): чистая математика над GameLayout, без WebGL.
// Stage применяет результат; тесты проверяют проекцию и обратный луч на любой точке переезда.
import { Matrix4, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { config } from '../data/config';
import type { GameLayout } from '../layout/layout';
import { CAMERA_DISTANCE_U, DEPTH, PX, U } from './coords';
import { shelfMetrics } from './shelfBuilder';
import { style } from '../data/style';

export interface CameraSetup {
  eyeX: number;
  eyeY: number;
  fov: number;
  aspect: number;
  /** setViewOffset: полный кадр, смещение, размер (в «пикселях» S) */
  view: [number, number, number, number, number, number];
  position: [number, number, number];
}

/** Камера смотрит прямо; глаз на eyeAbovePx выше верха стеллажа; кадр сдвинут (setViewOffset). */
export function cameraSetup(l: GameLayout): CameraSetup {
  const [ww, wh] = l.window;
  const eyeX = l.eyeX * PX;
  const eyeY = -(l.zones.shelf[1] - l.eyeAbovePx) * PX;
  const dist = CAMERA_DISTANCE_U * U;
  const halfW = Math.max(eyeX, ww * PX - eyeX);
  const halfH = Math.max(Math.abs(0 - eyeY), Math.abs(-wh * PX - eyeY));
  const fullW = halfW * 2;
  const fullH = halfH * 2;
  const S = 1000;
  return {
    eyeX,
    eyeY,
    fov: (2 * Math.atan(fullH / 2 / dist) * 180) / Math.PI,
    aspect: fullW / fullH,
    view: [fullW * S, fullH * S, (halfW - eyeX) * S, (eyeY + halfH) * S, ww * PX * S, wh * PX * S],
    position: [eyeX, eyeY, dist + DEPTH.shelf_front * U],
  };
}

export function applyCamera(cam: PerspectiveCamera, c: CameraSetup): void {
  cam.aspect = c.aspect;
  cam.fov = c.fov;
  cam.position.set(...c.position);
  cam.rotation.set(0, 0, 0);
  cam.setViewOffset(...c.view);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}

/**
 * Высота стеллажа в зоне из данных, px мира при масштабе 1 (3 яруса): от неё считает прямоугольник ящика `screenTrayRect` (рука обучения, баннеры)
 * и от неё же стоит нарисованный ящик (Ф3е-2, Ф3е-5): при 1–2 ярусах ящик больше не уезжает вверх вслед за короткой полкой.
 */
export function refShelfHeightPx(l: GameLayout): number {
  const G = style.geometry;
  const refTiers = Math.round((l.zones.shelf[3] / l.worldScale - G.board_px) / G.tier_pitch_px); // целое число ярусов опорной полки (3)
  return shelfMetrics(refTiers).heightPx;
}

/** На сколько u ярусы выше нижнего края опорной (3 яруса) полки: ящик стоит по опорной высоте, полка нарисована ниже её верха на эту разницу (Ф3ж). */
export function trayShelfLiftU(l: GameLayout, tiers: number): number {
  return (refShelfHeightPx(l) - shelfMetrics(tiers).heightPx) / style.geometry.px_per_u;
}

/**
 * Ящик перед кромкой досок (R-18 п. 3): в системе стеллажа без своего масштаба; стена ящика на z = z_offset_u.
 * Портрет: верх пола — render3d.tray.below_shelf_u ниже нижнего края стеллажа. Ландшафт (Ф2з): ось и пол по переезду (trayWorld).
 * Начало — центр пола по X, верх пола по Y, стена по Z. Узел один: стенки, стекло и тела едут вместе, мир Rapier не двигается.
 */
export function trayFrameV12(l: GameLayout, _tiers: number): Matrix4 {
  const ws = l.worldScale;
  const sx = (l.zones.shelf[0] + l.zones.shelf[2] / 2) * PX;
  const sy = -l.zones.shelf[1] * PX;
  const base = new Matrix4().makeScale(ws, ws, ws).setPosition(sx, sy, DEPTH.shelf_front * U);
  const tw = l.trayWorld;
  const local = new Matrix4().makeTranslation(
    tw ? tw.x * PX : 0,
    tw ? -(refShelfHeightPx(l) + tw.belowShelf) * PX : -(refShelfHeightPx(l) * PX + style.render3d.tray.below_shelf_u * U),
    (config.tray.z_offset_u - DEPTH.shelf_front) * U,
  );
  return base.multiply(local);
}

/** Луч камеры через точку экрана (css px холста) → начало и направление в системе ящика, u. */
export function rayInTray(cam: PerspectiveCamera, trayMatrix: Matrix4, cssX: number, cssY: number, cssW: number, cssH: number): { o: Vector3; d: Vector3 } {
  const ndc = new Vector2((cssX / cssW) * 2 - 1, -(cssY / cssH) * 2 + 1);
  const rc = new Raycaster();
  rc.setFromCamera(ndc, cam);
  const inv = trayMatrix.clone().invert();
  const o = rc.ray.origin.clone().applyMatrix4(inv).multiplyScalar(1 / U);
  const d = rc.ray.direction.clone().transformDirection(inv).normalize();
  return { o, d };
}

/** x в u от центра ящика под точкой экрана: луч × плоскость на середине глубины ящика. */
export function trayXFromRay(o: Vector3, d: Vector3): number {
  const zMid = config.tray.depth_u / 2;
  const t = Math.abs(d.z) < 1e-6 ? 0 : (zMid - o.z) / d.z;
  return o.x + d.x * t;
}
