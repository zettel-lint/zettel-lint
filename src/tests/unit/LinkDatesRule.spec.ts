import { describe, expect, test } from "vitest";
import { LinkDatesRule } from "../../rules/LinkDatesRule.js";

describe("LinkDatesRule", () => {
	const rule = new LinkDatesRule();

	test("links standalone ISO dates to daily note wiki links", () => {
		const input = "Meeting held on 2026-02-20 with team.";
		expect(rule.fix(input, "test.md")).toBe(
			"Meeting held on [[2026-02-20]] with team.",
		);
	});

	test("does not double-link existing wiki links", () => {
		const input = "Meeting on [[2026-02-20]] already linked.";
		expect(rule.fix(input, "test.md")).toBe(
			"Meeting on [[2026-02-20]] already linked.",
		);
	});

	test("does not modify bracketed dates or link definitions", () => {
		const input = "Check [2026-02-20](https://example.com) or [2026-02-20].";
		expect(rule.fix(input, "test.md")).toBe(
			"Check [2026-02-20](https://example.com) or [2026-02-20].",
		);
	});

	test("is idempotent across multiple runs", () => {
		const input = "Events on 2026-02-20 and 2026-05-15.";
		const once = rule.fix(input, "test.md");
		expect(once).toBe("Events on [[2026-02-20]] and [[2026-05-15]].");
		expect(rule.fix(once, "test.md")).toBe(once);
	});

	test("renders a configurable Mustache alias template", () => {
		const aliased = new LinkDatesRule("[[{{date}}|{{alias}}]]");
		expect(aliased.fix("Meeting on 2026-01-15.", "test.md")).toBe(
			"Meeting on [[2026-01-15|20260115000000-Daily]].",
		);
	});

	test("renders compact-date aliases from template placeholders", () => {
		const aliased = new LinkDatesRule("[[{{date}}|{{compactDate}}-Daily]]");
		expect(aliased.fix("Meeting on 2026-01-15.", "test.md")).toBe(
			"Meeting on [[2026-01-15|20260115-Daily]].",
		);
	});
	test.each([
		"[[meeting on 2026-02-20 notes]]",
		"[meeting on 2026-02-20 notes]",
		"[outer [inner] 2026-02-20]",
		"`2026-02-20`",
		"``code ` 2026-02-20``",
		"```ts\nconst date = '2026-02-20';\n```",
		"~~~~\n2026-02-20\n~~~\n~~~~",
		"[report](archive/2026-02-20/report_(final))",
		"[report](<archive/2026-02-20/report>)",
		"https://example.com/2026-02-20?q=2026-02-20",
		"<https://example.com/2026-02-20>",
		"www.example.com/2026-02-20",
		"[report]: archive/2026-02-20",
		"---\ndate: 2026-02-20\n---",
		"\uFEFF---\r\ndate: 2026-02-20\r\n...",
	])("preserves protected content: %s", (protectedText: string) => {
		const input = `${protectedText}\nOutside 2026-05-15.`;
		const expected = `${protectedText}\nOutside [[2026-05-15]].`;
		expect(rule.fix(input, "test.md")).toBe(expected);
		expect(rule.fix(expected, "test.md")).toBe(expected);
	});

	test.each([
		"2026-02-30",
		"2025-02-29",
		"1900-02-29",
		"2026-04-31",
		"2026-00-10",
		"2026-13-10",
		"2026-01-00",
	])("leaves invalid calendar date %s unchanged", (date: string) => {
		expect(rule.fix(date, "test.md")).toBe(date);
	});

	test.each(["2024-02-29", "2000-02-29", "0096-02-29", "2026-12-31"])(
		"links valid date %s",
		(date: string) => {
			expect(rule.fix(date, "test.md")).toBe(`[[${date}]]`);
		},
	);

	test.each([
		["\\`2026-02-20", "\\`[[2026-02-20]]"],
		["\\\\`2026-02-20`", "\\\\`2026-02-20`"],
		["`2026-02-20\\` 2026-05-15", "`2026-02-20\\` [[2026-05-15]]"],
		["`` unmatched `2026-02-20` then `", "`` unmatched `2026-02-20` then `"],
		["2026-02-20 `", "[[2026-02-20]] `"],

	])("handles backtick delimiters in %s", (input: string, expected: string) => {
		expect(rule.fix(input, "test.md")).toBe(expected);
	});

	test.each([
		'<time datetime="2026-02-20">2026-05-15</time>',
		"<span title='a > 2026-02-20'>2026-05-15</span>",
		"<!-- 2026-02-20 --> 2026-05-15",
		"<time datetime=2026-02-20>2026-05-15</time>",
	])("preserves HTML markup in %s", (input: string) => {
		expect(rule.fix(input, "test.md")).toBe(input.replace("2026-05-15", "[[2026-05-15]]"));
	});

	test.each([
		["<?date 2026-02-20?> 2026-05-15", "<?date 2026-02-20?> [[2026-05-15]]"],
		["<!DOCTYPE 2026-02-20> 2026-05-15", "<!DOCTYPE 2026-02-20> [[2026-05-15]]"],
		["2026-05-15 <!-- 2026-02-20", "[[2026-05-15]] <!-- 2026-02-20"],
		["`<!--` 2026-05-15", "`<!--` [[2026-05-15]]"],
		["~~~html\n<!--\n~~~\n2026-05-15", "~~~html\n<!--\n~~~\n[[2026-05-15]]"],
		['<time title="`>` 2026-02-20">2026-05-15</time>', '<time title="`>` 2026-02-20">[[2026-05-15]]</time>'],
	])("keeps markup and code exclusions separate in %s", (input: string, expected: string) => {
		expect(rule.fix(input, "test.md")).toBe(expected);
	});

	test("leaves prose eligible after many unfinished markup openers", () => {
		const input = "<? <time ".repeat(8_000);
		expect(rule.fix(input + "2026-05-15", "test.md")).toBe(input + "[[2026-05-15]]");
	});

	test("does not link dates adjacent to Unicode letters or numbers", () => {
		const embedded = "é2026-02-20 2026-02-20界 ٣2026-02-20 2026-02-20𝟠 𐐀2026-02-20 _2026-02-20";
		expect(rule.fix(embedded + " (2026-05-15)", "test.md")).toBe(embedded + " ([[2026-05-15]])");
	});

	test.each([
		"notes/2026-02-20", "2026-02-20/report", String.raw`notes\2026-02-20`,
		String.raw`2026-02-20\report`, "2026-02-20.md", "report.2026-02-20",
	])("preserves dates in paths and filenames: %s", (input: string) => {
		expect(rule.fix(`${input} 2026-05-15.`, "test.md")).toBe(`${input} [[2026-05-15]].`);
	});

	test("preserves unclosed fences through the end of the note", () => {
		expect(rule.fix("2026-02-20\n```\n2026-05-15", "test.md")).toBe(
			"[[2026-02-20]]\n```\n2026-05-15",
		);
	});

	test("does not treat later thematic breaks or unmatched backticks as metadata or code", () => {
		const input = "Text ` 2026-02-20\n---\n2026-05-15\n---";
		expect(rule.fix(input, "test.md")).toBe(
			"Text ` [[2026-02-20]]\n---\n[[2026-05-15]]\n---",
		);
	});
});
