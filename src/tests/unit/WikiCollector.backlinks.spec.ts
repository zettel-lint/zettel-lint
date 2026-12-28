import { describe, expect, test } from 'vitest';
import { WikiCollector } from '../../collectors/WikiCollector';
import { type FileAdapter, type FilePath, toFilePath } from '../../file-system';
import { fileWikiLinks } from '../../types';
import { indexer } from '../../zl-index-core';

test('backlinks come only from retained entries in map order', () => {
  const note = (id: string | undefined, links: string[]) => Object.assign(new fileWikiLinks(), {
    id, filename: `${id}.md`, matchData: { Links: links }
  });
  const firstDuplicate = note('20200102', ['[20200101]', '[20200104]']);
  const otherSource = note('20200103', ['[20200101]']);
  const retainedDuplicate = note('20200102', ['[20200101]', '[20200101]']);
  const result = new WikiCollector().extractAll([
    firstDuplicate,
    otherSource,
    retainedDuplicate,
    note(undefined, ['[20200101]']),
    note('20200101', []),
    note('20200104', [])
  ]);

  expect(result.get('20200101')?.[0].bag).toEqual(['20200102', '20200102', '20200103']);
  expect(result.get('20200101')?.[0].backlinks).toEqual([retainedDuplicate, otherSource]);
  expect(result.get('20200104')?.[0].bag).toEqual([]);
  expect(result.get('20200104')?.[0].backlinks).toEqual([]);
});

