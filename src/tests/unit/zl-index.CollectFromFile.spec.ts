import { expect, test, vi } from "vitest";
import { Collector } from "../../collectors/Collector.js";
import { collectFromFile } from "../../zl-index-core.js";
import { ZlIndexOptions } from "../../core-options.js";
import { NodeFileAdapter } from "../../file-adapter.js";
import { toFilePath } from "../../file-system.js";

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const adapter = new NodeFileAdapter(`${__dirname}/input`);
const options = {} as ZlIndexOptions;

test("no title uses filename", async () => {
  expect(await (await collectFromFile(toFilePath("no-title.md"), options, adapter)).title)
    .toBe("no-title");
});

test("wikiname uses filename", async () => {
  expect(await (await collectFromFile(toFilePath("yaml-title.md"), options, adapter)).wikiname)
    .toBe("yaml-title");
});

test("yaml title is a title", async () => {
  expect(await (await collectFromFile(toFilePath("yaml-title.md"), options, adapter)).title)
    .toBe("YAML title");
});

test("header title used if no yaml", async () => {
  expect(await (await collectFromFile(toFilePath("header-title.md"), options, adapter)).title)
    .toBe("Header Title");
});

test("first title used if multiple", async () => {
  expect(await (await collectFromFile(toFilePath("multi-title.md"), options, adapter)).title)
    .toBe("First title");
});

test("path starts from here", async () => {
  expect(await (await collectFromFile(toFilePath("no-title.md"), options, adapter)).fullpath)
      .toBe("no-title.md");
});

test("can parse wikilinks in file", async () => {
  expect(await (await collectFromFile(toFilePath("yaml-wikilink.md"), options, adapter)).title)
      .toBe("YAML title");
});

test("encodes Markdown link targets without encoding directory separators or @", async () => {
  const filename = toFilePath("Project @ work/Notes #1?/Progress 50% @ work.md");
  const file = await collectFromFile(filename, options, {
    listFiles: async () => [filename],
    readFile: async () => "# Progress",
    writeFile: async () => {},
  });

  expect(file.uripath).toBe("Project%20@%20work/Notes%20%231%3F/Progress%2050%25%20@%20work.md");
});

test("strips quoted content once per file across all collectors", async () => {
  const filename = toFilePath("quoted.md");
  const content = [
    "# Quoted \"Title\"",
    "Valid #tag [[Valid-Link]] @ctx",
    "- [ ] Valid Task",
    "```md",
    "Ignored #ignored [[Ignored-Link]] @ignored",
    "- [ ] Ignored Task",
    "```",
  ].join("\n");
  const stripSpy = vi.spyOn(Collector, "stripQuoted");
  try {
    const file = await collectFromFile(filename, { ignoreQuoted: true, taskDisplay: "by-file" } as ZlIndexOptions, {
      listFiles: async () => [filename],
      readFile: async () => content,
      writeFile: async () => {},
    });
    expect(stripSpy).toHaveBeenCalledTimes(1);
    expect(file.title).toBe("Quoted \"Title\"");
    expect(file.matchData.Tags).toEqual(["#tag"]);
    expect(file.matchData.Links).toEqual(["[[Valid-Link]]"]);
    expect(file.matchData.Contexts).toEqual(["@ctx"]);
    expect(file.matchData.Tasks).toEqual(["[ ] Valid Task"]);

    stripSpy.mockClear();
    const unstripped = await collectFromFile(filename, { ignoreQuoted: false, taskDisplay: "by-file" } as ZlIndexOptions, {
      listFiles: async () => [filename],
      readFile: async () => content,
      writeFile: async () => {},
    });
    expect(stripSpy).not.toHaveBeenCalled();
    expect(unstripped.matchData.Tags).toContain("#ignored");
    expect(unstripped.matchData.Tasks).toContain("[ ] Ignored Task");
  } finally {
    stripSpy.mockRestore();
  }
});
