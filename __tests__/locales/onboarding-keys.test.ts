import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

type Slide = { title: string; body?: string };
type Slides = Record<string, Slide>;

const english = en.onboarding.slides as Slides;
const translations: Record<string, Slides> = {
  de: de.onboarding.slides,
  es: es.onboarding.slides,
  fr: fr.onboarding.slides,
  pt: pt.onboarding.slides,
};

const lineBreaks = (text: string) => text.split('\n').length;
const boldParts = (text: string) => (text.match(/<b>.*?<\/b>/g) ?? []).length;

describe('locales — onboarding.slides', () => {
  it.each(Object.keys(translations))('%s has every slide the English file has', (language) => {
    expect(Object.keys(translations[language])).toEqual(Object.keys(english));
  });

  // The headline and the sentence are each laid out on two lines, broken by hand, and the name of
  // a tab or a setting is bold. A translation with another shape would not fit the slide.
  it.each(Object.keys(translations))('%s keeps each text in the English shape', (language) => {
    for (const [name, slide] of Object.entries(english)) {
      const translated = translations[language][name];
      expect(Object.keys(translated)).toEqual(Object.keys(slide));
      expect(lineBreaks(translated.title)).toBe(lineBreaks(slide.title));
      if (slide.body && translated.body) {
        expect(lineBreaks(translated.body)).toBe(lineBreaks(slide.body));
        expect(boldParts(translated.body)).toBe(boldParts(slide.body));
      }
    }
  });

  it.each(Object.keys(translations))('%s is translated, not a copy of the English', (language) => {
    for (const [name, slide] of Object.entries(english)) {
      expect(translations[language][name].title).not.toBe(slide.title);
    }
  });
});
