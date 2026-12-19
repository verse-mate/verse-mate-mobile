import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

function modalOpeningTags(source: string): string[] {
  const tags: string[] = [];
  const pattern = /^[ \t]*<Modal[\s>]/gm;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let end = source.indexOf('<Modal', match.index) + 1;
    for (; end < source.length; end++) {
      const char = source[end];
      if (char === '{') depth++;
      else if (char === '}') depth--;
      else if (char === '>' && depth === 0) break;
    }
    tags.push(source.slice(source.indexOf('<Modal', match.index), end + 1));
  }
  return tags;
}

describe('React Native modals', () => {
  const files = ['app', 'components'].flatMap((dir) => sourceFiles(join(root, dir)));

  it('finds the modals it checks', () => {
    const count = files.reduce(
      (total, file) => total + modalOpeningTags(readFileSync(file, 'utf8')).length,
      0
    );
    expect(count).toBeGreaterThan(20);
  });

  it('every modal keeps the orientation the screen is in on iOS', () => {
    const portraitOnly = files.flatMap((file) =>
      modalOpeningTags(readFileSync(file, 'utf8'))
        .filter((tag) => !tag.includes('supportedOrientations={MODAL_ORIENTATIONS}'))
        .map(() => relative(root, file))
    );
    expect(portraitOnly).toEqual([]);
  });
});
