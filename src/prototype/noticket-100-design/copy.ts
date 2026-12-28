import { useTranslation } from 'react-i18next';
import { formatPlanDate } from '@/components/reading-plans/format';

const words = {
  en: {
    topics: 'Topics',
    seeAll: 'See All',
    seeAllOf: (shelf: string) => `See all, ${shelf}`,
    openDayOne: 'Open Day 1',
    starts: (date: string) => `Starts ${date}`,
    position: (at: number, of: number) => `${at} of ${of}`,
  },
  es: {
    topics: 'Temas',
    seeAll: 'Ver todos',
    seeAllOf: (shelf: string) => `Ver todos, ${shelf}`,
    openDayOne: 'Abrir el día 1',
    starts: (date: string) => `Empieza el ${date}`,
    position: (at: number, of: number) => `${at} de ${of}`,
  },
};

export function useNewWords() {
  const { i18n } = useTranslation();
  const own = i18n.language.startsWith('es') ? words.es : words.en;
  return {
    ...own,
    startsOn: (date: string) =>
      own.starts(formatPlanDate(date, i18n.language, { month: 'long', day: 'numeric' })),
  };
}
