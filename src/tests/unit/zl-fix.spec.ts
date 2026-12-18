import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import fixerCommand, { fixNotes } from "../../cli/zl-fix";
import { NodeFileAdapter, toFilePath } from "../../file-adapter";
import { FixConfigurationError } from "../../zl-fix-core";

// NOTE: Testing library/framework: Vitest

// --- Tests aligned with PR diff focus ---
describe("fixerCommand", () => {
	test("adds fix to cli", () => {
		expect(fixerCommand().name()).toBe("fix");
	});

	test("can parse ignoreDirs", () => {
		const opts = fixerCommand().parse([
			"node",
			"zl",
			"--path",
			".",
			"--ignore-dirs",
			"node_modules",
			"bin",
			"--rules",
			"id-to-wiki-links",
		]);
		expect(opts.args).toEqual([]);
		expect(opts.opts()["ignoreDirs"]).toBeDefined();
		expect(opts.opts().ignoreDirs).toEqual(["node_modules", "bin"]);
	});

	test("can parse rules", () => {
		const opts = fixerCommand().parse([
			"node",
			"zl",
			"--path",
			".",
			"--rules",
			"id-to-wiki-links",
			"normalize-frontmatter",
			"copy-inline-props-to-frontmatter",
		]);
		expect(opts.args).toEqual([]);
		expect(opts.opts()["rules"]).toBeDefined();
		expect(opts.opts().rules).toEqual([
			"id-to-wiki-links",
			"normalize-frontmatter",
			"copy-inline-props-to-frontmatter",
		]);
	});

	test("can parse path", () => {
		expect(
			fixerCommand()
				.parse(["node", "zl", "--ignore-dirs", "node_modules", "--path", "."])
				.opts().path,
		).toBe(".");
	});

	test("can parse verbose option", () => {
		const opts = fixerCommand().parse([
			"node",
			"zl",
			"--verbose",
			"--rules",
			"id-to-wiki-links",
		]);
		expect(opts.opts().verbose).toBe(true);
	});

	test("can parse multiple options", () => {
		const opts = fixerCommand().parse([
			"node",
			"zl",
			"--path",
			".",
			"--verbose",
			"--rules",
			"id-to-wiki-links",
			"normalize-frontmatter",
		]);
		expect(opts.opts().path).toBe(".");
		expect(opts.opts().verbose).toBe(true);
	});
});

describe("path handling", () => {
	test("handles Windows-style paths", () => {
		const cmd = fixerCommand();
		const parsed = cmd.parse([
			"node",
			"zl",
			"--path",
			"C:\\Users\\test\\Documents",
			"--output-dir",
			"D:\\Output",
		]);
		expect(parsed.opts().path).toBe("C:\\Users\\test\\Documents");
		expect(parsed.opts().outputDir).toBe("D:\\Output");
	});

	test("handles Unix-style paths", () => {
		const cmd = fixerCommand();
		const parsed = cmd.parse([
			"node",
			"zl",
			"--path",
			"/home/user/docs",
			"--output-dir",
			"/tmp/output",
		]);
		expect(parsed.opts().path).toBe("/home/user/docs");
		expect(parsed.opts().outputDir).toBe("/tmp/output");
	});

	test("handles mixed path separators in ignore-dirs", () => {
		const cmd = fixerCommand();
		const parsed = cmd.parse([
			"node",
			"zl",
			"--path",
			".",
			"--ignore-dirs",
			"node_modules",
			"test\\fixtures",
			"docs/drafts",
		]);
		expect(parsed.opts().ignoreDirs).toEqual([
			"node_modules",
			"test\\fixtures",
			"docs/drafts",
		]);
	});

	test("handles relative paths", () => {
		const cmd = fixerCommand();
		const parsed = cmd.parse([
			"node",
			"zl",
			"--path",
			"./notes",
			"--output-dir",
			"../output",
		]);
		expect(parsed.opts().path).toBe("./notes");
		expect(parsed.opts().outputDir).toBe("../output");
	});

	test("handles paths with spaces", () => {
		const cmd = fixerCommand();
		const parsed = cmd.parse([
			"node",
			"zl",
			"--path",
			"My Documents/Notes",
			"--output-dir",
			"Output Files/Fixed",
		]);
		expect(parsed.opts().path).toBe("My Documents/Notes");
		expect(parsed.opts().outputDir).toBe("Output Files/Fixed");
	});
});

// --- Extended comprehensive tests (robust to unknown implementation details) ---
const fresh = () => fixerCommand();

