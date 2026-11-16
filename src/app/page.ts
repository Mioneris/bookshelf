import type { SafeInsets } from '../layout/layout';

/** Отступы безопасной зоны страницы: env(safe-area-inset-*) + dev-добавка боковых отступов. */
export function readSafeInsets(devSide = 0): SafeInsets {
  const el = document.getElementById('safe-probe');
  const cs = el ? getComputedStyle(el) : null;
  const px = (v: string | undefined): number => parseFloat(v ?? '0') || 0;
  return {
    top: px(cs?.paddingTop),
    right: px(cs?.paddingRight) + devSide,
    bottom: px(cs?.paddingBottom),
    left: px(cs?.paddingLeft) + devSide,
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
