import { pathParts, pathText } from './prompt';

describe('prompt path', () => {
  const dirs = [
    { icon: '🌎', title: 'Languages' },
    { icon: '🇩🇪', title: 'German' },
  ];

  it('the root has no parts and the text is /', () => {
    expect(pathParts([])).toEqual([]);
    expect(pathText([])).toBe('/');
  });

  it('every directory is a part with its icon, its title and the label of its chip', () => {
    expect(pathParts(dirs)).toEqual([
      { icon: '🌎', title: 'Languages', label: '🌎 Languages' },
      { icon: '🇩🇪', title: 'German', label: '🇩🇪 German' },
    ]);
  });

  it('a directory without an icon is only its title, with no stray space', () => {
    const [part] = pathParts([{ icon: '', title: 'Plain' }]);
    expect(part).toEqual({ icon: '', title: 'Plain', label: 'Plain' });
    expect(pathParts([{ title: 'NoIcon' } as never])[0].label).toBe('NoIcon');
  });

  it('the plain text keeps the icons: /🌎 Languages/🇩🇪 German', () => {
    expect(pathText(pathParts(dirs))).toBe('/🌎 Languages/🇩🇪 German');
  });
});
