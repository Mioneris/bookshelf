import { fontUrl } from '../../data/assets';

let loading: Promise<void> | null = null;

/** Rubik локально (латиница и кириллица); текст рисуем только после загрузки. */
export function loadFonts(): Promise<void> {
  if (loading) return loading;
  const faces = [
    new FontFace('Rubik', `url(${fontUrl('latin')}) format("woff2")`, {
      weight: '300 900',
      unicodeRange: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    }),
    new FontFace('Rubik', `url(${fontUrl('cyrillic')}) format("woff2")`, {
      weight: '300 900',
      unicodeRange: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116',
    }),
  ];
  loading = Promise.all(faces.map((f) => f.load())).then(async (loaded) => {
    loaded.forEach((f) => document.fonts.add(f));
    await Promise.all([document.fonts.load('700 15px Rubik', 'Aa'), document.fonts.load('700 15px Rubik', 'Ёё Ая')]);
  });
  return loading;
}
