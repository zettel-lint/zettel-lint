import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { execSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

describe("zl-fix id-to-wiki-links system test", () => {
  let outputDir: string;

  beforeAll(() => {
    const testDir = __dirname;
    const packageDir = join(testDir, "../../../..");
    const inputDir = join(testDir, "id-to-wiki-links/inputs");
    outputDir = mkdtempSync(join(testDir, ".tmp-id-to-wiki-links-output-"));
    const command = `npm run-script zl -- fix` +
      ` --path "${inputDir}"` +
      ` --output-dir "${outputDir}"` +
      ` --rules id-to-wiki-links`;

    execSync(command, { cwd: packageDir });
  });

  afterAll(() => {
    rmSync(outputDir, { recursive: true, force: true });
  });

  test("converts resolvable IDs through the zl fix CLI", () => {
    const expected = readFileSync(join(__dirname, "id-to-wiki-links/expected/source.md"), "utf8");
    const actual = readFileSync(join(outputDir, "source.md"), "utf8");
    expect(actual).toBe(expected);
  });

  test("matches the legacy zl notes conversion for resolvable and unresolved links", () => {
    const packageDir = join(__dirname, "../../../..");
    const inputDir = join(__dirname, "id-to-wiki-links/inputs");
    const tempDir = mkdtempSync(join(packageDir, ".tmp-id-to-wiki-links-"));
    const legacyInputDir = join(tempDir, "inputs");

    try {
      cpSync(inputDir, legacyInputDir, { recursive: true });
      execSync(
        `npm run-script zl -- notes --wiki-links-from-id --path "${legacyInputDir}"`,
        { cwd: packageDir, stdio: "pipe" },
      );

      const legacyOutput = readFileSync(join(legacyInputDir, "source.md"), "utf8");
      const fixOutput = readFileSync(join(outputDir, "source.md"), "utf8");
      expect(fixOutput).toBe(legacyOutput);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
