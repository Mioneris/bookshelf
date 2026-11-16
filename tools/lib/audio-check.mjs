// Звук по config.json → audio: файлы, форматы, размеры, строки в LICENSES.md.
const SFX_MAX = 0.8 * 1024 * 1024;
const MUSIC_MAX = 8 * 1024 * 1024;

/**
 * @param {{config:any, files:Map<string, number>, licenses:string}} d files: относительный путь внутри assets/audio → размер, байт
 */
export function checkAudio(d) {
  const e = [];
  const a = d.config.audio;
  const expected = new Map();
  for (const f of a.formats) expected.set(`music/${a.music}.${f}`, MUSIC_MAX);
  for (const s of a.sfx) for (const f of a.formats) expected.set(`sfx/${s}.${f}`, SFX_MAX);
  for (const [p, max] of expected) {
    const size = d.files.get(p);
    if (size === undefined) e.push(`audio: нет файла assets/audio/${p}`);
    else {
      if (size === 0) e.push(`audio: пустой файл assets/audio/${p}`);
      if (size > max) e.push(`audio: assets/audio/${p} ${size} Б > ${max} Б`);
    }
  }
  for (const p of d.files.keys()) if (!expected.has(p)) e.push(`audio: лишний файл assets/audio/${p}`);
  const covered = licensedNames(d.licenses);
  for (const [kind, n] of [['music', a.music], ...a.sfx.map((s) => ['sfx', s])]) {
    if (!covered.has(`${kind}/${n}`)) e.push(`audio: у ${kind}/${n} нет строки в LICENSES.md`);
  }
  return e;
}

/** Имена из LICENSES.md: `music/x`, `sfx/a`, диапазон `sfx/book_knock_1..3`. */
export function licensedNames(text) {
  const out = new Set();
  for (const m of text.matchAll(/`((?:music|sfx)\/[a-z0-9_.]+)`/g)) {
    const r = m[1].match(/^((?:music|sfx)\/[a-z0-9_]+?)_(\d+)\.\.(\d+)$/);
    if (r) for (let i = Number(r[2]); i <= Number(r[3]); i++) out.add(`${r[1]}_${i}`);
    else out.add(m[1]);
  }
  return out;
}