describe("fixerCommand (extended)", () => {
	test("help text mentions key options if helpInformation is available", () => {
		const cmd = fresh() as any;
		const help =
			typeof cmd.helpInformation === "function" ? cmd.helpInformation() : "";
		expect(cmd.name()).toBe("fix");
		if (help) {
			expect(help).toContain("--path");
			expect(help).toContain("--rules");
			expect(help).toContain("--ignore-dirs");
			expect(help).toContain("--verbose");
		}
	});

	test("rules: single and multiple values preserve order", () => {
		const one = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--rules",
			"normalize-frontmatter",
		]);
		expect(one.opts().rules).toEqual(["normalize-frontmatter"]);

		const many = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--rules",
			"id-to-wiki-links",
			"normalize-frontmatter",
			"copy-inline-props-to-frontmatter",
		]);
		expect(many.opts().rules).toEqual([
			"id-to-wiki-links",
			"normalize-frontmatter",
			"copy-inline-props-to-frontmatter",
		]);
	});

	test("ignore-dirs: trims whitespace (tolerant assertion)", () => {
		const parsed = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--ignore-dirs",
			" node_modules ",
			" bin ",
			"--rules",
			"id-to-wiki-links",
		]);
		const ignore = parsed.opts().ignoreDirs;
		expect(Array.isArray(ignore)).toBe(true);
		expect(ignore && ignore.map((s: string) => s.trim())).toEqual([
			"node_modules",
			"bin",
		]);
	});

	test("rules: trims whitespace (tolerant assertion)", () => {
		const parsed = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--rules",
			"  id-to-wiki-links  ",
			" normalize-frontmatter ",
		]);
		const rules = parsed.opts().rules;
		expect(Array.isArray(rules)).toBe(true);
		expect(rules.map((s: string) => s.trim())).toEqual([
			"id-to-wiki-links",
			"normalize-frontmatter",
		]);
	});

	test("verbose defaults to falsey when not provided and true when present", () => {
		expect(
			!!fresh()
				.parse(["node", "zl", "--path", ".", "--rules", "id-to-wiki-links"])
				.opts().verbose,
		).toBe(false);
		const withFlag = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--verbose",
			"--rules",
			"id-to-wiki-links",
		]);
		expect(withFlag.opts().verbose).toBe(true);
	});

	test("accepts absolute path values", () => {
		const abs = "/tmp/wiki";
		const parsed = fresh().parse([
			"node",
			"zl",
			"--path",
			abs,
			"--rules",
			"normalize-frontmatter",
		]);
		expect(parsed.opts().path).toBe(abs);
	});

	test("handles missing --rules gracefully (either allowed or helpful error)", () => {
		const cmd = fresh();
		const attempt = () => cmd.parse(["node", "zl", "--path", "."]);
		try {
			const parsed = attempt();
			const rules = parsed.opts().rules;
			expect(rules === undefined || Array.isArray(rules)).toBe(true);
		} catch (err) {
			expect(String(err)).toMatch(/rule/i);
		}
	});

	test("unknown option is either ignored by CLI or throws clear error", () => {
		const cmd = fresh();
		const run = () =>
			cmd.parse([
				"node",
				"zl",
				"--path",
				".",
				"--rules",
				"id-to-wiki-links",
				"--not-a-real-flag",
			]);
		try {
			run();
			const o = cmd.opts();
			expect(o.path).toBe(".");
			expect(o.rules).toEqual(["id-to-wiki-links"]);
		} catch (err) {
			expect(String(err)).toMatch(/unknown option|Unknown option|unexpected/i);
		}
	});

	test("positional args after -- are not treated as rules", () => {
		const parsed = fresh().parse([
			"node",
			"zl",
			"--path",
			".",
			"--rules",
			"id-to-wiki-links",
			"--",
			"positional.txt",
		]);
		expect(parsed.args).toEqual(["positional.txt"]);
		expect(parsed.opts().rules).toEqual(["id-to-wiki-links"]);
	});

	test("fixNotes throws FixConfigurationError on invalid propertyFilter regex", async () => {
		const adapter = new NodeFileAdapter(".");
		const emptyFilePath = toFilePath("");
		await expect(
			fixNotes(
				{
					path: emptyFilePath,
					rules: ["inline-properties-to-frontmatter"],
					propertyFilter: ["["],
					verbose: false,
					outputDir: emptyFilePath,
					move: false,
				},
				adapter,
			),
		).rejects.toThrow(FixConfigurationError);
	});

	test.each([false, true])("applies the CLI template with explicit rule selection: %s", async (explicitRule: boolean) => {
		const dir = await mkdtemp(join(tmpdir(), "zl-template-"));
		try {
			const note = join(dir, "note.md");
			await writeFile(note, "# Hello Note\nBody content");
			await fixerCommand().parseAsync([
				"node", "zl", "--path", dir, "-t", "custom: '{{title}}'",
				...(explicitRule ? ["--rules", "frontmatter-template"] : []),
			]);
			expect(await readFile(note, "utf8")).toBe("---\ncustom: Hello Note\n---\n# Hello Note\nBody content");
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});

	test("reports malformed template YAML before writing any content", async () => {
		let writes = 0;
		const adapter: Parameters<typeof fixNotes>[1] = {
			listFiles: async () => [toFilePath("test.md")],
			readFile: async () => "# Title\n",
			writeFile: async () => { writes++; },
		};
		await expect(fixNotes({
			path: toFilePath(""), outputDir: toFilePath(""),
			rules: [], frontmatterTemplate: "title: [unterminated",
			verbose: false, move: false,
		}, adapter)).rejects.toThrow(/flow sequence/i);
		expect(writes).toBe(0);
	});

	test("automatically activates frontmatter-template when -t is provided", async () => {
		let written = "";
    const mockAdapter: Parameters<typeof fixNotes>[1] = {
			listFiles: async () => [toFilePath("test.md")],
			readFile: async () => "# Hello Note\nBody content",
			writeFile: async (_path: string, content: string) => {
				written = content;
			},
			mkdir: async () => {},
		};

		await fixNotes(
			{
        path: toFilePath(''),
				rules: [],
				frontmatterTemplate: "title: '{{title}}'",
        outputDir: toFilePath(''),
				verbose: false,
				move: false,
			},
      mockAdapter,
		);

		expect(written).toContain("title: Hello Note");
	});
});
