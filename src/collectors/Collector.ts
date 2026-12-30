import { parse, stringify } from "yaml";
import { type fileWikiLinks, type formatData, invertData } from "../types.js";

export interface YamlHeaders {
	[property: string]: string[] | undefined;
}

export abstract class Collector {
  abstract readonly dataName: string;
  protected yaml: any;
  protected programArgs: any;
  public collector(filename: string, content: string, program: any, contentAlreadyStripped: boolean = false): string[] {
    this.programArgs = program;
    if (this.shouldCollect(filename)) {
      const ignoreQuoted = !contentAlreadyStripped && program?.ignoreQuoted !== false;
      const processedContent = ignoreQuoted ? this.stripQuoted(content) : content;
      return this.collect(processedContent);
    }
    return [];
  }

  /**
   * Strips quoted sections from content when ignoreQuoted option is enabled.
   * Strips:
   * 1. Code blocks (fenced with ``` or ~~~)
   * 2. Inline code (`code`)
   * 3. Blockquotes (lines starting with >)
   * 4. Double-quoted strings ("...") and single-quoted strings ('...')
   */
  public static stripQuoted(content: string): string {
    if (!content) {
      return content;
    }

    // Fast-path: skip all stripping if none of the trigger characters exist
    const hasBacktick = content.includes("`");
    const hasFence = hasBacktick && content.includes("```") || content.includes("~~~");
    const hasBlockquote = content.includes(">");
    const hasDoubleQuote = content.includes('"');
    const hasSingleQuote = content.includes("'");

    if (!hasFence && !hasBacktick && !hasBlockquote && !hasDoubleQuote && !hasSingleQuote) {
      return content;
    }

    const mask = (quoted: string): string => {
      if (!quoted.includes("\n") && !quoted.includes("\r")) {
        return " ".repeat(quoted.length);
      }
      let out = "";
      let start = 0;
      for (let i = 0; i < quoted.length; i++) {
        const ch = quoted.charCodeAt(i);
        if (ch === 10 || ch === 13) { // \n or \r
          if (i > start) out += " ".repeat(i - start);
          out += quoted[i];
          start = i + 1;
        }
      }
      if (start < quoted.length) out += " ".repeat(quoted.length - start);
      return out;
    };

    const frontmatterMatch = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
    const frontmatter = frontmatterMatch.exec(content);
    const body = frontmatter ? content.slice(frontmatter[0].length) : content;
    const strippedBody = Collector.stripQuotedBody(body, mask, hasFence, hasBacktick, hasBlockquote, hasDoubleQuote, hasSingleQuote);

    return frontmatter ? frontmatter[0] + strippedBody : strippedBody;
  }

  protected stripQuoted(content: string): string {
    return Collector.stripQuoted(content);
  }

