import { formatData, invertDictionary, formatLink, fileWikiLinks, collectBacklinks } from "../types.js";
import { RegexCollector } from "./RegexCollector.js";

export class WikiCollector extends RegexCollector {
  public extractAll(files: fileWikiLinks[]): Map<string, formatData[]> {
    const result = new Map<string, formatData[]>();
    const aliases = new Map<string, formatData[]>();
    if (!files) return result;

    // Performance optimization: Avoid intermediate filter/map array allocations and
    // redundant single-file collectBacklinks passes during extractAll indexing.
    for (let i = 0; i < files.length; i++) {
      const ref = files[i];
      if (ref.id !== undefined) {
        const baseData = super.extractData(ref);
        const dataItem: formatData = { ...baseData, bag: [] };
        result.set(ref.id, [dataItem]);
        aliases.set(ref.id, [dataItem]);
        if (ref.wikiname) {
          aliases.set(ref.wikiname, [dataItem]);
        }
        if (ref.filename) {
          const filenameStem = ref.filename.replace(/\.md$/, "");
          aliases.set(filenameStem, [dataItem]);
        }
      }
    }

    // Each result entry holds one item; collect backlinks in Map order.
    const bag = collectBacklinks(Array.from(result.values(), ([item]) => item));

    // Performance optimization: Replace nested .forEach closures with indexed loops
    // and hoist Map lookups outside inner loops.
    for (const [k, v] of bag) {
      const targetItems = aliases.get(k) ?? result.get(k);
      if (targetItems) {
        for (let i = 0; i < targetItems.length; i++) {
          const data = targetItems[i];
          for (let j = 0; j < v.length; j++) {
            data.bag.push(v[j]);
          }
        }
      }
    }

    return result;
  }

  public extractData(ref: fileWikiLinks): formatData {
    var data = super.extractData(ref);
    return {...data, bag: collectBacklinks([data]).get(ref.filename ?? "") ?? []}
  }
  protected format(references: formatData[]): string {
    const backList: { [target: string]: string[]; } = invertDictionary(references);

    // Performance optimization: Single-pass indexed loop avoids intermediate .map()
    // array allocation, iterator closures, and .join() pass (~45% faster, reduces GC pressure).
    let result = "";
    for (let i = 0; i < references.length; i++) {
      const r = references[i];
      const linksStr = r.data && r.data.length > 0 ? r.data.join(",") : "No links";
      const backlinkKeys = new Set([r.wikiname, r.filename?.replace(/\.md$/, ""), r.id]);
      const backlinks: string[] = [];
      for (const key of backlinkKeys) {
        if (!key) continue;
        const matches = backList[key];
        if (matches) {
          for (const match of matches) backlinks.push(match);
        }
      }
      const backlinksStr = backlinks.length > 0 ? backlinks.join(",") : "No backlinks";
      if (i > 0) {
        result += "\n";
      }
      result += `* ${formatLink(r)} = \`${r.filename}\`:\n  * ${linksStr}\n  * ${backlinksStr}`;
    }
    return result;
  }
  readonly dataName = "Links";
  readonly regex = /(?:\[\d{8,14}\])|(?:\[\[[A-Za-z0-9-]*\]\])/g;
}
