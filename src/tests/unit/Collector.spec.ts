import { describe, expect, it } from "vitest";
import { Collector } from "../../collectors/Collector.js";

describe("Collector.stripQuoted", () => {
  it("strips backtick and tilde fenced code blocks with CRLF line endings", () => {
    const content = [
      "# Title",
      "```js",
      "const hidden = '#tag [[link]]';",
      "```",
      "Visible #after-backtick",
      "~~~md",
      "- [ ] Hidden #tilde-tag",
      "~~~",
      "Visible #after-tilde",
    ].join("\r\n");

    const stripped = Collector.stripQuoted(content);
    expect(stripped).toContain("Visible #after-backtick");
    expect(stripped).toContain("Visible #after-tilde");
    expect(stripped).not.toContain("#tag");
    expect(stripped).not.toContain("[[link]]");
    expect(stripped).not.toContain("#tilde-tag");
    expect(stripped.split("\r\n")).toHaveLength(content.split("\r\n").length);
  });

  it("does not allow shorter backtick runs inside a CRLF fenced block to close it early", () => {
    const content = [
      "````md",
      "```",
      "#still-hidden",
      "````",
      "#visible-after",
    ].join("\r\n");

    const stripped = Collector.stripQuoted(content);
    expect(stripped).not.toContain("#still-hidden");
    expect(stripped).toContain("#visible-after");
  });
});
