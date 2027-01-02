import { expect, test } from 'vitest';
import { WikiCollector } from '../../collectors/WikiCollector';
import { Templator } from '../../Templator';
import { fileWikiLinks } from '../../types';

const fullNote = (id: string, links: string[], overrides: Partial<fileWikiLinks> = {}) =>
  Object.assign(new fileWikiLinks(), {
    id,
    title: `Title ${id}`,
    filename: `${id}.md`,
    urifilename: `${id}.md`,
    wikiname: id,
    fullpath: `notes/${id}.md`,
    uripath: `notes/${id}.md`,
    matchData: { Links: links },
    ...overrides,
  });

test('backlinks come only from retained entries in map order', () => {
  const note = (id: string | undefined, links: string[]) => Object.assign(new fileWikiLinks(), {
    id, filename: `${id}.md`, matchData: { Links: links }
  });
  const result = new WikiCollector().extractAll([
    note('20200102', ['[20200101]', '[20200104]']),
    note('20200103', ['[20200101]']),
    note('20200102', ['[20200101]', '[20200101]']),
    note(undefined, ['[20200101]']),
    note('20200101', []),
    note('20200104', [])
  ]);

  expect(result.get('20200101')?.[0].bag).toEqual(['20200102', '20200102', '20200103']);
  expect(result.get('20200104')?.[0].bag).toEqual([]);
});

test('backlinks expose full source note metadata while bag remains string ids', () => {
  const target = fullNote('target', [], { title: 'Target', filename: 'target.md', fullpath: 'notes/target.md' });
  const sourceA = fullNote('20200102', ['[target]'], { title: 'Source A', filename: 'source-a.md', fullpath: 'notes/source-a.md' });
  const sourceB = fullNote('20200103', ['[target]'], { title: 'Source B', filename: 'source-b.md', fullpath: 'notes/source-b.md' });
  const result = new WikiCollector().extractAll([sourceA, sourceB, target]);
  const targetItem = result.get('target')?.[0];

  expect(targetItem?.bag).toEqual(['20200102', '20200103']);
  expect(targetItem?.bag.every(id => typeof id === 'string')).toBe(true);
  expect(targetItem?.backlinks?.map(({ id, title, filename, fullpath }) => ({ id, title, filename, fullpath }))).toEqual([
    { id: '20200102', title: 'Source A', filename: 'source-a.md', fullpath: 'notes/source-a.md' },
    { id: '20200103', title: 'Source B', filename: 'source-b.md', fullpath: 'notes/source-b.md' },
  ]);
});

test('backlinks are empty when no retained note links to a note', () => {
  const source = fullNote('source', ['[missing]']);
  const target = fullNote('target', []);
  const result = new WikiCollector().extractAll([source, target]);

  expect(result.get('target')?.[0].bag).toEqual([]);
  expect(result.get('target')?.[0].backlinks).toEqual([]);
  expect(result.get('source')?.[0].backlinks).toEqual([]);
});

test('backlinks list each source once while bag preserves repeated links', () => {
  const source = fullNote('source', ['[target]', '[target]', '[other]']);
  const target = fullNote('target', []);
  const other = fullNote('other', []);
  const result = new WikiCollector().extractAll([source, target, other]);

  expect(result.get('target')?.[0].bag).toEqual(['source', 'source']);
  expect(result.get('target')?.[0].backlinks?.map(note => note.id)).toEqual(['source']);
  expect(result.get('other')?.[0].bag).toEqual(['source']);
  expect(result.get('other')?.[0].backlinks?.map(note => note.id)).toEqual(['source']);
});

test('backlinks use metadata from the retained note when ids are duplicated', () => {
  const oldSource = fullNote('source', ['[target]'], { title: 'Old source', filename: 'old-source.md', fullpath: 'notes/old-source.md' });
  const newSource = fullNote('source', ['[target]', '[other]'], { title: 'New source', filename: 'new-source.md', fullpath: 'notes/new-source.md' });
  const target = fullNote('target', []);
  const other = fullNote('other', []);
  const result = new WikiCollector().extractAll([oldSource, target, newSource, other]);

  expect(result.get('target')?.[0].bag).toEqual(['source']);
  expect(result.get('target')?.[0].backlinks).toHaveLength(1);
  expect(result.get('target')?.[0].backlinks?.[0]).toMatchObject({
    id: 'source', title: 'New source', filename: 'new-source.md', fullpath: 'notes/new-source.md',
  });
  expect(result.get('other')?.[0].backlinks?.[0]).toMatchObject({ title: 'New source' });
});

test('templates can render inline backlinked notes and resolve source reference definitions', () => {
  const target = fullNote('target', [], { title: 'Target', filename: 'target.md', fullpath: 'notes/target.md' });
  const source = fullNote('source', ['[target]'], { title: 'Source', filename: 'source.md', fullpath: 'notes/source.md' });
  const sut = new Templator([source, target], [new WikiCollector()]);
  const template = [
    '{{#Links}}{{#value}}- [{{title}}]({{{fullpath}}}): {{#backlinks}}[{{title}}]({{{fullpath}}}){{/backlinks}}{{^backlinks}}No backlinks{{/backlinks}}\n{{/value}}{{/Links}}',
    '{{#references}}[{{id}}]: {{{fullpath}}} ({{title}})\n{{/references}}',
  ].join('');
  const rendered = sut.render(template, new Date('2021-01-01'), new Date('2021-01-01'));

  const targetItem = sut.data.get('Links')?.get('target')?.[0];
  expect(targetItem?.bag).toEqual(['source']);
  expect(targetItem?.backlinks?.[0]).toMatchObject({ id: 'source', title: 'Source', filename: 'source.md', fullpath: 'notes/source.md' });
  expect(rendered).toContain('- [Source](notes/source.md): No backlinks');
  expect(rendered).toContain('- [Target](notes/target.md): [Source](notes/source.md)');
  expect(rendered).toContain('[source]: notes/source.md (Source)');
  expect(rendered).toContain('[target]: notes/target.md (Target)');
});