describe('WikiCollector backlinks metadata', () => {
  const makeNote = (overrides: Partial<fileWikiLinks>): fileWikiLinks => Object.assign(
    new fileWikiLinks(),
    {
      id: '202601010000',
      title: 'Default Title',
      filename: '202601010000-default.md',
      urifilename: '202601010000-default.md',
      wikiname: '202601010000-default',
      fullpath: 'notes/202601010000-default.md',
      uripath: 'notes/202601010000-default.md',
      matchData: { Links: [] },
    },
    overrides
  );

  test('exposes full source note metadata in backlinks while preserving bag IDs', () => {
    const source = makeNote({
      id: '202601020900',
      title: 'Source Note (Draft)',
      filename: '202601020900-source note.md',
      urifilename: '202601020900-source%20note.md',
      wikiname: '202601020900-source note',
      fullpath: 'folder @ work/202601020900-source note.md',
      uripath: 'folder%20@%20work/202601020900-source%20note.md',
      matchData: { Links: ['[202601010800]'] },
    });
    const target = makeNote({
      id: '202601010800',
      title: 'Target Note',
      filename: '202601010800-target.md',
      fullpath: 'notes/202601010800-target.md',
      matchData: { Links: [] },
    });

    const result = new WikiCollector().extractAll([source, target]);
    const targetData = result.get('202601010800')?.[0];

    expect(targetData?.bag).toEqual(['202601020900']);
    expect(targetData?.backlinks).toEqual([source]);
    expect(targetData?.backlinks?.[0]).toMatchObject({
      id: '202601020900',
      title: 'Source Note (Draft)',
      filename: '202601020900-source note.md',
      urifilename: '202601020900-source%20note.md',
      wikiname: '202601020900-source note',
      fullpath: 'folder @ work/202601020900-source note.md',
      uripath: 'folder%20@%20work/202601020900-source%20note.md',
    });
    expect(result.get('202601020900')?.[0].backlinks).toEqual([]);
  });

  test('deduplicates repeated and interleaved links from the same source note in backlinks while keeping bag duplicates', () => {
    const source = makeNote({
      id: 'source',
      title: 'Source',
      matchData: { Links: ['[targetA]', '[targetB]', '[targetA]', 'targetA', '[orphan]'] },
    });
    const other = makeNote({
      id: 'other',
      title: 'Other',
      matchData: { Links: ['[targetA]'] },
    });
    const targetA = makeNote({ id: 'targetA', title: 'Target A', matchData: { Links: [] } });
    const targetB = makeNote({ id: 'targetB', title: 'Target B', matchData: { Links: [] } });

    const result = new WikiCollector().extractAll([source, other, targetA, targetB]);

    expect(result.get('targetA')?.[0].bag).toEqual(['source', 'source', 'source', 'other']);
    expect(result.get('targetA')?.[0].backlinks).toEqual([source, other]);
    expect(result.get('targetB')?.[0].bag).toEqual(['source']);
    expect(result.get('targetB')?.[0].backlinks).toEqual([source]);
  });

  test('handles mutual and self-links without introducing circular references', () => {
    const noteA = makeNote({
      id: 'a',
      title: 'Note A',
      fullpath: 'notes/a.md',
      matchData: { Links: ['[b]', '[a]', '[a]'] },
    });
    const noteB = makeNote({
      id: 'b',
      title: 'Note B',
      fullpath: 'notes/b.md',
      matchData: { Links: ['[a]'] },
    });

    const result = new WikiCollector().extractAll([noteA, noteB]);

    expect(result.get('a')?.[0].bag).toEqual(['a', 'a', 'b']);
    expect(result.get('a')?.[0].backlinks).toEqual([noteA, noteB]);
    expect(result.get('b')?.[0].bag).toEqual(['a']);
    expect(result.get('b')?.[0].backlinks).toEqual([noteA]);
    expect(() => JSON.stringify(Array.from(result.entries()))).not.toThrow();
  });

  test('handles missing Links matchData and prototype-named IDs safely', () => {
    const protoSource = makeNote({
      id: '__proto__',
      title: 'Proto Source',
      matchData: { Links: ['[constructor]', '[toString]'] },
    });
    const ctorTarget = makeNote({
      id: 'constructor',
      title: 'Constructor Target',
      matchData: {},
    });
    const toStringTarget = makeNote({
      id: 'toString',
      title: 'ToString Target',
      matchData: {},
    });

    const result = new WikiCollector().extractAll([protoSource, ctorTarget, toStringTarget]);

    expect(result.get('constructor')?.[0].bag).toEqual(['__proto__']);
    expect(result.get('constructor')?.[0].backlinks).toEqual([protoSource]);
    expect(result.get('toString')?.[0].bag).toEqual(['__proto__']);
    expect(result.get('toString')?.[0].backlinks).toEqual([protoSource]);
  });

  test('extractData initializes backlinks consistently for single notes', () => {
    const collector = new WikiCollector();
    const regularNote = makeNote({
      id: 'note1',
      filename: 'note1.md',
      matchData: { Links: ['[other]'] },
    });
    const selfLinkedNote = makeNote({
      id: 'self',
      filename: 'self.md',
      matchData: { Links: ['[self.md]', '[self.md]'] },
    });

    const regularData = collector.extractData(regularNote);
    expect(regularData.bag).toEqual([]);
    expect(regularData.backlinks).toEqual([]);

    const selfData = collector.extractData(selfLinkedNote);
    expect(selfData.bag).toEqual(['self', 'self']);
    expect(selfData.backlinks).toEqual([selfLinkedNote]);
  });

  test('renders self-contained inline backlinks end-to-end via indexer', async () => {
    const files = new Map<FilePath, string>([
      [
        toFilePath('notes/202601010000-target.md'),
        '# Target (Main)\n\nTarget note body.\n',
      ],
      [
        toFilePath('notes/Project @ work/202601020000-source note.md'),
        '# Source (Draft)\n\nLinks to [202601010000] twice: [202601010000].\n',
      ],
      [
        toFilePath('template.mustache'),
        [
          '{{#Links}}{{#value}}',
          '- [{{{`title}}}]({{{uripath}}}):',
          '  - {{#backlinks}}[{{{`title}}}]({{{uripath}}}), {{/backlinks}}{{^backlinks}}No backlinks{{/backlinks}}',
          '{{/value}}{{/Links}}',
        ].join('\n'),
      ],
    ]);

    const adapter: FileAdapter = {
      listFiles: async () => [
        toFilePath('notes/202601010000-target.md'),
        toFilePath('notes/Project @ work/202601020000-source note.md'),
      ],
      readFile: async (filepath) => {
        const content = files.get(filepath);
        if (content === undefined) {
          throw new Error(`Missing file: ${filepath}`);
        }
        return content;
      },
      writeFile: async (filepath, content) => {
        files.set(filepath, content);
      },
    };

    await indexer(
      {
        path: toFilePath('notes'),
        referenceFile: toFilePath('index.md'),
        createFile: toFilePath('index.md'),
        templateFile: toFilePath('template.mustache'),
        showOrphans: false,
        taskDisplay: 'by-file',
        jsonDebugOutput: false,
        ignoreNumericTags: false,
        ignoreQuoted: true,
        wiki: true,
        verbose: false,
      },
      adapter
    );

    expect(files.get(toFilePath('index.md'))).toBe([
      '- [Target &lpar;Main&rpar;](notes/202601010000-target.md):',
      '  - [Source &lpar;Draft&rpar;](notes/Project%20@%20work/202601020000-source%20note.md), ',
      '- [Source &lpar;Draft&rpar;](notes/Project%20@%20work/202601020000-source%20note.md):',
      '  - No backlinks',
      '',
    ].join('\n'));
  });
});
