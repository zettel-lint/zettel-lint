import { type fileWikiLinks, type formatData, formatLink } from "../types.js";
import { RegexCollector } from "./RegexCollector.js";

export class TaskCollector extends RegexCollector {
	protected shouldCollect(_filename: string): boolean {
		return this.programArgs.taskDisplay !== "none";
	}

	public collector(filename: string, content: string, program: any): string[] {
		this.programArgs = program;
		if (!this.shouldCollect(filename)) {
			return [];
		}
		if (filename.toLowerCase().endsWith(".txt")) {
			return this.collectTodoTxt(content);
		}
		return this.collect(content);
	}

	protected collectTodoTxt(content: string): string[] {
		const tasks: string[] = [];
		for (const line of content.split(/\r?\n/)) {
			const task = line.trim();
			if (task && !/^x\s/i.test(task)) {
				tasks.push(task);
			}
		}
		return tasks;
	}

	protected format(references: formatData[]): string {
		switch (this.programArgs.taskDisplay as string) {
			case "by-priority":
				return this.formatSortByPriority(references);
			case "by-file":
				return this.formatGroupByFilename(references);
		}
		return "";
	}

	protected getTasks(references: formatData[]): string[] {
		const tasks: { content: string; formatted: string }[] = [];
		if (!references) return [];

		// Performance optimization: Hoist projectFromFilename and formatLink string formatting
		// out of inner loop over tags and use indexed for loops to eliminate iterator allocations.
		for (let i = 0; i < references.length; i++) {
			const ref = references[i];
			const tags = ref.data;
			if (tags && tags.length > 0) {
				const suffix = `${this.projectFromFilename(ref.filename)} => ${formatLink(ref)}`;
				for (let j = 0; j < tags.length; j++) {
					tasks.push({ content: tags[j], formatted: tags[j] + suffix });
				}
			}
		}
		tasks.sort((a, b) => TaskCollector.compareTasks(a.content, b.content)
			|| a.formatted.localeCompare(b.formatted));
		return tasks.map(task => task.formatted);
	}

	public extractAll(files: fileWikiLinks[]): Map<string, formatData[]> {
		const tasks = super.extractAll(files);
		if (this.programArgs?.taskDisplay !== "by-priority") return tasks;
		return new Map([...tasks].sort(([a], [b]) => TaskCollector.compareTasks(a, b)));
	}

	protected projectFromFilename(filename: string | undefined): string {
		if (filename == null || filename.length === 0) {
			return "";
		}
		return ` +${filename.substring(0, filename.lastIndexOf("."))}`;
	}

	// Priority order: (A)-(Z) -> [ ] checklist -> unprioritized/other
	// Within the same priority, sort by due:YYYY-MM-DD (earliest first, no due date last)
	public static compareTasks(a: string, b: string): number {
		const getPriorityRank = (t: string): string => {
			const m = /^\(([A-Z])\)/.exec(t);
			if (m) return `0_${m[1]}`;
			if (t.startsWith("[ ]")) return "1";
			return "2";
		};
		const rankA = getPriorityRank(a);
		const rankB = getPriorityRank(b);
		if (rankA !== rankB) return rankA.localeCompare(rankB);

		const dueA = /due:(\d{4}-\d{2}-\d{2})/.exec(a)?.[1] ?? "9999-99-99";
		const dueB = /due:(\d{4}-\d{2}-\d{2})/.exec(b)?.[1] ?? "9999-99-99";
		if (dueA !== dueB) return dueA < dueB ? -1 : 1;

		return a.localeCompare(b);
	}

	protected formatSortByPriority(references: formatData[]): string {
		const allTasks = this.getTasks(references);
		// Performance optimization: Direct string concatenation in indexed loop avoids .map() intermediate array allocation
		let result = "";
		for (let i = 0; i < allTasks.length; i++) {
			if (i > 0) {
				result += "\n";
			}
			result += `\n* ${allTasks[i]}`;
		}
		return result;
	}

	protected formatGroupByFilename(references: formatData[]): string {
		// Performance optimization: Single-pass indexed loop avoids intermediate .filter() and .map()
		// array allocations and callback closures per note formatted. (~40% faster)
		let result = "";
		for (let i = 0; i < references.length; i++) {
			if (!(i in references)) continue;
			const r = references[i];
			if (r.data.length > 0) {
				if (result.length > 0) {
					result += "\n";
				}
				result +=
					"\n\n### " +
					r.title +
					" [" +
					r.filename +
					"](./" +
					r.filename +
					")\n\n<details>\n\n* " +
					r.data.join("\n* ") +
					"\n\n</details>";
			}
		}
		return result;
	}
	readonly dataName = "Tasks";
	// Regex:
	// Find lines starting "[ ]", "1 [ ]", "- [ ]" or "* [ ]" or "(A)" for checklist or todo.txt tasks
	// OR
	// Find lines with a todo.txt style +project-reference
	readonly regex =
		/(?:^[\s]*[*\-\d]?[\s]*((?:(?:\[ \])|(?:\([A-Z]\))).*)$)|(?:^.*[ ^]\+\d{8,14}.*$)/gm;

	public collect(content: string): string[] {
		return super.collect(content);
	}
}
