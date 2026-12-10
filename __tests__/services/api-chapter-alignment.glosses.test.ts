import { adaptApiChapterToAlignment } from '@/services/api-chapter-alignment';

const JAMES = 59;
const GLOSS = 'James opens by calling his readers ἀδελφοί.';

function taggedJames1(strongs: string) {
  return {
    book: {
      bookId: JAMES,
      name: 'Santiago',
      chapters: [
        {
          chapterNumber: 1,
          verses: [
            {
              verseNumber: 2,
              text: 'hermanos',
              tokens: [{ text: 'hermanos', strongs }, { text: ' ' }],
            },
          ],
        },
      ],
    },
  };
}

describe('a tagged translation carries the in-this-verse gloss of its verse', () => {
  const glosses = { 2: { G0080: GLOSS } };

  it("attaches the gloss to the word with the same Strong's number", () => {
    const alignment = adaptApiChapterToAlignment(taggedJames1('G0080'), 'RVR09', glosses);
    expect(alignment?.verses[2]?.[0]?.contextual).toBe(GLOSS);
  });

  it("matches an unpadded Strong's number from the wire", () => {
    const alignment = adaptApiChapterToAlignment(taggedJames1('G80'), 'RVR09', glosses);
    expect(alignment?.verses[2]?.[0]?.contextual).toBe(GLOSS);
  });

  it('attaches nothing to a word the verse has no gloss for', () => {
    const alignment = adaptApiChapterToAlignment(taggedJames1('G2316'), 'RVR09', glosses);
    expect(alignment?.verses[2]?.[0]?.contextual).toBeUndefined();
  });
});

describe('a tagged chapter whose glosses fail to load', () => {
  afterEach(() => jest.restoreAllMocks());

  it('still returns its tagged words', async () => {
    const lexicon = require('@versemate/lexicon');
    jest.spyOn(lexicon, 'loadVerseGlosses').mockRejectedValue(new Error('import failed'));
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => taggedJames1('G0080'),
    } as Response);
    const { fetchTaggedChapterAlignment } = require('@/services/api-chapter-alignment');
    const alignment = await fetchTaggedChapterAlignment(JAMES, 1, 'RVR09');
    expect(alignment?.verses[2]?.[0]?.surface).toBe('hermanos');
    expect(alignment?.verses[2]?.[0]?.contextual).toBeUndefined();
  });
});
