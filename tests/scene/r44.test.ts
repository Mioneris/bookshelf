// Ф3з (R-44, style v23): порядок глубин книги в руке, влёт без дуги и притопа, выезд из руки.
import { describe, expect, it } from 'vitest';
import { style } from '../../src/data/style';
import { DEPTH } from '../../src/scene/coords';
import { flightAt, smootherstep } from '../../src/scene/flight';

const D = style.render3d.depth_u as unknown as Record<string, number>;
const place = (style.motion as unknown as { place_v23: { flight_ms: number; z_until: number; arc_px: number; stomp_amp: number } }).place_v23;
const inHand = (style.geometry as unknown as { in_hand_v23: { lift_ms: number; from_depth_u: { shelf: number; tray: number }; scale_from: number; scale_to: number } }).in_hand_v23;

describe('R-44 п. 1: порядок глубин', () => {
  it('книга в руке впереди переда ящика (tray_front 189) с запасом под толщину модели', () => {
    expect(DEPTH.tray_front).toBe(189);
    expect(D['hand_front_v23']).toBeGreaterThan(DEPTH.tray_front);
    expect(D['hand_front_v23']).toBeGreaterThanOrEqual(DEPTH.tray_front + 55.954 + 4); // самый толстый предмет 55,954 u + запас 4 u (front_note_v23)
  });
  it('рука обучения впереди ящика на свою толщину 2,6 u и запас', () => {
    expect(D['tutorial_hand_front_v23']).toBeGreaterThanOrEqual(DEPTH.tray_front + 2.6 + 4);
  });
  it('выезд идёт из ящика или с полки к hand_front_v23: начало позади конца', () => {
    expect(inHand.from_depth_u.shelf).toBeLessThan(D['hand_front_v23']!);
    expect(inHand.from_depth_u.tray).toBeLessThan(D['hand_front_v23']!);
    expect(inHand.scale_from).toBeLessThan(inHand.scale_to);
    expect(inHand.scale_to).toBe(style.geometry.in_hand.scale);
  });
});

describe('R-44 п. 1: влёт без дуги и притопа', () => {
  it('в данных дуги и притопа нет', () => {
    expect(place.arc_px).toBe(0);
    expect(place.stomp_amp).toBe(0);
  });
  it('глубина: старт — hand_front, к доле z_until — book_spine, дальше не меняется, шаг только вниз', () => {
    const f = D['hand_front_v23']!;
    const s = DEPTH.book_spine;
    expect(flightAt(0, place.z_until, f, s).depth).toBeCloseTo(f, 9);
    expect(flightAt(place.z_until, place.z_until, f, s).depth).toBeCloseTo(s, 9);
    expect(flightAt(1, place.z_until, f, s).depth).toBeCloseTo(s, 9);
    let prev = Infinity;
    for (let i = 0; i <= 100; i++) {
      const d = flightAt(i / 100, place.z_until, f, s).depth;
      expect(d).toBeLessThanOrEqual(prev + 1e-9);
      expect(d).toBeGreaterThanOrEqual(s - 1e-9);
      prev = d;
    }
  });
  it('путь x, y и масштаба монотонный 0 → 1 без выхода за концы (подскока нет)', () => {
    let prev = 0;
    for (let i = 0; i <= 200; i++) {
      const q = flightAt(i / 200, place.z_until, 249, 58).q;
      expect(q).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(q).toBeLessThanOrEqual(1);
      prev = q;
    }
    expect(smootherstep(-1)).toBe(0);
    expect(smootherstep(2)).toBe(1);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 9);
  });
});