  private static stripQuotedBody(
    content: string,
    mask: (quoted: string) => string,
    hasFence: boolean,
    hasBacktick: boolean,
    hasBlockquote: boolean,
    hasDoubleQuote: boolean,
    hasSingleQuote: boolean,
  ): string {
    let stripped = hasFence ? Collector.stripFencedCodeBlocks(content, mask) : content;
    if (hasBacktick) {
      stripped = Collector.stripInlineCodeSpans(stripped, mask);
    }
    if (hasBlockquote) {
      stripped = stripped.replace(/^[ \t]*>.*$/gm, mask);
    }
    if (hasDoubleQuote) {
      stripped = stripped.replace(/"[^"\r\n]*"/g, mask);
    }
    if (hasSingleQuote) {
      stripped = stripped.replace(/(?:^|[\s([<{])'[^'\r\n]*'(?=[\s,.;:!?)]|$)/g, mask);
    }
    return stripped;
  }

  private static stripFencedCodeBlocks(content: string, mask: (quoted: string) => string): string {
    let result = "";
    let index = 0;

    while (index < content.length) {
      const fenceStart = Collector.findFenceStart(content, index);
      if (!fenceStart) {
        result += content.slice(index);
        break;
      }

      result += content.slice(index, fenceStart.start);
      let cursor = fenceStart.end;
      let end = content.length;

      while (cursor < content.length) {
        const nextNewline = content.indexOf("\n", cursor);
        const lineEnd = nextNewline === -1 ? content.length : nextNewline;
        const matchEnd = lineEnd > cursor && content.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
        const line = content.slice(cursor, matchEnd);
        const closeMatch = line.match(/^([ \t]*)(`{3,}|~{3,})([ \t]*)$/);
        if (
          closeMatch &&
          closeMatch[2][0] === fenceStart.fence[0] &&
          closeMatch[2].length >= fenceStart.fence.length
        ) {
          end = lineEnd === content.length ? content.length : lineEnd + 1;
          break;
        }
        cursor = lineEnd === content.length ? content.length : lineEnd + 1;
      }

      result += mask(content.slice(fenceStart.start, end));
      index = end;
    }

    return result;
  }

  private static stripInlineCodeSpans(content: string, mask: (quoted: string) => string): string {
    let result = "";
    let index = 0;

    while (index < content.length) {
      const codeStart = content.indexOf("`", index);
      if (codeStart === -1) {
        result += content.slice(index);
        break;
      }

      result += content.slice(index, codeStart);
      const openerLength = Collector.countRepeated(content, codeStart, "`");
      let closeIndex = -1;

      for (let i = codeStart + openerLength; i < content.length; i++) {
        if (content.charCodeAt(i) === 96) { // `
          const closerLength = Collector.countRepeated(content, i, "`");
          if (closerLength >= openerLength) {
            closeIndex = i + closerLength;
            break;
          }
          // Skip past the entire non-matching backtick run to avoid O(n^2) re-counting
          i += closerLength - 1;
        }
      }

      if (closeIndex === -1) {
        result += mask(content.slice(codeStart));
        break;
      }

      result += mask(content.slice(codeStart, closeIndex));
      index = closeIndex;
    }

    return result;
  }

  private static findFenceStart(content: string, fromIndex: number): { start: number; end: number; fence: string } | undefined {
    let index = fromIndex;
    while (index < content.length) {
      const newlineIndex = content.indexOf("\n", index);
      const lineEnd = newlineIndex === -1 ? content.length : newlineIndex;
      const matchEnd = lineEnd > index && content.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
      const line = content.slice(index, matchEnd);
      const match = line.match(/^([ \t]*)(`{3,}|~{3,})(.*)$/);
      if (match) {
        return { start: index, end: lineEnd === content.length ? content.length : lineEnd + 1, fence: match[2] };
      }
      index = lineEnd === content.length ? content.length : lineEnd + 1;
    }
    return undefined;
  }

  private static countRepeated(content: string, index: number, needle: string): number {
    let count = 0;
    while (index + count < content.length && content[index + count] === needle) {
      count++;
    }
    return count;
  }
  protected shouldCollect(filename: string): boolean { return true; }
  protected abstract collect(content: string): string[];
  private listOf(value: string): string[] {
    const trimmed = value.trim();
    if (trimmed.startsWith("[")) {
      return trimmed.slice(1, -1).replaceAll(", ", ",").split(",");
    }
    const parts = trimmed.split(" ");
    const result: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].length > 0) {
        result.push(parts[i]);
      }
    }
    return result;
  }
  private getValue(headers: string[][], key: string) : string {
    for (let i = 0; i < headers.length; i++) {
      if (headers[i][0] === key) return headers[i][1];
    }
    return "";
  }
  private readonly yamlSep = "---\n";
  protected collectYaml(content: string) : YamlHeaders {
    const result: YamlHeaders = Object.create(null);
    result.tags = undefined;
    if (!content.startsWith(this.yamlSep)){
      return result;
    }
    // Performance optimization: Avoid executing YAML parser on unclosed or missing frontmatter
    const endIndex = content.indexOf(this.yamlSep, this.yamlSep.length);
    if (endIndex === -1) {
      return result;
    }
    const header = content.substring(this.yamlSep.length, endIndex);
    const yamlData = parse(header);

		if (!yamlData || typeof yamlData !== "object") {
			return result;
		}

    // Performance optimization: Avoid Object.entries array allocations and map closures per property
    for (const key in yamlData) {
      // biome-ignore lint/suspicious/noPrototypeBuiltins: TS target is es2021 so Object.hasOwn cannot be used
      if (!Object.prototype.hasOwnProperty.call(yamlData, key)) continue;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const value = yamlData[key];
      if (key === 'tags') {
        if (Array.isArray(value)) {
          const arr: string[] = new Array(value.length);
          for (let i = 0; i < value.length; i++) {
            arr[i] = String(value[i]);
          }
          result[key] = arr;
        } else {
          result[key] = this.listOf(String(value));
        }
      } else if (Array.isArray(value)) {
        const arr: string[] = new Array(value.length);
        for (let i = 0; i < value.length; i++) {
          arr[i] = String(value[i]);
        }
        result[key] = arr;
      } else {
        result[key] = [String(value)];
      }
    }

    return result;
  }
  public extractData(ref: fileWikiLinks): formatData {
    return {
      ...ref,
      name: this.dataName,
      data: ref.matchData[this.dataName],
      bag: []
    };
  };
  public extractAll(files: fileWikiLinks[]): Map<string, formatData[]> {
    if (!files) return new Map();
    // Performance optimization: Indexed loop avoids callback allocations and intermediate array
    // creations from files?.map(ref => this.extractData(ref))
    const extracted: formatData[] = Array.from({length: files.length});
    for (let i = 0; i < files.length; i++) {
      extracted[i] = this.extractData(files[i]);
    }
    return invertData(extracted);
  }
  public formatter(references: fileWikiLinks[]): string {
    return "## " + this.dataName + "\n\n<details>\n<summary>Show " + this.dataName + "</summary>\n\n" +
      this.format(
        references
          .map(r => this.extractData(r)))
      + "\n\n</details>";
  };
  protected abstract format(references: formatData[]): string;
  public writeHeader(properties: YamlHeaders): string {
    return this.yamlSep + stringify(properties) + this.yamlSep;
  }
}
