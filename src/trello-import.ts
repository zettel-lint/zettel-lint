import { BaseImporter, ErrorResponse, ImportOptions } from "./base-importer.js"
import { glob } from "glob";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { min } from "./types.js";

class NoteInfo {
  readonly count: number = 0;
}

class TrelloCheckItemInfo {
  readonly id: string = "";
  readonly idChecklist: string = "";
  readonly name: string = "";
  readonly due: Date = new Date(Date.now());
  readonly state: string = "";
}

class TrelloChecklistInfo {
  readonly id: string = "";
  readonly idBoard: string = "";
  readonly idCard: string = "";
  readonly checkItems: TrelloCheckItemInfo[] = [];
  readonly name: string = "";
}

class AttachmentInfo {
  readonly bytes: any = {};
  readonly date: Date = new Date(Date.now());
  readonly edgeColor: string = "#000000";
  readonly idMember: string = "";
  readonly isUpload: boolean = false;
  readonly mimeType: string = "";
  readonly name: string = "";
  readonly previews: any[] = [];
  readonly url: string = "";
  readonly pos: number = 0;
  readonly fileName: string = "";
  readonly id: string = "";
}

class TrelloCardInfo {
  readonly attachments: AttachmentInfo[] = [];
  readonly badges: any = {};
  readonly closed: boolean = false;
  readonly cover: any = {};
  readonly customFieldItems: any[] = [];
  readonly dateLastActivity: Date = new Date(Date.now());
  readonly desc: string = "";
  readonly id: string = "";
  readonly idBoard: string = "";
  readonly idChecklists: string[] = [];
  readonly idLabels: string[] = [];
  readonly labels: TrelloLabelInfo[] = [];
  readonly idList: string = "";
  readonly isTemplate: boolean = false;
  readonly name: string = "";
  readonly shortUrl: string = "";
  readonly url?: string = "";
}

class TrelloLabelInfo {
  readonly id: string = "";
  readonly name: string = "";
}

class TrelloListInfo {
  readonly id: string = "";
  readonly idBoard: string = "";
  readonly name: string = "";
  readonly closed: boolean = false;
}

class TrelloMemberCreator {
  readonly id: string = "";
  readonly username?: string = "";
  readonly fullName?: string = "";
}

class TrelloActionData {
  readonly text?: string = "";
  readonly card?: { id: string } = { id: "" };
}

class TrelloActionInfo {
  readonly id: string = "";
  readonly idMemberCreator?: string = "";
  readonly data?: TrelloActionData = {};
  readonly type: string = "";
  readonly date: Date | string = new Date(Date.now());
  readonly memberCreator?: TrelloMemberCreator = new TrelloMemberCreator();
}

export class TrelloCommentInfo {
  readonly text: string = "";
  readonly date: Date = new Date(Date.now());
  readonly authorName: string = "";

  constructor(text: string = "", date: Date = new Date(Date.now()), authorName: string = "") {
    this.text = text;
    this.date = date;
    this.authorName = authorName;
  }
}

class TrelloBoardInfo {
  readonly id: string = "";
  readonly name: string = "";
  readonly closed: boolean = false;
  readonly url: string = "";
  readonly prefs: any = {};
  readonly labelNames: any = {};
  readonly limits: any = {};
  readonly actions: TrelloActionInfo[] = [];
  readonly cards: TrelloCardInfo[] = [];
  readonly checklists: TrelloChecklistInfo[] = [];
  readonly customFields: any[] =[];
  readonly idTags: any[] = [];
  readonly labels: TrelloLabelInfo[] = [];
  readonly lists: TrelloListInfo[] = [];
  readonly members: any[] = [];
}

function truncateUtf8(value: string, maxBytes: number): string {
  let result = "";
  let bytes = 0;
  for (const char of value) {
    bytes += Buffer.byteLength(char);
    if (bytes > maxBytes) break;
    result += char;
  }
  return result;
}

