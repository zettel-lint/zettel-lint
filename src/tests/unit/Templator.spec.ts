import { ContextCollector } from '../../collectors/ContextCollector';
import { TagCollector } from '../../collectors/TagCollector';
import { TaskCollector } from '../../collectors/TaskCollector';
import { Templator } from '../../Templator';
import { WikiCollector } from '../../collectors/WikiCollector';
import { describe, expect, test } from 'vitest';
import { Collector } from '../../collectors/Collector';
import { formatData } from '../../types';
import path from 'node:path';

// Dummy Collector for testing
class DummyCollector extends Collector {
  dataName = 'Dummy';
  extractAll(files: any[]) {
    const map = new Map();
    files.forEach(f => {
      (f.matchData?.Dummy || []).forEach((d: string) => {
        if (!map.has(d)) map.set(d, []);
        map.get(d).push(f);
      });
    });
    return map;
  }
  collect(content: string): string[] {
    // Dummy implementation, just return an empty array
    return [];
  }
  format(references: any[]): string {
    return "Dummy";
  }
}

const full_template = `
---
created: {{created}}
modified: {{modified}}
title: References
---

## Links

<details>
<summary>Show Links</summary>

{{#Links}}{{#value}}
* [{{title}}][{{id}}] = '{{{filename}}}':
  * {{#data}}{{.}}{{^last}}, {{/last}}{{/data}}{{^data}}No links{{/data}}
  * {{#bag}}[{{.}}]{{^last}}, {{/last}}{{/bag}}{{^bag}}No backlinks{{/bag}}
{{/value}}{{/Links}}

</details>

## Orphans

<details>
<summary>Show Orphans</summary>

{{#Orphans}}
* [{{key}}] : {{#value}}{{id}}{{^last}}, {{/last}}{{/value}}
{{/Orphans}}

</details>

## Contexts

<details>
<summary>Show Contexts</summary>

{{#Contexts}}
* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}}
{{/Contexts}}

</details>

## Tags

<details>
<summary>Show Tags</summary>

{{#Tags}}
* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{^last}}, {{/last}}{{/value}}
{{/Tags}}

</details>

## Tasks

<details>
<summary>Show Tasks</summary>

{{#Tasks}}
* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}}
{{/Tasks}}

</details>

## References

{{#notes}}
[{{id}}]: {{{filename}}} ({{title}})
{{/notes}}`

