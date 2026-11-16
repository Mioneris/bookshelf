import { Game } from './game';
import { blockPageGestures, readSafeInsets, watchSize } from './page';
import { setLang } from '../i18n/strings';
import { t } from '../i18n/strings';

declare global {
  interface Window {
    __game?: Game;
  }
}

async function boot(): Promise<void> {
  const container = document.getElementById('app')!;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  blockPageGestures(canvas);
  const game = new Game(canvas);
  const q = new URLSearchParams(location.search);
  if (q.get('lang') === 'ru') setLang('ru');

  let devSide = 0;
  watchSize(container, (w, h) => game.setSize(w, h));
  await game.init();
  game.setInsets(readSafeInsets(devSide));
  window.addEventListener('resize', () => game.setInsets(readSafeInsets(devSide)));

  const reload = document.getElementById('reload') as HTMLButtonElement;
  game.onContextLost = () => {
    reload.textContent = t('context.reload');
    reload.style.display = 'flex';
  };
  reload.addEventListener('click', () => location.reload());
  game.onContextRestored = (ok) => {
    if (ok) reload.style.display = 'none';
    else location.reload();
  };

  if (__MEASURE__) {
    const dev = await import('../dev/devMain');
    await dev.setupDev(game, { setDevSide: (v) => ((devSide = v), game.setInsets(readSafeInsets(devSide))), q });
  }
  game.start();
  window.__game = game;
}

void boot();
