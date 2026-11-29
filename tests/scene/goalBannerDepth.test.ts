// Ф3ж (Ф3е-9): баннер цели стоит перед передней стенкой ящика, а не внутри него
import { describe, expect, it } from 'vitest';
import { DEPTH, goalBannerDepthU } from '../../src/scene/coords';
import { style } from '../../src/data/style';

describe('глубина баннера цели', () => {
  it('выше передней стенки ящика на lift_u и дальше от стены, чем стеллаж', () => {
    expect(goalBannerDepthU()).toBe(DEPTH.tray_front + style.geometry.layouts.goal_banner.lift_u);
    expect(goalBannerDepthU()).toBeGreaterThan(DEPTH.tray_front);
    expect(goalBannerDepthU()).toBeGreaterThan(DEPTH.shelf_front);
  });
});
