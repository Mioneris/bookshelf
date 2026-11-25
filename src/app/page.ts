import type { SafeInsets } from '../layout/layout';

/** dev (`?safe=top,right,bottom,left`, только dev и build:measure): задать вырез камеры числами, как у телефона. */
export function parseDevSafe(q: URLSearchParams): SafeInsets | null {
  const raw = q.get('safe');
  if (!raw) return null;
  const v = raw.split(',').map((x) => Number(x));
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x) || x < 0)) return null;
  return { top: v[0]!, right: v[1]!, bottom: v[2]!, left: v[3]! };
}

/** Отступы безопасной зоны страницы: env(safe-area-inset-*) + dev-добавка боковых отступов + dev-вырез по числам. */
export function readSafeInsets(devSide = 0, devInsets: SafeInsets | null = null): SafeInsets {
  const el = document.getElementById('safe-probe');
  const cs = el ? getComputedStyle(el) : null;
  const px = (v: string | undefined): number => parseFloat(v ?? '0') || 0;
  return {
    top: px(cs?.paddingTop) + (devInsets?.top ?? 0),
    right: px(cs?.paddingRight) + devSide + (devInsets?.right ?? 0),
    bottom: px(cs?.paddingBottom) + (devInsets?.bottom ?? 0),
    left: px(cs?.paddingLeft) + devSide + (devInsets?.left ?? 0),
  };
}

/** Размер окна: контейнер + visualViewport. Без screen.orientation.lock и fullscreen. */
export function watchSize(container: HTMLElement, onSize: (w: number, h: number) => void): () => void {
  const emit = (): void => {
    const r = container.getBoundingClientRect();
    onSize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
  };
  const ro = new ResizeObserver(emit);
  ro.observe(container);
  window.visualViewport?.addEventListener('resize', emit);
  window.addEventListener('orientationchange', emit);
  emit();
  return () => {
    ro.disconnect();
    window.visualViewport?.removeEventListener('resize', emit);
    window.removeEventListener('orientationchange', emit);
  };
}

export function blockPageGestures(canvas: HTMLElement): void {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}
