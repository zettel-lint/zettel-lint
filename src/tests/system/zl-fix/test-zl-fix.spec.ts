import { describe, test, beforeAll, expect } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("zl-fix system test", () => {
  beforeAll(() => {
    // Run zl-fix command over all `*.md` files in the inputs directory
    const testDir = __dirname;
    const packageDir = join(testDir, "../../../..");
    const inputDir = join(testDir, "inputs");
    const outputDir = join(testDir, "outputs/zl-fix");

    const command = `npm run-script zl -- fix -v --move` +
      ` --path "${inputDir}"` +
      ` --output-dir "${outputDir}"` +
      ` --rules trailing-newline inline-properties-to-frontmatter` +
      ` --property-filter "^inline$"`;
      
    execSync(command, { cwd: packageDir });
  });

  test.each([
    ["trailingNewline.md"],
    ["formatFrontmatter.md"],
    ["formatFrontmatterWithRegex.md"],
  ])("should generate a %s file matching the expected output, ignoring timestamps", (filename: string) => {
  const expectedOutputFile = join(__dirname, "expected", filename);
  const outputFile = join(__dirname, "outputs/zl-fix", filename);

    const expectedContent = readFileSync(expectedOutputFile, "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/created: .*/g, "created: <ignored>")
      .replace(/modified: .*/g, "modified: <ignored>");
    const actualContent = readFileSync(outputFile, "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/created: .*/g, "created: <ignored>")
      .replace(/modified: .*/g, "modified: <ignored>");

    expect(actualContent).toBe(expectedContent);
  });
});
