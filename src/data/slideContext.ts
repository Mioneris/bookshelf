import type { SlideContext } from '../layout/layout';
import { config } from './config';
import { style } from './style';

/** Числа камеры и ящика для раскладки ландшафта: style.json → render3d, config.json → tray. */
export const slideContext: SlideContext = {
  cameraDistanceU: style.render3d.camera.distance_u,
  shelfFrontU: style.render3d.depth_u.shelf_front,
  trayBackU: config.tray.z_offset_u,
  trayDepthU: config.tray.depth_u,
  innerWU: style.render3d.tray.inner_w_u,
  wallU: style.render3d.tray.wall_u, // видимая толщина стенок (config.tray.wall_u — толщина коллайдера)
  backHU: config.tray.back_h_u,
  pxPerU: style.geometry.px_per_u,
};
