import { style } from '../data/style';

// Единицы сцены: 1 u = unit (0,01); 1 px опорного экрана = unit / px_per_u.
// Плоскость раскладки: логические px окна → мировые X вправо, Y вверх (ось Y инвертирована), начало — левый верх окна.
export const UNIT = style.render3d.unit;
export const U = UNIT; // мировых единиц в одном u
export const PX = UNIT / style.geometry.px_per_u; // мировых единиц в одном логическом px

export const DEPTH = style.render3d.depth_u;
export const CAMERA_DISTANCE_U = style.render3d.camera.distance_u;

/** Множитель положения и масштаба группы на глубине d (u): render3d.depth_u.note. */
export function depthFactor(depthU: number): number {
  return (CAMERA_DISTANCE_U + DEPTH.shelf_front - depthU) / CAMERA_DISTANCE_U;
}

/** Глубина баннера цели: перед передней стенкой ящика (tray_front) + lift_u, иначе стенка режет плашку (Ф3е-9). */
export const goalBannerDepthU = (): number => DEPTH.tray_front + style.geometry.layouts.goal_banner.lift_u;

export const px2x = (x: number): number => x * PX;
export const px2y = (y: number): number => -y * PX;
