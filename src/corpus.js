export const REQUIRED_LANGUAGE_COUNT = 9;
export const REQUIRED_SINGLE_LINE_COUNT = 40;

export class CorpusError extends Error {}

export class Corpus {
  constructor(payload) {
    if (!payload || typeof payload !== 'object' || payload.languages == null) {
      throw new CorpusError('语料格式错误：需要 languages 字段');
    }
    const entries = Object.entries(payload.languages);
    if (entries.length !== REQUIRED_LANGUAGE_COUNT) {
      throw new CorpusError(`需要导入 ${REQUIRED_LANGUAGE_COUNT} 个语种，实际收到 ${entries.length} 个`);
    }
    this.languages = new Map();
    this.index = new Map();
    for (const [code, list] of entries) {
      if (typeof code !== 'string' || !code.trim()) {
        throw new CorpusError('语种代码不能为空');
      }
      if (!Array.isArray(list) || list.length === 0) {
        throw new CorpusError(`语种 ${code} 没有任何稿件`);
      }
      const seen = new Set();
      let singleCount = 0;
      const manuscripts = list.map((raw, i) => {
        if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
          throw new CorpusError(`语种 ${code} 第 ${i + 1} 份稿件缺少稿号`);
        }
        const id = raw.id.trim();
        if (seen.has(id)) {
          throw new CorpusError(`语种 ${code} 稿号重复：${id}`);
        }
        seen.add(id);
        if (typeof raw.text !== 'string' || raw.text.length === 0) {
          throw new CorpusError(`稿件 ${id} 正文为空`);
        }
        const kind = raw.kind === 'single' ? 'single' : 'long';
        if (kind === 'single') {
          singleCount += 1;
          if (raw.text.includes('\n')) {
            throw new CorpusError(`单行稿 ${id} 含有换行，不符合单行定义`);
          }
        }
        return { id, text: raw.text, kind, lang: code };
      });
      if (singleCount !== REQUIRED_SINGLE_LINE_COUNT) {
        throw new CorpusError(
          `语种 ${code} 须配套 ${REQUIRED_SINGLE_LINE_COUNT} 份单行稿，实际 ${singleCount} 份`
        );
      }
      if (manuscripts.length <= singleCount) {
        throw new CorpusError(`语种 ${code} 除单行稿外还须至少有 1 份长稿`);
      }
      this.languages.set(code, manuscripts);
      for (const m of manuscripts) {
        this.index.set(`${code}/${m.id}`, m);
      }
    }
  }

  languageCodes() {
    return [...this.languages.keys()];
  }

  manuscripts(code) {
    const list = this.languages.get(code);
    if (!list) throw new CorpusError(`未知语种：${code}`);
    return list;
  }

  get(code, id) {
    const m = this.index.get(`${code}/${id}`);
    if (!m) throw new CorpusError(`未知稿号：${code}/${id}`);
    return m;
  }

  singleLineIds(code) {
    return this.manuscripts(code)
      .filter((m) => m.kind === 'single')
      .map((m) => m.id);
  }
}
