export class fileWikiLinks {
  id: string | undefined;
  title: string | undefined;
  filename: string | undefined;
  urifilename: string | undefined;
  wikiname: string | undefined;
  linkId?: string | undefined;
  linkKey?: string | undefined;
  fullpath: string | undefined;
  uripath: string | undefined;
  numericLinkKey?: string | undefined;
  matchData: { [collector: string]: string[]; } = {};
}

export class formatData {
  id: string | undefined;
  title: string | undefined;
  filename: string | undefined;
  wikiname: string | undefined;
  linkId?: string | undefined;
  linkKey?: string | undefined;
  urifilename: string | undefined;
  fullpath: string | undefined;
  uripath: string | undefined;
  name: string | undefined;
  data: string[] = [];
  // biome-ignore lint/suspicious/noExplicitAny: bag contains arbitrary note objects
  bag: any[] = [];
}

export function resolveLinkId(id: string | undefined, wikiname: string | undefined): string | undefined {
  return id && /^\d{8,14}$/.test(id) && wikiname ? wikiname : id;
}

/**
 * Formats a Markdown reference link as `[title][label]` without escaping either value.
 * Undefined titles or labels appear as the literal text `undefined`.
 */
export function formatLink(ref: formatData): string {
  const linkId = ref.linkId ?? resolveLinkId(ref.id, ref.wikiname);
  return `[${ref.title}][${linkId}]`;
}

export function min(x: number, y: number): number | undefined {
  if (x == null || y == null) return undefined; // null == undefined
  if (x < y) return x;
  return y;
}

/**
 * Groups source references by the links in their data, removing at most one leading
 * `[` and one trailing `]` from each key and preserving interior brackets.
 * Source IDs fall back to filenames, then an empty string, for null or undefined values.
 * Order and duplicates are preserved within each group. Null or undefined references
 * produce an empty map; references with null or undefined data are skipped.
 */
export function collectBacklinks(references: Iterable<formatData>) {
  // Keep boundary slicing and reference ID resolution out of the inner loop.
  const tagList = new Map<string, string[]>();

  if (!references) return tagList;

  for (const ref of references) {
    const tags = ref.data;
    if (tags) {
      const targetId = ref.id ?? ref.filename ?? "";
      for (let j = 0; j < tags.length; j++) {
        const rawTag = tags[j];
        let tag = rawTag;
        if (tag.startsWith("[[") && tag.endsWith("]]")) {
          tag = tag.substring(2, tag.length - 2);
        } else if (tag.startsWith("[") && tag.endsWith("]")) {
          tag = tag.substring(1, tag.length - 1);
        }
        let list = tagList.get(tag);
        if (!list) {
          list = [];
          tagList.set(tag, list);
        }
        list.push(targetId);
      }
    }
  }
  return tagList;
}

export function invertDictionary(references: formatData[]): { [tag: string]: string[] } {
  // Security: Use Object.create(null) to avoid prototype pollution and collision with Object.prototype methods
  const tagList: { [tag: string]: string[] } = Object.create(null);

  for (let i = 0; i < references.length; i++) {
    const ref = references[i];
    const tags = ref.data;
    if (tags) {
      // Performance optimization: Compute formatted link once per ref instead of per tag
      const link = formatLink(ref);
      for (let j = 0; j < tags.length; j++) {
        let tag = tags[j];
        if (tag.startsWith("[[") && tag.endsWith("]]")) {
          tag = tag.substring(2, tag.length - 2);
        } else if (tag.startsWith("[") && tag.endsWith("]")) {
          tag = tag.substring(1, tag.length - 1);
        }
        // Security: Prevent prototype pollution from dangerous keys
        if (tag === "__proto__" || tag === "constructor" || tag === "prototype") {
          continue;
        }
        if (!tagList[tag]) {
          tagList[tag] = [];
        }
        tagList[tag].push(link);
      }
    }
  }
  return tagList;
}

export function invertData(references: formatData[]) {
  const tagList = new Map<string, formatData[]>();

  if (!references) { return tagList; }

  for (let i = 0; i < references.length; i++) {
    const ref = references[i];
    const tags = ref.data;
    if (tags) {
      // Performance optimization: Cache formatLink and eliminate redundant Map set calls
      const link = formatLink(ref);
      for (let j = 0; j < tags.length; j++) {
        const tag = tags[j];
        let current = tagList.get(tag);
        if (!current) {
          current = [];
          tagList.set(tag, current);
        }
        current.push({ ...ref, name: tag, data: [link] });
      }
    }
  }
  return tagList;
}
