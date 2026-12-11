import { BaseRule, TrailingNewlineRule } from "./rules/BaseRule.js";
import { InlinePropertiesToFrontmatter } from "./rules/InlinePropertiesToFrontmatterRule.js";
import { FrontmatterTemplateRule } from "./rules/FrontmatterTemplateRule.js";
import { IdToWikiLinksRule } from "./rules/IdToWikiLinksRule.js";
import { escapeGlobPath, FileAdapter, FilePath, joinFilePath, joinSearchPattern, parentFilePath } from "./file-system.js";
import type { ZlFixOptions } from "./core-options.js";

export type FileErrorHandler = (filepath: FilePath, error: unknown) => boolean;

export class FixConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FixConfigurationError";
  }
}

export async function fixNotes(
  program: ZlFixOptions,
  adapter: FileAdapter,
  onFileError?: FileErrorHandler,
): Promise<void> {
  const ruleConfigMap = new Map((program.ruleConfigs ?? []).map((rc) => [rc.name, rc]));
  const inlineConfig = ruleConfigMap.get("inline-properties-to-frontmatter");
  const propertyFilter = inlineConfig?.propertyFilter ?? program.propertyFilter;
  let propertyRegex: RegExp[] = [];
  if (propertyFilter?.length) {
    try {
      propertyRegex = propertyFilter.map((pattern) => {
        const regex = new RegExp(pattern);
        return regex.global ? new RegExp(regex.source, regex.flags.replace("g", "")) : regex;
      });
    } catch (error) {
      throw new FixConfigurationError(
        `Invalid property-filter regex pattern: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const inlinePropertiesRule = new InlinePropertiesToFrontmatter(
    inlineConfig?.move ?? program.move,
    propertyRegex,
  );
  const knownRuleNames = [
    new FrontmatterTemplateRule(program.frontmatterTemplate).name,
    inlinePropertiesRule.name,
    new TrailingNewlineRule().name,
    IdToWikiLinksRule.ruleName,
  ];
  const ruleNames = new Set(program.rules);
  if (program.frontmatterTemplate) {
    ruleNames.add("frontmatter-template");
  }
  if (!knownRuleNames.some((name) => ruleNames.has(name))) {
    throw new FixConfigurationError(
      `No rules specified. Known rules are: ${knownRuleNames.join(", ")}`,
    );
  }

  const pathPattern = escapeGlobPath(program.path);
  const files = await adapter.listFiles(
    [joinSearchPattern(pathPattern, "**/*.md")],
    [
      joinSearchPattern(pathPattern, "**/node_modules/**"),
      ...(program.ignoreDirs ?? []),
    ],
  );
  const importedRules: BaseRule[] = [
    new FrontmatterTemplateRule(program.frontmatterTemplate),
    inlinePropertiesRule,
    new TrailingNewlineRule(),
    new IdToWikiLinksRule(files, program.path),
  ];
  // Keep the rule order deterministic regardless of the order provided on the command line.
  const activeRules = importedRules.filter((rule) => ruleNames.has(rule.name));

  function normalizeRelativePath(value: string): string {
    let normalized = value.replace(/\\/g, "/");
    if (normalized.startsWith("./")) {
      normalized = normalized.slice(2);
    }
    return normalized.replace(/\/$/, "");
  }

  function inputRelativePath(filename: FilePath): string {
    const normalizedFilename = normalizeRelativePath(filename);
    const normalizedPath = normalizeRelativePath(program.path);
    if (!normalizedPath) return normalizedFilename;
    if (normalizedFilename === normalizedPath) return "";
    if (normalizedFilename.startsWith(`${normalizedPath}/`)) {
      return normalizedFilename.slice(normalizedPath.length + 1);
    }
    return normalizedFilename;
  }

  function ruleGlobPath(filename: FilePath): string {
    const base = normalizeRelativePath(program.ruleGlobPath ?? program.path);
    const relativePath = inputRelativePath(filename);
    return [base, relativePath].filter(Boolean).join("/");
  }

  function matchesGlob(filepath: string, pattern: string): boolean {
    const normalized = filepath.replace(/\\/g, "/");
    // Track reachable offsets after each token, starting at every path segment.
    // Each token takes one pass over the candidate: O(pattern × path) time, O(path) space.
    let reachable = new Uint8Array(normalized.length + 1);
    let next = new Uint8Array(reachable.length);
    reachable[0] = 1;
    for (let j = 0; j < normalized.length; j++) {
      if (normalized[j] === "/") reachable[j + 1] = 1;
    }

    for (let i = 0; i < pattern.length; i++) {
      const token = pattern[i];
      const recursive = token === "*" && pattern[i + 1] === "*";
      const directories = recursive && pattern[i + 2] === "/";
      if (recursive) i += directories ? 2 : 1;

      if (token === "*") {
        let consuming = 0;
        next[0] = reachable[0];
        for (let j = 1; j <= normalized.length; j++) {
          const char = normalized[j - 1];
          // Preserve the characters accepted by the original wildcard expressions.
          const canConsume = recursive ? !/[\n\r\u2028\u2029]/.test(char) : char !== "/";
          consuming = canConsume ? consuming | reachable[j - 1] : 0;
          // **/ can stay put or finish just after a slash.
          next[j] = reachable[j] | ((!directories || char === "/") ? consuming : 0);
        }
      } else {
        next[0] = 0;
        for (let j = 1; j <= normalized.length; j++) {
          const char = normalized[j - 1];
          next[j] = (token === "?" ? char !== "/" : token === char) ? reachable[j - 1] : 0;
        }
      }
      [reachable, next] = [next, reachable];
    }
    return reachable[normalized.length] === 1;
  }

  function shouldRunRule(ruleName: string, filepath: string): boolean {
    const config = ruleConfigMap.get(ruleName);
    if (!config) return true;

    if (config.include && config.include.length > 0) {
      const included = config.include.some((pat) => matchesGlob(filepath, pat));
      if (!included) return false;
    }

    if (config.exclude && config.exclude.length > 0) {
      const excluded = config.exclude.some((pat) => matchesGlob(filepath, pat));
      if (excluded) return false;
    }

    return true;
  }

  await Promise.all(files.map(async (filename) => {
    try {
      let newContents = await adapter.readFile(filename);
      const originalContents = newContents;
      const matchedPath = ruleGlobPath(filename);
      activeRules.forEach((rule) => {
        if (shouldRunRule(rule.name, matchedPath)) {
          newContents = rule.fix(newContents, filename);
        }
      });
      if (newContents !== originalContents) {
        const relativePath = inputRelativePath(filename);
        const outputPath = joinFilePath(program.outputDir, relativePath);
        const outputDirectory = parentFilePath(outputPath);
        if (outputDirectory && adapter.mkdir) {
          await adapter.mkdir(outputDirectory);
        }
        await adapter.writeFile(outputPath, newContents);
      }
    } catch (error) {
      if (!onFileError?.(filename, error)) {
        throw error;
      }
    }
  }));
}
