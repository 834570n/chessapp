import { describe, it, expect } from 'vitest';
import { details, issue, issueLink, placement } from '../src/report.js';

describe('a report', () => {
  it('describes the position on the board', () => {
    expect(placement([['e1', 'white king'], ['e8', 'black king'], ['f3', 'white knight'], ['a7', 'black pawn']])).toBe('4k3/p7/8/8/8/5N2/8/4K3');
  });
  it('holds what was written, where, and the version', () => {
    const lines = details({ page: 'drill', title: 'Evans Gambit', text: 'Take the pawn.', board: '8/8/8/8/8/8/8/8', side: 'Black' }, 'abc');
    expect(lines).toEqual(['Page: drill, Evans Gambit', 'On screen: Take the pawn.', 'Position: 8/8/8/8/8/8/8/8 (seen from Black’s side)', 'Version: abc']);
    const { title, body } = issue('Wrong move', `  ${'long '.repeat(30)}\nsecond & line #2 `, lines);
    expect(title.length).toBeLessThan(90);
    expect(body).toContain('second & line #2\n\n---\n- Page: drill');
    const url = new URL(issueLink({ title, body }));
    expect(url.searchParams.get('body')).toBe(body);
    expect(details({ page: 'settings' }, 'abc')).toEqual(['Page: settings', 'Version: abc']);
    const last = { page: 'drill', title: 'Evans Gambit', text: 'Take the pawn.', board: '8/8/8/8/8/8/8/8', side: 'White' };
    expect(details({ page: 'today' }, 'abc', last)).toEqual(['Page: today', 'Last board: drill, Evans Gambit', 'Position: 8/8/8/8/8/8/8/8 (seen from White’s side)', 'Version: abc']);
    expect(details(last, 'abc', last)).toHaveLength(4);
  });
  it('fits in a link GitHub accepts, also at its longest', () => {
    const { title, body } = issue('A move or explanation is wrong', 'word and '.repeat(222), details({ page: 'drill', title: 'x'.repeat(300), text: 'y '.repeat(150) }, 'a'.repeat(40), { page: 'drill', title: 'x'.repeat(300), board: 'r'.repeat(71), side: 'White' }));
    expect(issueLink({ title, body }).length).toBeLessThan(8000);
  });
});
