import { expect, test } from 'vitest';
import { WikiCollector } from '../../collectors/WikiCollector';
import { fileWikiLinks } from '../../types';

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

test('formatter combines wiki and numeric backlinks without repeating the filename alias', () => {
  const output = new WikiCollector().formatter([
    { ...new fileWikiLinks(), id: '20200101', title: 'Target', filename: '20200101-target.md',
      wikiname: '20200101-target', matchData: { Links: [] } },
    { ...new fileWikiLinks(), id: 'numeric', title: 'Numeric source', wikiname: 'numeric-source',
      matchData: { Links: ['[20200101]'] } },
    { ...new fileWikiLinks(), id: 'wiki', title: 'Wiki source',
      matchData: { Links: ['[[20200101-target]]'] } },
  ]);

  expect(output).toContain(
    '* [Target][20200101-target] = `20200101-target.md`:\n' +
    '  * No links\n' +
    '  * [Wiki source][wiki],[Numeric source][numeric]\n',
  );
});
