// Ассеты подключаются через ?url: в dist/ попадает только импортированное.
// assets/archive/** и SVG сюда не попадают (маски только по нужным расширениям и папкам).
const models = import.meta.glob('../../assets/models/*.{glb,json}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const walls = import.meta.glob('../../assets/themes/*/wall.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const fonts = import.meta.glob('../../assets/fonts/*.woff2', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const audio = import.meta.glob('../../assets/audio/{music,sfx}/*.{ogg,mp3}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function byTail(map: Record<string, string>, tail: string): string {
  for (const [k, v] of Object.entries(map)) if (k.endsWith(tail)) return v;
  throw new Error(`Нет ассета: ${tail}`);
}

/** `file` — путь из style.json → render3d.models.files, например `models/shelf.glb`. */
export const modelUrl = (file: string): string => byTail(models, `/assets/${file}`);
/** `wall_file` темы, например `themes/wood/wall.webp`. */
export const wallUrl = (file: string): string => byTail(walls, `/assets/${file}`);
export const fontUrl = (name: 'latin' | 'cyrillic'): string => byTail(fonts, `rubik-${name}-wght-normal.woff2`);
/** Звук: `kind` music / sfx, имя без расширения (config.json → audio), формат ogg / mp3. */
export const audioUrl = (kind: 'music' | 'sfx', name: string, format: string): string => byTail(audio, `/assets/audio/${kind}/${name}.${format}`);
