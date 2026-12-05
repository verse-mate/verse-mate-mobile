import { quoteScripture } from '@/utils/bible/quoteScripture';

describe('quoteScripture', () => {
  it('wraps plain verse text in quotation marks', () => {
    expect(quoteScripture(' Jesus wept. ')).toBe('"Jesus wept."');
  });

  it('adds no mark of its own when the verse opens a quotation', () => {
    expect(
      quoteScripture('“You are the salt of the earth; but if the salt has become tasteless')
    ).toBe('“You are the salt of the earth; but if the salt has become tasteless');
  });

  it('adds no mark of its own when the verse closes a quotation', () => {
    expect(quoteScripture('glorify your Father who is in heaven.”')).toBe(
      'glorify your Father who is in heaven.”'
    );
  });

  it('treats straight and single quotation marks the same way', () => {
    expect(quoteScripture('"Behold, I stand at the door"')).toBe('"Behold, I stand at the door"');
    expect(quoteScripture('‘Go in peace')).toBe('‘Go in peace');
  });
});
