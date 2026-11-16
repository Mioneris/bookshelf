// locales: одинаковые наборы ключей en и ru, нет пустых, есть ключи редких и ссылки кода и style.json.
const collectKeyRefs = (o, out = new Set(), key = '') => {
  if (typeof o === 'string') {
    if (key.endsWith('_key')) out.add(o);
  } else if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) collectKeyRefs(v, out, k);
  }
  return out;
};

/** t('ключ') в тексте исходника. */
export function codeKeyRefs(source) {
  const out = new Set();
  for (const m of source.matchAll(/(?<![\w.$])t\(\s*['"]([a-z0-9_.]+)['"]\s*\)/g)) out.add(m[1]);
  return out;
}

/** @param {{en:Record<string,string>, ru:Record<string,string>, style:any, codeSources:string[]}} d */
export function checkLocales(d) {
  const e = [];
  const { en, ru, style } = d;
  const ke = new Set(Object.keys(en));
  const kr = new Set(Object.keys(ru));
  for (const k of ke) if (!kr.has(k)) e.push(`locales: ключ ${k} есть в en, нет в ru`);
  for (const k of kr) if (!ke.has(k)) e.push(`locales: ключ ${k} есть в ru, нет в en`);
  for (const [lang, t] of [['en', en], ['ru', ru]]) {
    for (const [k, v] of Object.entries(t)) if (typeof v !== 'string' || v.trim() === '') e.push(`locales/${lang}.json: пустое значение ${k}`);
  }
  for (const ed of style.rare.editions) for (const [lang, t] of [['en', en], ['ru', ru]]) if (!t[`rare.${ed.id}`]) e.push(`locales/${lang}.json: нет ключа rare.${ed.id}`);
  const refs = new Set([...collectKeyRefs(style)]);
  for (const src of d.codeSources) for (const k of codeKeyRefs(src)) refs.add(k);
  for (const k of refs) {
    if (!ke.has(k)) e.push(`locales/en.json: нет ключа ${k}, на который ссылается код или style.json`);
    if (!kr.has(k)) e.push(`locales/ru.json: нет ключа ${k}, на который ссылается код или style.json`);
  }
  return e;
}
