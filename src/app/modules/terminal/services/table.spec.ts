import { cellWidth, fit, renderTable } from './table';

describe('table', () => {
  it('measures the cells of a monospace line', () => {
    expect(cellWidth('abc')).toBe(3);
    expect(cellWidth('📁')).toBe(2);
    expect(cellWidth('📁 Docs')).toBe(7);
    expect(cellWidth('日本')).toBe(4);
    expect(cellWidth('é')).toBe(1);
    expect(cellWidth('e\u0301')).toBe(1);
    expect(cellWidth('🇫🇷')).toBe(2);
  });

  it('fit makes one line and cuts what is too long with a dot dot dot', () => {
    expect(fit('a\n  b\t c', 10)).toBe('a b c');
    expect(fit('abcdefghij', 10)).toBe('abcdefghij');
    expect(fit('abcdefghijk', 10)).toBe('abcdefghi…');
    expect(fit('📁📁📁📁📁📁', 7)).toBe('📁📁📁…');
  });

  it('aligns the columns under a header and a rule', () => {
    const lines = renderTable(['id', 'text'], [['a1', 'one'], ['bb22', 'two words']]);
    expect(lines).toEqual(['id    text', '────  ─────────', 'a1    one', 'bb22  two words']);
  });

  it('pads by the width of the cell, an emoji takes two', () => {
    const lines = renderTable(['a', 'b'], [['📁', 'x'], ['ab', 'y']]);
    expect(lines[2]).toBe('📁  x');
    expect(lines[3]).toBe('ab  y');
  });

  it('right-aligns the columns that ask for it', () => {
    const lines = renderTable(['n', 't'], [['1', 'a'], ['100', 'b']], ['r', 'l']);
    expect(lines[2]).toBe('  1  a');
    expect(lines[3]).toBe('100  b');
  });

  it('leaves no spaces at the end of a line and fills missing cells', () => {
    const lines = renderTable(['a', 'b', 'c'], [['x']]);
    for (const line of lines) expect(line).toBe(line.trimEnd());
    expect(lines[2]).toBe('x');
  });

  it('cuts a long cell to the width', () => {
    const lines = renderTable(['t'], [['x'.repeat(50)]], [], 12);
    expect(lines[2]).toBe('x'.repeat(11) + '…');
  });

  it('a table without rows is the header and the rule', () => {
    expect(renderTable(['id', 'x'], [])).toEqual(['id  x', '──  ─']);
  });
});
