import { makeRng } from './rng.js';

const ZH_CHARS = [...'翻译稿件抽查语料样本页面宽度校准回放独立频次区间东西南北春夏秋冬山河湖海风云雨雪日月星辰'];
const JA_CHARS = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
const KO_CHARS = [...'가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토포호'];

const WORD_POOLS = {
  zh: { joiner: '', tokens: ZH_CHARS },
  ja: { joiner: '', tokens: JA_CHARS },
  ko: { joiner: '', tokens: KO_CHARS },
  en: { joiner: ' ', tokens: ['the', 'quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog', 'sample', 'text', 'review', 'page', 'random', 'audit', 'draft', 'line', 'quality', 'check'] },
  fr: { joiner: ' ', tokens: ['bonjour', 'monde', 'échantillon', 'révision', 'page', 'texte', 'aléatoire', 'contrôle', 'manuscrit', 'ligne', 'traduction', 'qualité'] },
  de: { joiner: ' ', tokens: ['hallo', 'welt', 'stichprobe', 'seite', 'text', 'zufällig', 'prüfung', 'manuskript', 'zeile', 'übersetzung', 'qualität', 'breite'] },
  es: { joiner: ' ', tokens: ['hola', 'mundo', 'muestra', 'página', 'texto', 'aleatorio', 'revisión', 'manuscrito', 'línea', 'traducción', 'calidad', 'ancho'] },
  ru: { joiner: ' ', tokens: ['привет', 'мир', 'выборка', 'страница', 'текст', 'случайный', 'проверка', 'рукопись', 'строка', 'перевод', 'качество', 'ширина'] },
  ar: { joiner: ' ', tokens: ['مرحبا', 'بالعالم', 'عينة', 'صفحة', 'نص', 'عشوائي', 'مراجعة', 'مخطوطة', 'سطر', 'ترجمة', 'جودة', 'عرض'] },
};

export const SAMPLE_LANGUAGE_CODES = Object.keys(WORD_POOLS);
export const SAMPLE_LONG_COUNT = 160;
export const SAMPLE_SINGLE_COUNT = 40;

function makeLine(rng, pool, targetLen) {
  const parts = [];
  let len = 0;
  while (len < targetLen) {
    const token = pool.tokens[Math.floor(rng() * pool.tokens.length)];
    parts.push(token);
    len += [...token].length + pool.joiner.length;
  }
  return parts.join(pool.joiner);
}

export function generateSampleCorpus() {
  const languages = {};
  for (const code of SAMPLE_LANGUAGE_CODES) {
    const pool = WORD_POOLS[code];
    const rng = makeRng(`sample-corpus:${code}`);
    const list = [];
    for (let i = 0; i < SAMPLE_LONG_COUNT; i++) {
      const lineCount = 3 + Math.floor(rng() * 38);
      const lines = [];
      for (let j = 0; j < lineCount; j++) {
        lines.push(makeLine(rng, pool, 10 + Math.floor(rng() * 100)));
      }
      list.push({
        id: `${code}-${String(i + 1).padStart(4, '0')}`,
        text: lines.join('\n'),
        kind: 'long',
      });
    }
    for (let i = 0; i < SAMPLE_SINGLE_COUNT; i++) {
      list.push({
        id: `${code}-${String(SAMPLE_LONG_COUNT + i + 1).padStart(4, '0')}`,
        text: makeLine(rng, pool, 20 + Math.floor(rng() * 40)),
        kind: 'single',
      });
    }
    languages[code] = list;
  }
  return { languages };
}
