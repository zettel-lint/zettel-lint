import { describe, it, beforeAll, expect } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("zl-index system test", () => {
  const expectedOutputFile = join(__dirname, "expected", "references.md");
  const outputFile = join(__dirname, "outputs", "references.md");

  beforeAll(() => {
    // Run zl-index command over markdown files in the root directory, ignoring AGENTS.md
    const command = `npm run-script zl -- index -v -r ${outputFile} --show-orphans --ignore-dirs "node_modules/**" "src/**" "lib/**" "docs/**" "AGENTS.md"`;
    execSync(command, { cwd: join(__dirname, "../../../../") });
  });

  it("should generate a references.md file matching the expected output, ignoring timestamps", () => {
    const expectedContent = readFileSync(expectedOutputFile, "utf8")
      .replace(/created: .*/g, "created: <ignored>")
      .replace(/modified: .*/g, "modified: <ignored>");
    const actualContent = readFileSync(outputFile, "utf8")
      .replace(/created: .*/g, "created: <ignored>")
      .replace(/modified: .*/g, "modified: <ignored>");

    const normalize = (content: string) => content
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .split("\n")
      .map((line) => line.includes(",")
        ? line.split(",").map((part) => part.trim()).sort().join(",")
        : line)
      .sort()
      .join("\n");
    expect(normalize(actualContent)).toBe(normalize(expectedContent));
  });
});