const full_expected = `
---
created: 2021-01-01T00:00:00.000Z
modified: 2021-01-01T00:00:00.000Z
title: References
---

## Links

<details>
<summary>Show Links</summary>

* [My Project][project] = './project-tasks.md':
  * [work], 
  * No backlinks
* [My Work][work] = './work-tasks.md':
  * [Not a link], [Orphaned link], 
  * [project], 

</details>

## Orphans

<details>
<summary>Show Orphans</summary>

* [work] : [Not a link], [Orphaned link], 

</details>

## Contexts

<details>
<summary>Show Contexts</summary>

* @work => [My Project][project]

</details>

## Tags

<details>
<summary>Show Tags</summary>

* #atag => [My Project][project], [My Work][work], 
* #btag => [My Project][project], 

</details>

## Tasks

<details>
<summary>Show Tasks</summary>

* (A) My important task => [My Work][work]

</details>

## References

[project]: ./project-tasks.md (My Project)
[work]: ./work-tasks.md (My Work)
`

  test('templator creates modified date', () => {
    var sut = new Templator();
    const beforeTime = new Date();
    const result = sut.render("{{modified}}");
    const afterTime = new Date();
    
    // Convert result string to date for comparison
    const resultDate = new Date(result);
    
    // Check that the result time is between beforeTime and afterTime
    expect(resultDate.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
    expect(resultDate.getTime()).toBeLessThanOrEqual(afterTime.getTime());
  });

  test('templator can create reference links', () => {
    var sut = new Templator([{id: 'README', wikiname: 'README', filename: './README.md', urifilename: 'README.md', title: 'Readme', fullpath:'', uripath: 'README.md', matchData:{}}]);
    expect(sut.render("{{#notes}}[{{id}}]: {{{filename}}} ({{title}}){{/notes}}", new Date("2021-01-01"), new Date("2021-01-01"))).toBe("[README]: ./README.md (Readme)");
  });

  test('templator can create filter reference links to only those that are used', () => {
    var sut = new Templator([{id: 'README', wikiname: 'README', filename: './README.md', urifilename: 'README.md', title: 'Readme', fullpath:'', uripath: 'README.md', matchData:{}},{id: 'linkToREADME', wikiname: 'linkToREADME', filename: './LinkToREADME.md', urifilename: 'LinkToREADME.md', title: 'Link to Readme', fullpath:'', uripath: 'LinkToREADME.md', matchData:{'Links': ['README']}}]);
    expect(sut.render("{{#references}}[{{id}}]: {{{filename}}} ({{title}}){{/references}}", new Date("2021-01-01"), new Date("2021-01-01"))).toBe("[README]: ./README.md (Readme)");
  });

  test('templator can create wiki links', () => {
    var sut = new Templator([{id: 'README', wikiname: 'README', filename: './README.md', urifilename: 'README.md', title: 'Readme', fullpath:'', uripath: 'README.md', matchData:{}}]);
    expect(sut.render("{{#notes}}[[{{wikiname}}]]{{/notes}}", new Date("2021-01-01"), new Date("2021-01-01"))).toBe("[[README]]");
  });

  test('templator can create task links', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tasks": ["(A) Do the thing"]}}], [new TaskCollector]);
    expect(sut.render("{{#Tasks}}* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}}{{/Tasks}}")).toBe("* (A) Do the thing => [My Project][project]");
  });

  test('templator can create multiple task links', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tasks": ["(A) Do the thing", "(B) Do the other thing"]}}], [new TaskCollector]);
    expect(sut.render("{{#Tasks}}* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}} \n{{/Tasks}}")).toBe("* (A) Do the thing => [My Project][project] \n* (B) Do the other thing => [My Project][project] \n");
  });

  test('templator can filter task links', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tasks": ["(A) Do the thing", "(B) Do the other thing"]}}], [new TaskCollector]);
    expect(sut.render("{{?Tasks/\(A\)/}}* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}} \n{{/?Tasks}}")).toBe("* (A) Do the thing => [My Project][project] \n");
  });

  test('templator can sort alphabetically', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tasks": ["(A) Do the thing","(C) Do the last thing due:2020-01-01","(B) Do the other thing due:2021-01-01"]}}], [new TaskCollector]);
    expect(sut.render("{{?Tasks?sort()//}}* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}} \n{{/?Tasks}}")).toBe("* (A) Do the thing => [My Project][project] \n* (B) Do the other thing due:2021-01-01 => [My Project][project] \n* (C) Do the last thing due:2020-01-01 => [My Project][project] \n");
  });

  test('templator can sort by key', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tasks": ["(A) Do the thing","(C) Do the last thing due:2020-01-01","(B) Do the other thing due:2021-01-01"]}}], [new TaskCollector]);
    expect(sut.render("{{?Tasks?sort(due)//}}* {{{key}}} => {{#value}}[{{{title}}}][{{id}}]{{/value}} \n{{/?Tasks}}")).toBe("* (C) Do the last thing due:2020-01-01 => [My Project][project] \n* (B) Do the other thing due:2021-01-01 => [My Project][project] \n* (A) Do the thing => [My Project][project] \n");
  });

  test('templator can create multiple tag links', () => {
    var sut = new Templator([{id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md', matchData:{"Tags": ["#atag", "#btag"]}},
        {id: 'work', wikiname: 'work-tasks', filename: './work-tasks.md', urifilename: 'work-tasks.md', title: 'My Work', fullpath:'', uripath: 'work-tasks.md', matchData:{"Tags": ["#atag"]}}],
        [new TagCollector]);
    expect(sut.render("{{#Tags}}\n* {{key}} : {{#value}}[{{{title}}}][{{id}}] - [[{{urifilename}}]],{{/value}}\n{{/Tags}}")).toBe("* #atag : [My Project][project] - [[project-tasks.md]],[My Work][work] - [[work-tasks.md]],\n* #btag : [My Project][project] - [[project-tasks.md]],\n");
  });

  test('templator accepts escape and query operators', () => {
    var sut = new Templator([
        {id: 'work', wikiname: 'work-tasks', filename: './work-tasks.md', urifilename: 'work-tasks.md', title: 'My - (Other) Work', fullpath:'', uripath: 'work-tasks.md', matchData:{"Contexts": ["@work"]}}],
        [new ContextCollector]);
    expect(sut.enhance("This {{?query//search//}} has an escaped {{`title}}{{/?query}}")).toBe("This {{#query_filter}}{{`query//search//`}} has an escaped {{#markdown_escape}}{{title}}{{/markdown_escape}}{{/query_filter}}");
  });

  test('templator escapes markdown', () => {
    var sut = new Templator([
        {id: 'work', wikiname: 'work-tasks', filename: './work-tasks.md', urifilename: 'work-tasks.md', title: 'My - (Other)side (Work)', fullpath:'', uripath: 'work-tasks.md', matchData:{"Contexts": ["@work"]}}],
        [new ContextCollector]);
    expect(sut.render("{{#Contexts}}\n* {{key}} : {{#value}}[{{{`title}}}][{{id}}] ({{{`title}}}),{{/value}}\n{{/Contexts}}")).toBe("* @work : [My - &lpar;Other&rpar;side &lpar;Work&rpar;][work] (My - &lpar;Other&rpar;side &lpar;Work&rpar;),\n");
  });

  test.skip('templator accepts @time operator', () => {
    var sut = new Templator([], []);
    expect(sut.enhance("{{@Monday}}* Monday\n{{/@Monday}}{{@Tuesday}}* Tuesday\n{{/@Tuesday}}"))
      .toBe("{{#on}}{{`Monday`}}* Monday\n{{/on}}{{#on}}{{`Tuesday`}}* Tuesday\n{{/on}}");
  });

  test.skip('templator can filter by time', () => { /* Need a better design for this */
    var sut = new Templator([], []);
    expect(sut.render("{{@Monday}}* Monday\n{{/@Monday}}{{@Tuesday}}* Tuesday\n{{/@Tuesday}}", new Date(2021, 6, 1) /*Tuesday*/, new Date(2021, 5, 31) /*Monday*/))
      .toBe("* Monday\n");
  });

  test('full template matches reference', () => {
    var sut = new Templator(
      [ {id: 'project', wikiname: 'project-tasks', filename: './project-tasks.md', urifilename: 'project-tasks.md', title: 'My Project', fullpath:'', uripath: 'project-tasks.md',
          matchData:{
            "Tags": ["#atag", "#btag"],
            "Links": ["[work]"],
            "Contexts": ["@work"]}},
        {id: 'work', wikiname: 'work-tasks', filename: './work-tasks.md', urifilename: 'work-tasks.md', title: 'My Work', fullpath:'', uripath: 'work-tasks.md', 
          matchData:{
            "Tags": ["#atag"],
            "Links": ["[Not a link]", "[Orphaned link]"],
            "Tasks": ["(A) My important task"]}}],
        [new TagCollector, new TaskCollector, new WikiCollector, new ContextCollector]);
    expect(sut.render(full_template, new Date("2021-01-01"), new Date("2021-01-01"))).toBe(full_expected);
  });

  describe('Templator generated tests', () => {
    // Dummy Collector for testing
    class DummyCollector extends Collector {
      dataName = 'Dummy';
      extractAll(files: any[]) {
        const map = new Map();
        files.forEach(f => {
          (f.matchData?.Dummy || []).forEach((d: string) => {
            if (!map.has(d)) map.set(d, []);
            map.get(d).push(f);
          });
        });
        return map;
      }
      collect(content: string): string[] {
        // Dummy implementation, just return an empty array
        return [];
      }
      format(references: any[]): string {
        return "Dummy";
      }
    }

    test('should render created and modified dates', () => {
      const sut = new Templator();
      const now = new Date();
      const rendered = sut.render("{{created}} {{modified}}", now, now);
      expect(rendered).toContain(now.toISOString());
    });

    test('should render notes as reference links', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Note 1', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}[{{id}}]: {{{filename}}} ({{title}}){{/notes}}")).toBe("[n1]: ./n1.md (Note 1)");
    });

    test('should render wiki links', () => {
      const notes = [{id: 'n2', wikiname: 'n2', filename: './n2.md', urifilename: 'n2.md', title: 'Note 2', fullpath: '', uripath: 'n2.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}[[{{wikiname}}]]{{/notes}}")).toBe("[[n2]]");
    });

    test('should escape markdown in title', () => {
      const notes = [{id: 'n3', wikiname: 'n3', filename: './n3.md', urifilename: 'n3.md', title: 'Title (with) parens', fullpath: '', uripath: 'n3.md',   matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("Title &lpar;with&rpar; parens");
    });

    test('should filter orphans correctly', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {'Links': ['x']} as {[collector: string]: string[]}},
        {id: 'c', wikiname: 'c', filename: './c.md', urifilename: 'c.md', title: 'C', fullpath: '', uripath: 'c.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      // Note 'b' has orphan links (references non-existent 'x')
      const result = sut.render("{{#Orphans}}{{key}}: {{#value}}{{id}}, {{/value}}{{/Orphans}}");
      expect(result).toContain("b: x");
      expect(result).not.toContain("a:");
      expect(result).not.toContain("c:");
    });

    test('should render references (notes that are referenced)', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {'Links': ['a']} as {[collector: string]: string[]}},
      ];
      const sut = new Templator(notes);
      // Only 'a' is referenced
      expect(sut.render("{{#references}}{{id}},{{/references}}")).toBe("a,");
    });

    test('should support custom collectors and expose their data', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo', 'bar']}},
        {id: 'y', wikiname: 'y', filename: './y.md', urifilename: 'y.md', title: 'Y', fullpath: '', uripath: 'y.md', matchData: {Dummy: ['foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Should expose Dummy as a list of {key, value}
      const result = sut.render("{{#Dummy}}{{key}}:{{#value}}{{id}},{{/value}};{{/Dummy}}");
      // foo: x, y; bar: x;
      expect(result).toContain("foo:x,y,");
      expect(result).toContain("bar:x,");
    });

    test('enhance should convert escape and query operators', () => {
      const sut = new Templator();
      const enhanced = sut.enhance("{{?Dummy//foo//}} and {{{`title}}}");
      expect(enhanced).toContain("{{#query_filter}}{{`Dummy//foo//`}}");
      expect(enhanced).toContain("{{#markdown_escape}}{{{title}}}{{/markdown_escape}}");
    });

    test('should support query_filter for filtering', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo', 'bar']}},
        {id: 'y', wikiname: 'y', filename: './y.md', urifilename: 'y.md', title: 'Y', fullpath: '', uripath: 'y.md', matchData: {Dummy: ['foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Only foo key should match
      const template = "{{?Dummy/foo/}}* {{key}}:{{#value}}{{id}},{{/value}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* foo:x,y,");
      expect(result).not.toContain("bar");
    });

    test('should support query_filter with unknown function', () => {
      const sut = new Templator();
      const template = "{{?Dummy?unknown()/foo/}}{{/?Dummy}}";
      const enhanced = sut.enhance(template);
      expect(enhanced).toContain("{{#query_filter}}{{`Dummy?unknown()/foo/`}}");
      expect(enhanced).toContain("{{/query_filter}}");
      const result = sut.render(template);
      expect(result).toContain("unknown function");
    });

    test('listToNamedTuple returns correct object', () => {
      const sut = new Templator();
      const tuple = ["key", [{id: "id", wikiname: "w", filename: "f", title: "t", fullpath: "", matchData: {}}]];
      expect(sut.listToNamedTuple(tuple as any)).toEqual({key: "key", value: tuple[1]});
    });

    // Edge case tests
    test('should handle empty notes array', () => {
      const sut = new Templator([]);
      expect(sut.render("{{#notes}}{{id}}{{/notes}}")).toBe("");
    });

    test('should handle undefined notes', () => {
      const sut = new Templator(undefined);
      expect(sut.render("{{#notes}}{{id}}{{/notes}}")).toBe("");
    });

    test('should handle undefined collectors', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Note 1', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes, undefined);
      expect(sut.render("{{#notes}}{{id}}{{/notes}}")).toBe("n1");
    });

    test('getOrphans should return empty array when notes is undefined', () => {
      const sut = new Templator(undefined, undefined);
      expect(sut.render("{{#Orphans}}{{key}}{{/Orphans}}")).toBe("");
    });

    test('getOrphans should handle notes with no Links in matchData', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      expect(sut.render("{{#Orphans}}{{key}}{{/Orphans}}")).toBe("");
    });

    test('getOrphans should handle notes with empty Links array', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {'Links': [] as string[]}}
      ];
      const sut = new Templator(notes);
      expect(sut.render("{{#Orphans}}{{key}}{{/Orphans}}")).toBe("");
    });

    test('getOrphans should handle multiple orphans in single note', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {'Links': ['[x]', '[y]', '[z]'] as string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}: {{#value}}{{id}},{{/value}};{{/Orphans}}");
      expect(result).toContain("a:");
      expect(result).toContain("[x]");
      expect(result).toContain("[y]");
      expect(result).toContain("[z]");
    });

    test('getOrphans should handle mixed valid and orphaned links', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {'Links': ['[a]', '[orphan]']}}
      ];
      const sut = new Templator(notes as any);
      const result = sut.render("{{#Orphans}}{{key}}: {{#value}}{{id}},{{/value}};{{/Orphans}}");
      expect(result).toContain("b:");
      expect(result).toContain("[orphan]");
      expect(result).not.toContain("[a]");
    });

    test('getOrphans should use filename when id is undefined', () => {
      const notes = [
        {id: undefined as any, wikiname: 'x', filename: 'file.md', urifilename: 'file.md', title: 'X', fullpath: '', uripath: 'file.md', matchData: {'Links': ['[orphan]'] as string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}};{{/Orphans}}");
      expect(result).toBe("file.md;");
    });

    test('getOrphans should use empty string when id and filename are undefined', () => {
      const notes = [
        {id: undefined as any, wikiname: 'x', filename: undefined as any, urifilename: undefined as any, title: 'X', fullpath: '', uripath: '', matchData: {'Links': ['[orphan]'] as string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}};{{/Orphans}}");
      expect(result).toBe(";");
    });

    test('references should handle notes with Links containing brackets', () => {
      const notes = [
        {id: 'target', wikiname: 'target', filename: './target.md', urifilename: 'target.md', title: 'Target', fullpath: '', uripath: 'target.md', matchData: {}},
        {id: 'source', wikiname: 'source', filename: './source.md', urifilename: 'source.md', title: 'Source', fullpath: '', uripath: 'source.md', matchData: {'Links': ['[target]']}}
      ];
      const sut = new Templator(notes as any);
      const result = sut.render("{{#references}}{{id}},{{/references}}");
      expect(result).toBe("target,");
    });

    test('references should handle empty matchData', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      expect(sut.render("{{#references}}{{id}}{{/references}}")).toBe("");
    });

    test('markdown_escape should handle text with no parentheses', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Simple Title', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("Simple Title");
    });

    test('markdown_escape should handle text with multiple parentheses', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: '(a) (b) (c)', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("&lpar;a&rpar; &lpar;b&rpar; &lpar;c&rpar;");
    });

    test('markdown_escape should handle nested parentheses', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: '(a(b)c)', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("&lpar;a&lpar;b&rpar;c&rpar;");
    });

    test('enhance should handle triple brace escaped syntax', () => {
      const sut = new Templator();
      const enhanced = sut.enhance("{{{`title}}}");
      expect(enhanced).toBe("{{#markdown_escape}}{{{title}}}{{/markdown_escape}}");
    });

    test('enhance should handle double brace escaped syntax', () => {
      const sut = new Templator();
      const enhanced = sut.enhance("{{`title}}");
      expect(enhanced).toBe("{{#markdown_escape}}{{title}}{{/markdown_escape}}");
    });

    test('enhance should handle multiple escape operators in one template', () => {
      const sut = new Templator();
      const enhanced = sut.enhance("{{`title}} and {{{`description}}}");
      expect(enhanced).toBe("{{#markdown_escape}}{{title}}{{/markdown_escape}} and {{#markdown_escape}}{{{description}}}{{/markdown_escape}}");
    });

    test('enhance should handle query operator with empty filter', () => {
      const sut = new Templator();
      const enhanced = sut.enhance("{{?Tags//}}content{{/?Tags}}");
      expect(enhanced).toBe("{{#query_filter}}{{`Tags//`}}content{{/query_filter}}");
    });

    test('query_filter should match all items with empty regex', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo', 'bar']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{?Dummy//}}{{key}},{{/?Dummy}}");
      expect(result).toContain("foo,");
      expect(result).toContain("bar,");
    });

    test('query_filter with sort should handle items without the sort key', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {'Tasks': ['Task without due', 'Task due:2021-01-01'] as string[]}}
      ];
      const sut = new Templator(notes, [new TaskCollector]);
      const result = sut.render("{{?Tasks?sort(due)//}}{{key}};{{/?Tasks}}");
      // Items without 'due:' should sort to end (ZZZZZ)
      expect(result).toContain("Task due:2021-01-01");
      expect(result).toContain("Task without due");
    });

    test('query_filter should handle complex regex patterns', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo123', 'bar456', 'baz']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{?Dummy/\\d+/}}{{key}},{{/?Dummy}}");
      expect(result).toContain("foo123,");
      expect(result).toContain("bar456,");
      expect(result).not.toContain("baz");
    });

    test('render should handle empty template', () => {
      const sut = new Templator();
      expect(sut.render("")).toBe("");
    });

    test('render should handle template with only whitespace', () => {
      const sut = new Templator();
      expect(sut.render("   \n   ")).toBe("   \n   ");
    });

    test('render should properly format dates when provided', () => {
      const sut = new Templator();
      const created = new Date("2020-06-15T10:30:00.000Z");
      const modified = new Date("2021-07-20T15:45:00.000Z");
      const result = sut.render("{{created}} | {{modified}}", created, modified);
      expect(result).toBe("2020-06-15T10:30:00.000Z | 2021-07-20T15:45:00.000Z");
    });

    test('viewProps should contain queryCount initialized to 0', () => {
      const sut = new Templator();
      expect(sut.viewProps.queryCount).toBe(0);
    });

    test('query_filter should increment queryCount for each use', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const initialCount = sut.viewProps.queryCount;
      sut.render("{{?Dummy/foo/}}{{key}}{{/?Dummy}}");
      expect(sut.viewProps.queryCount).toBeGreaterThan(initialCount);
    });

    test('should handle notes with all valid links (no orphans)', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {'Links': ['[a]']}}
      ];
      const sut = new Templator(notes as any);
      expect(sut.render("{{#Orphans}}{{key}}{{/Orphans}}")).toBe("");
    });

    test('should handle collectors extracting data from files', () => {
      const notes = [
        {id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Note 1', fullpath: '', uripath: 'n1.md', matchData: {'Tags': ['#tag1', '#tag2'] as string[]}}
      ];
      const sut = new Templator(notes, [new TagCollector]);
      expect(sut.data.has('Tags')).toBe(true);
      const tagsMap = sut.data.get('Tags');
      expect(tagsMap?.has('#tag1')).toBe(true);
      expect(tagsMap?.has('#tag2')).toBe(true);
    });

    test('listToNamedTuple should handle empty array in value', () => {
      const sut = new Templator();
      const tuple: [string, formatData[]] = ["emptyKey", []];
      const result = sut.listToNamedTuple(tuple);
      expect(result).toEqual({key: "emptyKey", value: []});
    });

    test('should handle case insensitive function name in query_filter', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['a', 'c', 'b']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Using SORT (uppercase)
      const result = sut.render("{{?Dummy?SORT()//}}{{key}},{{/?Dummy}}");
      expect(result).toBe("a,b,c,");
    });

    test('query_filter with sort and args should parse args correctly', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {'Tasks': ['(A) Task pri:1', '(B) Task pri:2', '(C) Task'] as string[]}}
      ];
      const sut = new Templator(notes, [new TaskCollector]);
      const result = sut.render("{{?Tasks?sort(pri)//}}{{key}};{{/?Tasks}}");
      // Items with pri: should come before items without (ZZZZZ)
      const indexPri1 = result.indexOf('pri:1');
      const indexPri2 = result.indexOf('pri:2');
      const indexNoPri = result.indexOf('(C) Task');
      expect(indexPri1).toBeLessThan(indexPri2);
      expect(indexPri2).toBeLessThan(indexNoPri);
    });

    test('orphans value should contain proper formatData structure', () => {
      const notes = [
        {id: 'source', wikiname: 'source', filename: './source.md', urifilename: 'source.md', title: 'Source', fullpath: '', uripath: 'source.md',     matchData: {'Links': ['[missing]'] as string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{#value}}id={{id}},title={{title}},filename={{filename}};{{/value}}{{/Orphans}}");
      expect(result).toContain("id=[missing]");
      expect(result).toContain("title=[missing]");
      expect(result).toContain("filename=[missing]");
    });

    test('orphans value bag should contain reference to source note', () => {
      const notes = [
        {id: 'source', wikiname: 'source', filename: './source.md', urifilename: 'source.md', title: 'Source', fullpath: '', uripath: 'source.md', matchData: {'Links': ['[missing]'] as string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{#value}}{{#bag}}{{id}},{{/bag}}{{/value}}{{/Orphans}}");
      expect(result).toContain("source,");
    });
  });
  describe('Templator regex error handling in query_filter', () => {
    test('should handle invalid regex pattern with unclosed bracket', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Invalid regex with unclosed bracket
      const template = "{{?Tags/[foo/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("error in filter:");
      expect(result).toContain("Unterminated character class");
    });

    test('should handle invalid regex pattern with unclosed parenthesis', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Invalid regex with unclosed parenthesis
      const template = "{{?Tags/(foo/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("error in filter:");
      expect(result).toContain("Unterminated group");
    });

    test('should handle invalid regex pattern with invalid escape sequence', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Invalid regex with bad escape at end
      const template = "{{?Tags/foo\\/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("error in filter:");
    });

    test('should handle invalid regex pattern with invalid quantifier', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Invalid regex with quantifier without target
      const template = "{{?Tags/*foo/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("error in filter:");
      expect(result).toContain("Nothing to repeat");
    });

    test('should handle valid complex regex pattern', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar', '#foobar']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Valid complex regex - should match #foo and #foobar but not #bar
      const template = "{{?Tags/foo/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("* #foo");
      expect(result).toContain("* #foobar");
      expect(result).not.toContain("* #bar");
    });

    test('should handle empty filter string as valid regex', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Empty filter matches everything
      const template = "{{?Tags//}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("* #foo");
      expect(result).toContain("* #bar");
    });

    test('should handle regex with special characters properly escaped', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo.bar', '#foo-bar']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Match literal dot
      const template = "{{?Tags/\\.bar/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("* #foo.bar");
      expect(result).not.toContain("* #foo-bar");
    });

    test('should handle regex error with sorting function', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Invalid regex with sorting should still show error
      const template = "{{?Tags?sort()/[invalid/}}* {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("error in filter:");
    });

    test('should handle valid regex with sorting function', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#zebra', '#apple', '#banana']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Valid regex with sorting
      const template = "{{?Tags?sort()//}}{{key}},{{/?Tags}}";
      const result = sut.render(template);
      // Should be sorted alphabetically and all included (empty filter)
      expect(result).toBe("#apple,#banana,#zebra,");
    });
  });

  describe('Templator edge cases and boundary conditions', () => {
    test('should handle notes with no matchData', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}{{/Orphans}}");
      expect(result).toBe("");
    });

    test('should handle empty notes array', () => {
      const sut = new Templator([]);
      const result = sut.render("{{#notes}}{{id}}{{/notes}}");
      expect(result).toBe("");
    });

    test('should handle undefined notes', () => {
      const sut = new Templator(undefined);
      const result = sut.render("{{#notes}}{{id}}{{/notes}}");
      expect(result).toBe("");
    });

    test('should handle notes with undefined id', () => {
      const notes = [
        {id: undefined as any, wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#notes}}[{{id}}]{{/notes}}");
      expect(result).toBe("[]");
    });

    test('should handle orphans with no filename', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: undefined as any, urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {Links: ['[missing]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}:{{#value}}{{id}},{{/value}};{{/Orphans}}");
      expect(result).toContain("b:[missing]");
    });

    test('should handle multiple orphaned links in single note', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {Links: ['[x]', '[y]', '[z]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}:{{#value}}{{id}},{{/value}};{{/Orphans}}");
      expect(result).toBe("b:[x],[y],[z],;")
    });

    test('should handle mix of existing and orphaned links', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {Links: ['[a]', '[missing]', '[a]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}:{{#value}}{{id}},{{/value}};{{/Orphans}}");
      // Only [missing] should be in orphans
      expect(result).toBe("b:[missing],;");
    });

    test('should handle references when no notes link to anything', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#references}}{{id}},{{/references}}");
      expect(result).toBe("");
    });

    test('should handle note that references itself', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {Links: ['a']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#references}}{{id}},{{/references}}");
      expect(result).toBe("a,");
    });

    test('should handle sorting with empty collection', () => {
      const sut = new Templator([], [new TagCollector]);
      const template = "{{?Tags?sort()//}}{{key}},{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toBe("");
    });

    test('should handle sorting by non-existent key', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar']} as {[collector: string]: string[]}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // Sort by 'missing' key that doesn't exist - should default to 'ZZZZZ'
      const template = "{{?Tags?sort(missing)//}}{{key}},{{/?Tags}}";
      const result = sut.render(template);
      // Both should have same sort value (ZZZZZ) so original order preserved
      expect(result).toBe("#foo,#bar,");
    });

    test('should handle multiple consecutive filters', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo', '#bar', '#baz']} as {[collector: string]: string[]}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      // First filter for 'b', then another template
      const template = "{{?Tags/b/}}{{key}},{{/?Tags}}{{?Tags/foo/}}{{key}},{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toContain("#bar,#baz,");
      expect(result).toContain("#foo,");
    });

    test('should preserve created and modified dates across multiple renders', () => {
      const sut = new Templator();
      const created = new Date('2020-01-01');
      const modified = new Date('2021-01-01');
      const result1 = sut.render("{{created}}", created, modified);
      const result2 = sut.render("{{modified}}", created, modified);
      expect(result1).toBe(created.toISOString());
      expect(result2).toBe(modified.toISOString());
    });

    test('should handle template with no mustache tags', () => {
      const sut = new Templator();
      const template = "Just plain text with no tags";
      const result = sut.render(template);
      expect(result).toBe("Just plain text with no tags");
    });

    test('should handle enhance with no special operators', () => {
      const sut = new Templator();
      const template = "{{#notes}}{{title}}{{/notes}}";
      const result = sut.enhance(template);
      expect(result).toBe("{{#notes}}{{title}}{{/notes}}");
    });

    test('should handle note with empty Links array', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {Links: []}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}{{/Orphans}}");
      expect(result).toBe("");
    });

    test('should handle complex nested template structure', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#important']}}
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      const template = "{{?Tags/important/}}Found: {{key}}{{/?Tags}}";
      const result = sut.render(template);
      expect(result).toBe("Found: #important");
    });

    // Tests for the regex fix: [^]* -> [\s\S]*
    test('query_filter should handle multiline filter patterns', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo\nbar', 'baz']}},
        {id: 'y', wikiname: 'y', filename: './y.md', urifilename: 'y.md', title: 'Y', fullpath: '', uripath: 'y.md', matchData: {Dummy: ['single']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Test that multiline content in filter patterns works correctly
      const template = "{{?Dummy/foo[\\s\\S]*bar/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      // Should match the multiline "foo\nbar" entry
      expect(result).toContain("* foo\nbar");
      expect(result).not.toContain("* baz");
      expect(result).not.toContain("* single");
    });

    test('query_filter should handle complex regex patterns with special characters', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {Dummy: ['test-123', 'test.456', 'test_789']}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Test pattern with hyphens and dots
      const template = "{{?Dummy/test[-.]\\d+/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* test-123");
      expect(result).toContain("* test.456");
      expect(result).not.toContain("* test_789");
    });

    test('query_filter should handle empty filter patterns', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo', 'bar']} as {[collector: string]: string[]}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Empty filter should match everything
      const template = "{{?Dummy//}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* foo");
      expect(result).toContain("* bar");
    });

    test('query_filter should handle filters with newlines and special chars', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['line1\nline2', 'single']} as {[collector: string]: string[]}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Match patterns that span multiple lines
      const template = "{{?Dummy/line1[\\s\\S]*line2/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* line1\nline2");
      expect(result).not.toContain("* single");
    });

    // Edge case tests
    test('should handle empty notes array', () => {
      const sut = new Templator([]);
      expect(sut.render("{{#notes}}{{id}}{{/notes}}")).toBe("");
    });

    test('should handle undefined notes', () => {
      const sut = new Templator(undefined);
      expect(sut.render("{{#notes}}{{id}}{{/notes}}")).toBe("");
    });

    test('should handle notes with missing optional fields', () => {
      const notes = [
        {id: 'x', wikiname: '', filename: undefined as any, urifilename: '', title: '', fullpath: '', uripath: '', matchData: {}},
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#notes}}[{{id}}]{{/notes}}");
      expect(result).toBe("[x]");
    });

    test('should handle collectors with no matching data', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{#Dummy}}{{key}}{{/Dummy}}");
      expect(result).toBe("");
    });

    test('should handle multiple different collectors', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#tag1'], Contexts: ['@work']}},
      ];
      const collector1 = new TagCollector();
      const collector2 = new ContextCollector();
      const sut = new Templator(notes, [collector1, collector2]);
      // Should handle multiple different collectors
      const resultTags = sut.render("{{#Tags}}{{key}}{{/Tags}}");
      const resultContexts = sut.render("{{#Contexts}}{{key}}{{/Contexts}}");
      expect(resultTags).toContain("#tag1");
      expect(resultContexts).toContain("@work");
    });

    test('should escape markdown special characters correctly', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'Title (with) (multiple) (parens)', fullpath: '', uripath: 'x.md', matchData: {}},
      ];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("Title &lpar;with&rpar; &lpar;multiple&rpar; &lpar;parens&rpar;");
    });

    test('should URL encode special characters correctly', () => {
      const filename = 'A Filename with spaces and \\ special @ characters.md'
      const notes = [
        {id: 'x', wikiname: 'x', filename: filename, urifilename: encodeURIComponent(filename), title: 'Title with parens', fullpath: `.${path.sep}${filename}`, uripath: `.${path.sep}${encodeURIComponent(filename)}`, matchData: {}},
      ];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{urifilename}}}{{/notes}}")).toBe("A%20Filename%20with%20spaces%20and%20%5C%20special%20%40%20characters.md");
    });

    test('should handle orphans with no links', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {}},
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}{{/Orphans}}");
      expect(result).toBe("");
    });

    test('should handle references with circular links', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {'Links': ['b']} as {[collector: string]: string[]}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {'Links': ['a']} as {[collector: string]: string[]}},
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#references}}{{id}},{{/references}}");
      // References are notes that are linked TO by other notes
      // a links to b, so b should be in references
      // b links to a, so a should be in references
      // Both are referenced, so both should appear
      expect(result).toContain("a,");
      expect(result).toContain("b,");
    });

    test('should handle sort with empty args', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['zebra', 'alpha', 'beta']}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{?Dummy?sort()//}}* {{key}}\n{{/?Dummy}}");
      // Should sort alphabetically
      expect(result.indexOf("alpha")).toBeLessThan(result.indexOf("beta"));
      expect(result.indexOf("beta")).toBeLessThan(result.indexOf("zebra"));
    });

    test('should handle sort with non-existent key', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['item:value', 'other']}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{?Dummy?sort(nonexistent)//}}* {{key}}\n{{/?Dummy}}");
      // Items without the key should be sorted to end (ZZZZZ)
      expect(result).toBeTruthy();
    });

    test('should handle nested template syntax', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#tag1']}},
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      const template = "{{#Tags}}{{key}}: {{#value}}{{id}}{{/value}}{{/Tags}}";
      const result = sut.render(template);
      expect(result).toContain("#tag1");
      expect(result).toContain("x");
    });

    test('should handle created and modified dates with specific values', () => {
      const sut = new Templator([]);
      const created = new Date('2020-01-01T00:00:00.000Z');
      const modified = new Date('2021-01-01T00:00:00.000Z');
      const result = sut.render("{{created}}|{{modified}}", created, modified);
      expect(result).toBe("2020-01-01T00:00:00.000Z|2021-01-01T00:00:00.000Z");
    });

    test('should handle undefined created and modified dates', () => {
      const sut = new Templator([]);
      const beforeTime = new Date().getTime();
      const result = sut.render("{{created}}|{{modified}}");
      const afterTime = new Date().getTime();
      // Should use current time when undefined
      expect(result).toContain("T");
      expect(result).toContain("Z");
      const parts = result.split("|");
      expect(parts.length).toBe(2);
      const createdTime = new Date(parts[0]).getTime();
      expect(createdTime).toBeGreaterThanOrEqual(beforeTime);
      expect(createdTime).toBeLessThanOrEqual(afterTime);
    });

    test('should handle filter with regex metacharacters', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['(A)', '[B]', '{C}']}},
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const template = "{{?Dummy/\\(A\\)/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* (A)");
      expect(result).not.toContain("* [B]");
      expect(result).not.toContain("* {C}");
    });

    test('should handle enhance with multiple operators in one template', () => {
      const sut = new Templator([]);
      const template = "{{?Tags//}} {{{`title}}} {{/?Tags}} {{?Tasks//}} {{`name}} {{/?Tasks}}";
      const enhanced = sut.enhance(template);
      // Should convert all operators
      expect(enhanced).toContain("{{#query_filter}}");
      expect(enhanced).toContain("{{#markdown_escape}}");
      // Count occurrences
      const queryCount = (enhanced.match(/{{#query_filter}}/g) || []).length;
      const escapeCount = (enhanced.match(/{{#markdown_escape}}/g) || []).length;
      expect(queryCount).toBe(2);
      expect(escapeCount).toBe(2);
    });

    test('should handle getOrphans with mixed reference patterns', () => {
      const notes = [
        {id: 'real', wikiname: 'real', filename: './real.md', urifilename: 'real.md', title: 'Real', fullpath: '', uripath: 'real.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'linker', wikiname: 'linker', filename: './linker.md', urifilename: 'linker.md', title: 'Linker', fullpath: '', uripath: 'linker.md', matchData: {'Links': ['[real]', '[missing]', '[another-missing]']} as {[collector: string]: string[]}},
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}}: {{#value}}{{id}},{{/value}};{{/Orphans}}");
      // Should list orphaned references
      expect(result).toContain("linker:");
      expect(result).toContain("[missing]");
      expect(result).toContain("[another-missing]");
      expect(result).not.toContain("[real]");
    });

    test('should handle listToNamedTuple with empty array', () => {
      const sut = new Templator();
      const tuple = ["key", []];
      expect(sut.listToNamedTuple(tuple as any)).toEqual({key: "key", value: []});
    });

    test('should handle collector data extraction with duplicate entries', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {Tags: ['#duplicate', '#unique']}},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {Tags: ['#duplicate']}},
      ];
      const collector = new TagCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{#Tags}}{{key}}: {{#value}}{{id}},{{/value}}\n{{/Tags}}");
      // #duplicate should list both files
      expect(result).toContain("#duplicate: a,b,");
      expect(result).toContain("#unique: a,");
    });

    test('query_filter should handle malformed query pattern missing filter section', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Malformed pattern - enhance will still try to process it
      const template = "{{?Dummy}}content{{/?Dummy}}";
      const enhanced = sut.enhance(template);
      // Enhance converts {{?...}} to query_filter even if malformed
      expect(enhanced).toContain("{{#query_filter}}");
    });

    test('query_filter should handle sort and filter together with no matches', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['apple', 'banana', 'cherry']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Sort but filter out everything
      const template = "{{?Dummy?sort()/zebra/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      // Should return empty since no items match 'zebra'
      expect(result).toBe("");
    });

    test('query_filter should handle multiple sort operations in single template', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {
          Tags: ['#zebra', '#apple', '#banana'],
          Contexts: ['@work', '@home', '@school']
        }}
      ];
      const sut = new Templator(notes, [new TagCollector(), new ContextCollector()]);
      const template = "{{?Tags?sort()//}}{{key}},{{/?Tags}} | {{?Contexts?sort()//}}{{key}},{{/?Contexts}}";
      const result = sut.render(template);
      // Both should be sorted independently
      expect(result).toContain("#apple,#banana,#zebra,");
      expect(result).toContain("@home,@school,@work,");
    });

    test('should handle viewProps being modified between renders', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {}}
      ];
      const sut = new Templator(notes);
      const created1 = new Date('2020-01-01');
      const modified1 = new Date('2020-06-01');
      const result1 = sut.render("{{created}}", created1, modified1);

      const created2 = new Date('2021-01-01');
      const modified2 = new Date('2021-06-01');
      const result2 = sut.render("{{created}}", created2, modified2);

      // Each render should use the dates passed to it
      expect(result1).toBe(created1.toISOString());
      expect(result2).toBe(created2.toISOString());
    });

    test('should handle orphans with fullpath undefined', () => {
      const notes = [
        {id: 'source', wikiname: 'source', filename: './source.md', urifilename: 'source.md', title: 'Source', fullpath: '', uripath: 'source.md', matchData: {'Links': ['[missing]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{#value}}fullpath={{fullpath}};{{/value}}{{/Orphans}}");
      // fullpath should be undefined in orphan formatData
      expect(result).toContain("fullpath=;");
    });

    test('should handle data extraction when collector returns empty map', () => {
      class EmptyCollector extends Collector {
        dataName = 'Empty';
        extractAll(files: any[]) {
          return new Map();
        }
        collect(content: string): string[] {
          return [];
        }
        format(references: any[]): string {
          return "Empty";
        }
      }

      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {}}
      ];
      const collector = new EmptyCollector();
      const sut = new Templator(notes, [collector]);

      expect(sut.data.has('Empty')).toBe(true);
      expect(sut.data.get('Empty')?.size).toBe(0);
      const result = sut.render("{{#Empty}}{{key}}{{/Empty}}");
      expect(result).toBe("");
    });

    test('should handle complex filter pattern with lookahead', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo123', 'bar123', 'baz']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Positive lookahead pattern
      const template = "{{?Dummy/\\w+(?=123)/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* foo123");
      expect(result).toContain("* bar123");
      expect(result).not.toContain("* baz");
    });

    test('should handle query_filter with whitespace in args', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {
          Tasks: ['Task key: value', 'Another key: other', 'No key']
        }}
      ];
      const sut = new Templator(notes, [new TaskCollector()]);
      // Args with spaces
      const template = "{{?Tasks?sort(key)//}}{{key}};{{/?Tasks}}";
      const result = sut.render(template);
      // Should handle 'key:' as sort argument
      expect(result).toContain("Task key: value");
    });

    test('should handle references when note ids contain special characters', () => {
      const notes = [
        {id: 'note-with-dashes', wikiname: 'note-with-dashes', filename: './note.md', urifilename: 'note.md', title: 'Note', fullpath: '', uripath: 'note.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'linker', wikiname: 'linker', filename: './linker.md', urifilename: 'linker.md', title: 'Linker', fullpath: '', uripath: 'linker.md', matchData: {'Links': ['note-with-dashes']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#references}}[{{id}}]{{/references}}");
      expect(result).toBe("[note-with-dashes]");
    });

    test('should handle orphans when note id contains brackets', () => {
      const notes = [
        {id: 'note[1]', wikiname: 'note1', filename: './note1.md', urifilename: 'note1.md', title: 'Note 1', fullpath: '', uripath: 'note1.md', matchData: {'Links': ['[missing]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#Orphans}}{{key}};{{/Orphans}}");
      expect(result).toContain("note[1]");
    });

    test('should handle multiple collectors storing data independently', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Tags: ['#foo'], Contexts: ['@bar']}}
      ];

      const sut = new Templator(notes, [new TagCollector(), new ContextCollector()]);
      // Both collectors should store their data independently
      expect(sut.data.has('Tags')).toBe(true);
      expect(sut.data.has('Contexts')).toBe(true);
      expect(sut.data.get('Tags')?.has('#foo')).toBe(true);
      expect(sut.data.get('Contexts')?.has('@bar')).toBe(true);
    });

    test('should handle enhance with adjacent operators', () => {
      const sut = new Templator();
      const template = "{{`title}}{{{`description}}}";
      const enhanced = sut.enhance(template);
      // Both should be wrapped in markdown_escape
      expect(enhanced).toContain("{{#markdown_escape}}{{title}}{{/markdown_escape}}");
      expect(enhanced).toContain("{{#markdown_escape}}{{{description}}}{{/markdown_escape}}");
    });

    test('should handle render with many notes for stress testing', () => {
      const notes = Array.from({length: 100}, (_, i) => ({
        id: `note${i}`,
        wikiname: `note${i}`,
        filename: `./note${i}.md`,
        urifilename: `note${i}.md`,
        title: `Note ${i}`,
        fullpath: '',
        uripath: `note${i}.md`,
        matchData: {}
      }));
      const sut = new Templator(notes);
      const template = "{{#notes}}[{{id}}]{{/notes}}";
      const result = sut.render(template);
      // Should render all 100 notes
      expect(result).toContain("[note0]");
      expect(result).toContain("[note50]");
      expect(result).toContain("[note99]");
    });

    test('should handle query_filter with case-sensitive regex', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['FOO', 'foo', 'Foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Case-sensitive match - regex tests against rendered output including "* "
      const template = "{{?Dummy/\\* foo/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* foo");
      expect(result).not.toContain("* FOO");
      expect(result).not.toContain("* Foo");
    });

    test('should handle orphans bag property contains full note object', () => {
      const notes = [
        {id: 'source', wikiname: 'source', filename: './source.md', urifilename: 'source.md', title: 'Source Note', fullpath: '/path', uripath: 'source.md', matchData: {'Links': ['[missing]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      // The bag should contain references to the source notes
      const result = sut.render("{{#Orphans}}{{#value}}{{#bag}}{{title}},{{/bag}}{{/value}}{{/Orphans}}");
      expect(result).toContain("Source Note");
    });

    test('should handle collector with null or undefined entries in matchData', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo', null as any, undefined as any, 'bar']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const result = sut.render("{{#Dummy}}{{key}},{{/Dummy}}");
      // Should handle null/undefined gracefully
      expect(result).toBeTruthy();
    });

    test('should handle markdown_escape with empty string', () => {
      const notes = [{id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: '', fullpath: '', uripath: 'n1.md', matchData: {}}];
      const sut = new Templator(notes);
      expect(sut.render("{{#notes}}{{{`title}}}{{/notes}}")).toBe("");
    });

    test('should handle query_filter regex with anchors', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['start_middle_end', 'start_only', 'end_only']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      // Match strings containing 'start' - regex tests against rendered output
      const template = "{{?Dummy/start/}}* {{key}}{{/?Dummy}}";
      const result = sut.render(template);
      expect(result).toContain("* start_middle_end");
      expect(result).toContain("* start_only");
      expect(result).not.toContain("* end_only");
    });

    test('should handle sort with numeric-like keys', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['item:10', 'item:2', 'item:1', 'item:20']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);
      const template = "{{?Dummy?sort(item)//}}{{key}},{{/?Dummy}}";
      const result = sut.render(template);
      // Should sort as strings, so: "1" < "10" < "2" < "20"
      const idx1 = result.indexOf('item:1,');
      const idx10 = result.indexOf('item:10,');
      const idx2 = result.indexOf('item:2,');
      const idx20 = result.indexOf('item:20,');
      expect(idx1).toBeLessThan(idx10);
      expect(idx10).toBeLessThan(idx2);
      expect(idx2).toBeLessThan(idx20);
    });

    test('should handle references with brackets in different formats', () => {
      const notes = [
        {id: 'target', wikiname: 'target', filename: './target.md', urifilename: 'target.md', title: 'Target', fullpath: '', uripath: 'target.md', matchData: {} as {[collector: string]: string[]}},
        {id: 'source1', wikiname: 'source1', filename: './source1.md', urifilename: 'source1.md', title: 'Source 1', fullpath: '', uripath: 'source1.md', matchData: {'Links': ['target']} as {[collector: string]: string[]}},
        {id: 'source2', wikiname: 'source2', filename: './source2.md', urifilename: 'source2.md', title: 'Source 2', fullpath: '', uripath: 'source2.md', matchData: {'Links': ['[target]']} as {[collector: string]: string[]}}
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{#references}}{{id}},{{/references}}");
      // Should include target (both formats reference it after bracket removal)
      expect(result).toBe("target,");
    });

    test('should handle queryCount across multiple renders', () => {
      const notes = [
        {id: 'x', wikiname: 'x', filename: './x.md', urifilename: 'x.md', title: 'X', fullpath: '', uripath: 'x.md', matchData: {Dummy: ['foo']}}
      ];
      const collector = new DummyCollector();
      const sut = new Templator(notes, [collector]);

      const initialCount = sut.viewProps.queryCount;
      sut.render("{{?Dummy/foo/}}{{key}}{{/?Dummy}}");
      const countAfterFirst = sut.viewProps.queryCount;
      sut.render("{{?Dummy/foo/}}{{key}}{{/?Dummy}}");
      const countAfterSecond = sut.viewProps.queryCount;

      // queryCount should increase with each query
      expect(countAfterFirst).toBeGreaterThan(initialCount);
      expect(countAfterSecond).toBeGreaterThan(countAfterFirst);
    });

    test('should handle template with mustache comments', () => {
      const sut = new Templator([]);
      const template = "{{! This is a comment }}{{created}}";
      const created = new Date('2020-01-01');
      const result = sut.render(template, created);
      // Comment should be ignored, date should render
      expect(result).toContain("2020-01-01");
      expect(result).not.toContain("This is a comment");
    });

    test('should handle deeply nested data structure in collectors', () => {
      const notes = [
        {id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: {
          Tags: ['#level1'],
          Contexts: ['@context1']
        }},
        {id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: {
          Tags: ['#level1', '#level2'],
          Contexts: ['@context1', '@context2']
        }}
      ];
      const sut = new Templator(notes, [new TagCollector(), new ContextCollector()]);
      const template = "{{#Tags}}{{key}}: {{#value}}{{title}}|{{/value}}; {{/Tags}}";
      const result = sut.render(template);
      expect(result).toContain("#level1: A|B|");
      expect(result).toContain("#level2: B|");
    });

    test('should handle integration scenario with all collectors and filters', () => {
      const notes = [
        {id: 'project', wikiname: 'project', filename: './project.md', urifilename: 'project.md', title: 'Project', fullpath: '', uripath: 'project.md',
          matchData: {
            'Tags': ['#important', '#work'],
            'Contexts': ['@office'],
            'Tasks': ['(A) Complete task due:2021-01-01'],
            'Links': ['[reference]']
          } as {[collector: string]: string[]}
        },
        {id: 'notes', wikiname: 'notes', filename: './notes.md', urifilename: 'notes.md', title: 'Notes', fullpath: '', uripath: 'notes.md',
          matchData: {
            'Tags': ['#important'],
            'Links': ['[project]']
          } as {[collector: string]: string[]}
        }
      ];
      const sut = new Templator(notes, [new TagCollector(), new ContextCollector(), new TaskCollector()]);

      // Test filter, sort, and multiple collectors together
      const template = `
        {{?Tags?sort()/important/}}Tag: {{key}}
        {{/?Tags}}
        {{#Contexts}}Context: {{key}}
        {{/Contexts}}
        {{?Tasks?sort(due)//}}Task: {{key}}
        {{/?Tasks}}
      `;
      const result = sut.render(template);

      expect(result).toContain("Tag: #important");
      expect(result).toContain("Context: @office");
      expect(result).toContain("Task: (A) Complete task due:2021-01-01");
      expect(result).not.toContain("#work"); // Filtered out
    });
  });

  describe('Templator set operator and deduplication query functions', () => {
    test('should support % set operator syntax on collector lists', () => {
      const notes = [
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#work', '#urgent'] } },
        { id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: { Tags: ['#work'] } },
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      const result = sut.render("{{%Tags}}* {{key}}\n{{/%Tags}}");
      expect(result).toContain("* #work");
      expect(result).toContain("* #urgent");
      const countWork = (result.match(/\* #work/g) || []).length;
      expect(countWork).toBe(1);
    });

    test('should support % set operator syntax with regex filter', () => {
      const notes = [
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#work', '#personal'] } },
        { id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: { Tags: ['#work'] } },
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      const result = sut.render("{{%Tags/work/}}* {{key}}\n{{/%Tags}}");
      expect(result).toContain("* #work");
      expect(result).not.toContain("#personal");
    });

    test('should support ?set() query function', () => {
      const notes = [
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#tag1', '#tag1'] } },
        { id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: { Tags: ['#tag1', '#tag2'] } }
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      const result = sut.render("{{?Tags?set()//}}* {{key}}\n{{/?Tags}}");
      expect(result).toContain("* #tag1");
      expect(result).toContain("* #tag2");
      const countTag1 = (result.match(/\* #tag1/g) || []).length;
      expect(countTag1).toBe(1);
    });

    test('should support ?distinct() as a set alias', () => {
      const notes = [
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#work', '#work', '#urgent'] } },
        { id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: { Tags: ['#work'] } },
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      const result = sut.render("{{?Tags?distinct()//}}{{key}}:{{#value}}{{id}},{{/value}};{{/?Tags}}");
      expect(result).toBe('#work:a,b,;#urgent:a,;');
    });


    test('should deduplicate nested value arrays inside collector objects', () => {
      const notes = [
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'Note A', fullpath: '', uripath: 'a.md', matchData: { Links: ['[target]'] } },
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'Note A', fullpath: '', uripath: 'a.md', matchData: { Links: ['[target]'] } }
      ];
      const sut = new Templator(notes, [new WikiCollector()]);
      const result = sut.render("{{?Links?set()//}}{{#value}}{{id}},{{/value}}{{/?Links}}");
      expect(result).toBe("a,");
    });

    test('should support chaining ?sort() and ?set()', () => {
      const notes = [
        { id: 'z', wikiname: 'z', filename: './z.md', urifilename: 'z.md', title: 'Z', fullpath: '', uripath: 'z.md', matchData: { Tags: ['#zebra'] } },
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#apple'] } },
        { id: 'a2', wikiname: 'a2', filename: './a2.md', urifilename: 'a2.md', title: 'A2', fullpath: '', uripath: 'a2.md', matchData: { Tags: ['#apple'] } },
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      const result = sut.render("{{?Tags?sort()?set()//}}{{key}},{{/?Tags}}");
      expect(result).toBe("#apple,#zebra,");
    });

    test('should support deduplication on objects with id/filename (notes list)', () => {
      const notes = [
        { id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Note 1', fullpath: '', uripath: 'n1.md', matchData: {} },
        { id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Note 1 Duplicate', fullpath: '', uripath: 'n1.md', matchData: {} },
        { id: 'n2', wikiname: 'n2', filename: './n2.md', urifilename: 'n2.md', title: 'Note 2', fullpath: '', uripath: 'n2.md', matchData: {} },
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{?notes?set()//}}[{{id}}]{{/?notes}}");
      expect(result).toBe("[n1][n2]");
    });

    test('should support argument-based deduplication with ?set(args)', () => {
      const notes = [
        { id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'SameTitle', fullpath: '', uripath: 'n1.md', matchData: {} },
        { id: 'n2', wikiname: 'n2', filename: './n2.md', urifilename: 'n2.md', title: 'SameTitle', fullpath: '', uripath: 'n2.md', matchData: {} },
        { id: 'n3', wikiname: 'n3', filename: './n3.md', urifilename: 'n3.md', title: 'OtherTitle', fullpath: '', uripath: 'n3.md', matchData: {} },
      ];
      const sut = new Templator(notes);
      const result = sut.render("{{?notes?set(title)//}}[{{title}}]{{/?notes}}");
      expect(result).toBe("[SameTitle][OtherTitle]");
    });
  });

  describe('Templator security checks on prototype property access', () => {
    test('should block accessing sensitive prototype tags in query_filter', () => {
      const sut = new Templator();
      expect(sut.render("{{?__proto__//}}content{{/?__proto__}}")).toBe("{{`invalid tag: __proto__`}}");
      expect(sut.render("{{?constructor//}}content{{/?constructor}}")).toBe("{{`invalid tag: constructor`}}");
      expect(sut.render("{{?prototype//}}content{{/?prototype}}")).toBe("{{`invalid tag: prototype`}}");
      expect(sut.render("{{?toString//}}content{{/?toString}}")).toBe("{{`invalid tag: toString`}}");
      expect(sut.render("{{?valueOf//}}content{{/?valueOf}}")).toBe("{{`invalid tag: valueOf`}}");
      expect(sut.render("{{?hasOwnProperty//}}content{{/?hasOwnProperty}}")).toBe("{{`invalid tag: hasOwnProperty`}}");
    });

    test.each(['', '?sort()', '?set()'])('should reject non-own query tags with %s', (transform: string) => {
      const sut = new Templator();
      let reads = 0;
      const prototype = Object.create(Object.getPrototypeOf(sut.viewProps), {
        inherited: { get() { reads++; return [{ key: 'inherited value' }]; } }
      });
      Object.setPrototypeOf(sut.viewProps, prototype);

      for (const tag of ['inherited', 'missing']) {
        expect(sut.render(`{{?${tag}${transform}//}}{{key}}{{/?${tag}}}`))
          .toBe(`{{\`invalid tag: ${tag}\`}}`);
      }
      expect(reads).toBe(0);
      expect(sut.viewProps.queryCount).toBe(0);
    });

    test.each(['', '?sort()', '?set()'])('should preserve own query tags with %s', (transform: string) => {
      const sut = new Templator();
      Object.defineProperty(sut.viewProps, 'custom', { value: [{ key: 'own value' }] });

      expect(sut.render(`{{?custom${transform}//}}{{key}}{{/?custom}}`)).toBe('own value');
    });

    test('should ignore sensitive prototype keys in sort args', () => {
      const notes = [
        { id: 'b', wikiname: 'b', filename: './b.md', urifilename: 'b.md', title: 'B', fullpath: '', uripath: 'b.md', matchData: { Tags: ['#b'] } },
        { id: 'a', wikiname: 'a', filename: './a.md', urifilename: 'a.md', title: 'A', fullpath: '', uripath: 'a.md', matchData: { Tags: ['#a'] } }
      ];
      const sut = new Templator(notes, [new TagCollector()]);
      // Sorting by __proto__ should be safely ignored and default comparison applied
      const result = sut.render("{{?Tags?sort(__proto__)//}}{{key}},{{/?Tags}}");
      expect(result).toBe("#a,#b,");
      const resultToString = sut.render("{{?Tags?sort(toString)//}}{{key}},{{/?Tags}}");
      expect(resultToString).toBe("#a,#b,");
    });

    test('should ignore sensitive prototype keys in set args', () => {
      const notes = [
        { id: 'n1', wikiname: 'n1', filename: './n1.md', urifilename: 'n1.md', title: 'Title1', fullpath: '', uripath: 'n1.md', matchData: {} },
        { id: 'n2', wikiname: 'n2', filename: './n2.md', urifilename: 'n2.md', title: 'Title2', fullpath: '', uripath: 'n2.md', matchData: {} }
      ];
      const sut = new Templator(notes);
      // set(__proto__) should safely fall back to default item key without throwing or prototype pollution
      const result = sut.render("{{?notes?set(__proto__)//}}[{{id}}]{{/?notes}}");
      expect(result).toBe("[n1][n2]");
      const resultValueOf = sut.render("{{?notes?set(valueOf)//}}[{{id}}]{{/?notes}}");
      expect(resultValueOf).toBe("[n1][n2]");
    });
  });

  describe('Templator WikiCollector backlinks metadata rendering', () => {
    test('renders inline Markdown links from backlinks without a References section', () => {
      const notes = [
        {
          id: '20260101',
          wikiname: '20260101-target',
          filename: '20260101-target.md',
          urifilename: '20260101-target.md',
          title: 'Target (Main)',
          fullpath: 'notes/20260101-target.md',
          uripath: 'notes/20260101-target.md',
          matchData: { Links: [] },
        },
        {
          id: '20260102',
          wikiname: '20260102-source note',
          filename: '20260102-source note.md',
          urifilename: '20260102-source%20note.md',
          title: 'Source (First)',
          fullpath: 'notes/20260102-source note.md',
          uripath: 'notes/20260102-source%20note.md',
          matchData: { Links: ['[20260101]', '[20260101]'] },
        },
        {
          id: '20260103',
          wikiname: '20260103-second',
          filename: '20260103-second.md',
          urifilename: '20260103-second.md',
          title: 'Second Source',
          fullpath: 'sub/20260103-second.md',
          uripath: 'sub/20260103-second.md',
          matchData: { Links: ['[20260101]'] },
        },
      ];
      const sut = new Templator(notes, [new WikiCollector()]);
      const template = [
        '{{#Links}}{{#value}}',
        '- [{{{`title}}}]({{{fullpath}}}):',
        '  - {{#backlinks}}[{{{`title}}}]({{{fullpath}}}), {{/backlinks}}{{^backlinks}}No backlinks{{/backlinks}}',
        '{{/value}}{{/Links}}',
      ].join('\n');

      const rendered = sut.render(template);
      expect(rendered).toBe([
        '- [Target &lpar;Main&rpar;](notes/20260101-target.md):',
        '  - [Source &lpar;First&rpar;](notes/20260102-source note.md), [Second Source](sub/20260103-second.md), ',
        '- [Source &lpar;First&rpar;](notes/20260102-source note.md):',
        '  - No backlinks',
        '- [Second Source](sub/20260103-second.md):',
        '  - No backlinks',
        '',
      ].join('\n'));
    });

    test('exposes uripath, urifilename, filename, wikiname, and id on backlinks while keeping bag intact', () => {
      const notes = [
        {
          id: 'target',
          wikiname: 'target',
          filename: 'target.md',
          urifilename: 'target.md',
          title: 'Target',
          fullpath: 'target.md',
          uripath: 'target.md',
          matchData: { Links: [] },
        },
        {
          id: 'src',
          wikiname: 'src note',
          filename: 'src note.md',
          urifilename: 'src%20note.md',
          title: 'Source Note',
          fullpath: 'dir @ work/src note.md',
          uripath: 'dir%20@%20work/src%20note.md',
          matchData: { Links: ['[target]', '[target]'] },
        },
      ];
      const sut = new Templator(notes, [new WikiCollector()]);
      const rendered = sut.render(
        '{{#Links}}{{#value}}{{id}}|bag={{#bag}}[{{.}}]{{/bag}}|backlinks={{#backlinks}}{{id}}:{{filename}}:{{urifilename}}:{{wikiname}}:{{{uripath}}}{{/backlinks}};{{/value}}{{/Links}}'
      );

      expect(rendered).toBe(
        'target|bag=[src][src]|backlinks=src:src note.md:src%20note.md:src note:dir%20@%20work/src%20note.md;' +
        'src|bag=|backlinks=;'
      );
    });
  });