function toMarkdownHttpUrl(val: string | undefined | null): string | undefined {
  if (!val) return undefined;
  try {
    const url = new URL(val);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    // URL serialization leaves Markdown delimiters unescaped.
    return url.href.replace(/[\\()[\]]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  } catch {
    return undefined;
  }
}

function escapeMarkdownLinkText(text: string | undefined | null): string {
  if (!text) return "";
  return String(text)
    .replace(/[\r\n]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .replace(/</g, "\\<");
}

function escapeYamlSingleQuote(val: string | undefined | null): string {
  if (!val) return "";
  return String(val).replace(/\r?\n/g, " ").replace(/'/g, "''");
}

function sortableDate(d: Date | string) : string {
  // Because String.ToDate("YYYYMMDDHHmmSS") is too processed for an artisan language like JS?
  // And no, moment.js is not a good solution - we don't need a new library to do one bit of formatting

  // WTF - card.dateLastActivity is a Date without any date methods.

  const dateStr = typeof d === "string" ? d : (d instanceof Date ? d.toISOString() : new Date(d).toISOString());
  return dateStr.replace(/[^0-9]/g,"").substring(0,14);
}

const SENSITIVE_QUERY_PARAM = /^(?:key|api_key|token|access_token|secret|auth|password|signature|sig|credential|awsaccesskeyid|x-amz-.+|x-goog-.+)$/i;

function isSensitiveQueryParam(name: string): boolean {
  const decodedName = new URLSearchParams(`${name}=`).keys().next().value || "";
  return SENSITIVE_QUERY_PARAM.test(decodedName);
}

function trailingProseDelimiters(value: string): string {
  // Keep trailing unmatched closing prose delimiters (and trailing punctuation)
  // outside the secret while redacting balanced quotes, parens, and brackets inside it.
  const punctMatch = value.match(/([:.,;!?]+)$/);
  const punct = punctMatch ? punctMatch[1] : "";
  const body = punct ? value.slice(0, -punct.length) : value;

  let parens = 0;
  let brackets = 0;
  let singleQuotes = 0;
  let doubleQuotes = 0;
  for (const ch of body) {
    if (ch === "(") parens++;
    else if (ch === ")") parens--;
    else if (ch === "[") brackets++;
    else if (ch === "]") brackets--;
    else if (ch === "'") singleQuotes++;
    else if (ch === '"') doubleQuotes++;
  }

  let end = body.length;
  while (end > 0) {
    const ch = body[end - 1];
    if (ch === ")" && parens < 0) {
      parens++;
      end--;
    } else if (ch === "]" && brackets < 0) {
      brackets++;
      end--;
    } else if (ch === "'" && singleQuotes % 2 === 1 && body[0] !== "'") {
      singleQuotes--;
      end--;
    } else if (ch === '"' && doubleQuotes % 2 === 1 && body[0] !== '"') {
      doubleQuotes--;
      end--;
    } else {
      break;
    }
  }

  const delimiters = body.slice(end);
  return delimiters ? `${delimiters}${punct}` : "";
}

function sanitizeAttachmentUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    new URL(trimmed);
  } catch {
    return sanitizeErrorUrl(rawUrl);
  }
  const match = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#\\]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(trimmed);
  if (!match) {
    return sanitizeErrorUrl(rawUrl);
  }
  const [, scheme, authority, pathname, query = "", hash = ""] = match;
  // Redact userinfo through the last '@' and preserve raw encoding of non-secret params.
  const safeAuthority = authority.replace(/^.+@/, "[REDACTED]@");
  const safeQuery = query.replace(/([?&])([^=&]+)=([^&]*)/g, (m, separator: string, name: string) =>
    isSensitiveQueryParam(name) ? `${separator}${name}=[REDACTED]` : m);
  return `${scheme}${safeAuthority}${pathname}${safeQuery}${hash}`;
}

function sanitizeErrorUrl(msg: string): string {
  // Consume complete userinfo including embedded '@', stopping at /, ?, #, or whitespace.
  return msg.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/?#\s]+@/gi, "$1[REDACTED]@")
    .replace(/([?&])([^=&#\s"'<>()[\]]+)=([^&#\s<>]*)/g, (match, separator: string, name: string, value: string) => {
      if (!isSensitiveQueryParam(name)) return match;
      return `${separator}${name}=[REDACTED]${trailingProseDelimiters(value)}`;
    });
}

/**
 * Returns content for a single-quoted YAML scalar, without surrounding quotes.
 * Doubles apostrophes and replaces each run of CR/LF characters with one space.
 * Null, undefined, and empty strings yield an empty string.
 */
function escapeYamlString(value: string | undefined | null): string {
  if (!value) return '';
  return String(value).replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
}

export type TrelloOptions = ImportOptions & {
  boardIdOrName: string;
  apiKey: string;
  token?: string;
};

export default class TrelloImport implements BaseImporter {
  private static async fetchJsonOrThrow(url: string, context: string): Promise<any> {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch ${context}: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } catch (error: any) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(sanitizeErrorUrl(msg));
    }
  }

  /**
   * Downloads board JSON, requesting all cards, lists, checklists, labels, members,
   * and board fields.
   *
   * @param options - An API key and an 8- or 24-character hexadecimal board ID,
   *   or an exact, case-sensitive board name. Name lookup requires a token.
   * @returns The parsed board response, without schema validation.
   * @throws If name lookup lacks a token, the name is not found, or either HTTP
   *   response is unsuccessful. Network and JSON parsing errors also propagate.
   */
  static async downloadBoardJson(options: TrelloOptions): Promise<any> {
    let { boardIdOrName, apiKey, token, verbose } = options;
    // If not a Trello board id (alphanumeric, 8 or 24 chars), look up by name
    if (!/^([0-9a-f]{8}|[0-9a-f]{24})$/i.test(boardIdOrName)) {
      if (verbose) {
        console.log(`Looking up Trello board id for name: ${boardIdOrName}`);
      }
      if (!token) {
        throw new Error("A Trello token (--trello-token) is required to look up boards by name.");
      }
      const boardsUrl = new URL("https://api.trello.com/1/members/me/boards");
      boardsUrl.searchParams.set("key", apiKey);
      boardsUrl.searchParams.set("token", token);
      const boards = await TrelloImport.fetchJsonOrThrow(boardsUrl.toString(), "Trello board lookup");
      const found = boards.find((b: any) => b.name === boardIdOrName);
      if (!found) {
        throw new Error(`Could not find Trello board with name: ${boardIdOrName}`);
      }
      boardIdOrName = found.id;
      if (verbose) {
        console.log(`Resolved board name '${options.boardIdOrName}' to id: ${boardIdOrName}`);
      }
    }
    const url = new URL(`https://api.trello.com/1/boards/${boardIdOrName}`);
    url.searchParams.set("key", apiKey);
    for (const field of ["cards", "lists", "checklists", "labels", "members", "fields"]) {
      url.searchParams.set(field, "all");
    }
    url.searchParams.set("card_attachments", "true");
    url.searchParams.set("card_attachment_fields", "all");
    if (token) {
      url.searchParams.set("token", token);
    }
    if (verbose) {
      console.log(`Downloading Trello board ${boardIdOrName}`);
    }
    return TrelloImport.fetchJsonOrThrow(url.toString(), "Trello board download");
  }
  async extractNotes(filename: string) : Promise<TrelloBoardInfo> {
    const contents = await fs.readFile(filename, "utf8");
    const data : TrelloBoardInfo = JSON.parse(contents);

    return data;
  }

  writeCheckList(cl: TrelloChecklistInfo) {
    return "### " + cl.name + "\n\n" +
      cl.checkItems.map(ci => "* [" + (ci.state === "complete" ? "X" : " ") + "] " + ci.name + (ci.due ? " due:" + new Date(ci.due).toISOString() : "")).join("\n");
  }

  writeComments(comments: TrelloCommentInfo[]) {
    return comments.map(c => {
      const author = c.authorName || "Unknown";
      let dateStr = "";
      if (c.date instanceof Date && !Number.isNaN(c.date.getTime())) {
        dateStr = c.date.toISOString();
      } else if (c.date) {
        dateStr = String(c.date);
      }
      const header = dateStr ? `### ${author} (${dateStr})` : `### ${author}`;
      return `${header}\n\n${c.text}`;
    }).join("\n\n");
  }

  async saveAttachments(outputFolder: string, options: TrelloOptions, attachments: AttachmentInfo[], cardLinkMap?: { [url: string]: string }) : Promise<string[]> {
    var filenames: string[] = [];
    const usedFileNames = new Set<string>();

    for await (var attachment of attachments) {
      const isLink = attachment.isUpload === false || attachment.fileName == null || attachment.fileName === "null" || attachment.fileName === "";
      const trelloTarget = cardLinkMap ? (cardLinkMap[attachment.url] ?? cardLinkMap[attachment.url?.split("/").slice(0, 5).join("/")]) : undefined;
      if (trelloTarget && isLink) {
        filenames.push("[" + attachment.name + "](" + trelloTarget + ")");
        continue;
      }
      // Validate attachment URL protocol to prevent malicious URI scheme injection (e.g., javascript:) and non-HTTP fetches
      const markdownUrl = toMarkdownHttpUrl(attachment.url);
      if (!markdownUrl) {
        if (options.verbose) {
          console.warn(`Skipping attachment with unsafe or invalid URL: ${sanitizeAttachmentUrl(attachment.url)}`);
        }
        continue;
      }
      // Escape attachment name to prevent markdown link and image injection via unescaped brackets or newlines
      const safeName = escapeMarkdownLinkText(attachment.name);
      if (isLink) {
        // It's a URL
        filenames.push("[" + safeName + "](" + markdownUrl + ")");
        continue;
      }
      // Sanitise fileName to prevent cross-platform path traversal and dangerous names
      const normalizedFileName = attachment.fileName.replace(/\\/g, "/");
      const safeFileName = path.posix.basename(normalizedFileName);
      if (!safeFileName || safeFileName === "." || safeFileName === ".." ||
          safeFileName === "__proto__" || safeFileName === "constructor" || safeFileName === "prototype") {
        filenames.push("[" + safeName + "](" + markdownUrl + ")");
        continue;
      }
      // Prevent filename collisions from overwriting existing attachments
      const ext = path.extname(safeFileName);
      const stem = path.basename(safeFileName, ext);
      let counter = 0;
      const nextFileName = () => {
        const suffix = counter === 0 ? "" : `-${counter}`;
        counter++;
        // Reserve space for the suffix and at least the first complete stem character.
        const firstCharBytes = Buffer.byteLength(Array.from(stem)[0] || "");
        const fittingExt = truncateUtf8(ext, 255 - Buffer.byteLength(suffix) - firstCharBytes);
        const fittingStem = truncateUtf8(stem, 255 - Buffer.byteLength(suffix + fittingExt));
        return `${fittingStem}${suffix}${fittingExt}`;
      };
      let uniqueFileName = nextFileName();
      while (usedFileNames.has(uniqueFileName)) uniqueFileName = nextFileName();
      usedFileNames.add(uniqueFileName);
      let outputFilename = path.join(outputFolder, uniqueFileName);
      try {
        const response = await fetch(attachment.url);
        if (!response.ok) {
          throw new Error(`Failed to fetch attachment [${safeName}](${sanitizeAttachmentUrl(attachment.url)}): ${response.status} ${response.statusText}`);
        }
        const data = await response.arrayBuffer();
        while (true) {
          try {
            // Let the destination filesystem decide whether a name is already taken.
            await fs.writeFile(outputFilename, Buffer.from(data), { flag: "wx" });
            break;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
            do {
              uniqueFileName = nextFileName();
            } while (usedFileNames.has(uniqueFileName));
            usedFileNames.add(uniqueFileName);
            outputFilename = path.join(outputFolder, uniqueFileName);
          }
        }
        if (options.verbose) {
          console.log(`Writing attachment ${attachment.id} from ${sanitizeAttachmentUrl(attachment.url)} to ${outputFilename} of type ${attachment.mimeType}`);
        }
        const encodeSegment = (segment: string) => encodeURIComponent(segment).replace(/[!'()*]/g,
          char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
        let markdownFilename = outputFilename.split(path.sep).map(encodeSegment).join("/");
        if (path.sep === "\\" && path.isAbsolute(outputFilename)) {
          const fileUrl = pathToFileURL(outputFilename, { windows: true });
          fileUrl.pathname = fileUrl.pathname.split("/").map((segment, index) =>
            index === 1 && /^[a-z]:$/i.test(segment) ? segment : encodeSegment(decodeURIComponent(segment))).join("/");
          markdownFilename = fileUrl.href;
        }
        filenames.push(`![${safeName}](${markdownFilename})`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        console.error(sanitizeErrorUrl("Could not write file " + outputFilename + " because " + msg));
      }
    }
    return filenames;
  }

  /**
   * Writes or overwrites a Markdown note with frontmatter, description, checklists,
   * and attachment links. File attachments are downloaded under outputFolder/attachments.
   * Failed attachment downloads or writes are omitted without failing the note.
   * The activity date is normalized to UTC for the filename and created/modified fields.
   *
   * @param outputFolder - Destination directory, with or without a trailing separator.
   *   This method does not create it or its attachments subdirectory.
   * @param checklists - Checklists keyed by ID for the card's idChecklists.
   * @param lists - Lists keyed by ID; missing entries use an empty list name.
   * @param comments - Optional comments associated with the card.
   * @returns True when the note is written; false if checklist rendering or note writing fails.
   * @throws Errors preparing the filename, attachments, or frontmatter propagate,
   *   including an invalid activity Date.
   */
  async writeCard(outputFolder: string,
      options: TrelloOptions,
      boardName: string,
      card: TrelloCardInfo,
      checklists : { [id: string]: TrelloChecklistInfo; },
      lists : { [id: string]: TrelloListInfo; },
      comments? : TrelloCommentInfo[],
      cardLinkMap? : { [url: string]: string },
      filename = this.getCardFilename(card),
      onWritten?: (content: string) => void) : Promise<boolean> {
    const activityDate = new Date(card.dateLastActivity).toISOString();
    const outputFilename :string = path.join(outputFolder,
      filename);

    const filenames = await this.saveAttachments(path.join(outputFolder, "attachments"), options, card.attachments || [], cardLinkMap);

    // Validate shortUrl protocol to prevent malicious URI scheme injection (e.g., javascript:) in frontmatter
    const validShortUrl = toMarkdownHttpUrl(card.shortUrl) && !String(card.shortUrl).includes("\0") ? card.shortUrl : "";
    const listName = lists[card.idList]?.name || "";
    const header = "---" +
      "\ncreated: " + activityDate +
      "\nmodified: " + activityDate +
      "\ntitle: '" + escapeYamlSingleQuote(card.name) + "'" +
      "\nsource: Trello" + 
      "\ntags: [" + (card.labels || []).map(l => "'" + escapeYamlSingleQuote((l?.name || "").replace(/[^A-Za-z0-9]/g, "_")) + "'").join(", ") + "]" +
      "\nreferences: " +
      (card.closed ? "\n closed: true": "") +
      (card.isTemplate ? "\n template: true": "") +
      "\nboard: '" + escapeYamlString(boardName) + "'" +
      "\nlist: '" + escapeYamlString(listName) + "'" +
      "\npublished: " + listName.includes("Published") +
      "\ntrello-url: '" + escapeYamlString(validShortUrl) + "'" +
      "\n---" +
      "\n\n## " + card.name +
      "\n\n";
    
    const desc = this.rewriteTrelloLinks(card.desc, cardLinkMap);
    try {
      const content = header +
        desc +
        (card.idChecklists.length > 0 ? `\n\n---\n\n## Checklists\n\n${card.idChecklists.map(checklistId => this.writeCheckList(checklists[checklistId])).join("\n\n")}` : "") +
        (comments && comments.length > 0 ? `\n\n---\n\n## Comments\n\n${this.writeComments(comments)}` : "") +
        (filenames.length > 0 ? `\n\n---\n\n## Attachments\n\n* ${filenames.join("\n* ")}` : "");
      await fs.writeFile(outputFilename, content, { });
      onWritten?.(content);
      return true;
    } catch (error) {
      console.error(`Could not write file ${outputFilename} because ${error}`);
    }
    return false;
  }

  public getCardFilename(card: TrelloCardInfo): string {
    const activityDate = new Date(card.dateLastActivity).toISOString();
    return sortableDate(activityDate) + "-" + this.sanitiseName(card) + ".md";
  }

  /**
   * Re-writes trello.com card links into markdown file links using a link mapping.
   */
  public rewriteTrelloLinks(text: string, cardLinkMap?: { [url: string]: string }): string {
    if (!text || !cardLinkMap) return text;
    return text
      .replace(/\[([^\]]+)\]\((https?:\/\/trello\.com\/c\/[^\s\)]+)\)/g, (match, linkText, url) => {
        const norm = url.split(/[?#]/)[0].split("/").slice(0, 5).join("/");
        const target = cardLinkMap[url] ?? cardLinkMap[norm];
        return target ? `[${linkText}](${target})` : match;
      })
      .replace(/(?<!\]\()https?:\/\/trello\.com\/c\/[a-zA-Z0-9]+(?:\/[^\s\)\'\"<>]*[^\s\)\'\"<>.,;:!?])?/g, (url) => {
        const norm = url.split("/").slice(0, 5).join("/");
        const target = cardLinkMap[url] ?? cardLinkMap[norm];
        return target ? `[${target}](${target})` : url;
      });
  }

  private sanitiseName(card: TrelloCardInfo) {
    return card.name.replace(/[^A-Za-z0-9]/g, '-').slice(0, min(50, card.name.length));
  }

  async importAsync(globpattern: string, outputFolder: string, options: TrelloOptions): Promise<ErrorResponse> {
    // Ensure output folder exists and has a path separator at the end
    if (!outputFolder.endsWith("/")) {
      outputFolder += "/";
    }
    const files = await glob(globpattern);
    var totalCards = 0;
    var totalNotes = 0;
    // Security: Use Object.create(null) to prevent prototype pollution and built-in property collisions (e.g., toString)
    var checklists : { [id: string]: TrelloChecklistInfo; } = Object.create(null);
    var lists : { [id: string]: TrelloListInfo; } = Object.create(null);
    var labels : { [id: string]: TrelloLabelInfo; } = Object.create(null);
    if (files.length === 0) {
      return { success: false, message: "No files found matching " + globpattern };
    } else  {
      console.warn(`${files.length} files found matching ${globpattern}, importing all of them.`);
    }
    const usedFilenames = new Set<string>();
    for await (const file of files) {
      const notes = await this.extractNotes(file);
      totalCards += notes.cards.length;
      notes.checklists.forEach(checklist => {
        if (checklist.id) {
          checklists[checklist.id] = checklist;
        }
      });
      notes.lists.forEach(list => {
        if (list.id) {
          lists[list.id] = list;
        }
      });
      notes.labels.forEach(label => {
        if (label.id) {
          labels[label.id] = label;
        }
      });
      const cardComments: { [cardId: string]: TrelloCommentInfo[] } = Object.create(null);
      notes.actions?.forEach(action => {
        if (action.type === "commentCard" && action.data?.card?.id) {
          const cardId = action.data.card.id;
          const text = action.data.text || "";
          const date = action.date ? new Date(action.date) : new Date();
          const authorName = action.memberCreator?.fullName || action.memberCreator?.username || "";
          if (!cardComments[cardId]) {
            cardComments[cardId] = [];
          }
          cardComments[cardId].push(new TrelloCommentInfo(text, date, authorName));
        }
      });
      for (const cardId in cardComments) {
        cardComments[cardId].sort((a, b) => a.date.getTime() - b.date.getTime());
      }
      const cards = notes.cards.filter(card => !card.closed && !card.isTemplate && !lists[card.idList]?.closed)
        .map(card => {
          const base = this.getCardFilename(card);
          let filename = base;
          let suffix = 2;
          while (usedFilenames.has(filename)) {
            filename = base.slice(0, -3) + `-${suffix++}.md`;
          }
          usedFilenames.add(filename);
          return { card, filename };
        });
      const cardLinkMap: { [url: string]: string } = Object.create(null);
      const writtenNotes = new Map<string, string>();
      for (const { card, filename } of cards) {
        const written = await this.writeCard(outputFolder, options, notes.name, card, checklists, lists,
          cardComments[card.id] || [], undefined, filename,
          content => writtenNotes.set(filename, content));
        if (written) {
          totalNotes++;
          const targetRelPath = "./" + filename;
          if (card.shortUrl) cardLinkMap[card.shortUrl] = targetRelPath;
          if (card.url) cardLinkMap[card.url] = targetRelPath;
          if (card.url) cardLinkMap[card.url.split("/").slice(0, 5).join("/")] = targetRelPath;
        }
      }
      for (const [filename, content] of writtenNotes) {
        // Keep provenance in frontmatter unchanged; rewrite the rendered body only.
        const bodyStart = content.indexOf("\n---\n") + "\n---\n".length;
        const rewritten = content.slice(0, bodyStart) + this.rewriteTrelloLinks(content.slice(bodyStart), cardLinkMap);
        if (rewritten !== content) {
          try {
            await fs.writeFile(path.join(outputFolder, filename), rewritten);
          } catch (error) {
            console.error(`Could not update links in ${filename} because ${error}`);
          }
        }
      }
    };    
    return {success: true, message:totalCards + " cards found; " + totalNotes + " notes created."};
  }
}
