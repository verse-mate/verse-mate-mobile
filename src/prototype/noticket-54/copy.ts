export type Locale = 'en' | 'es';

const shortDate = (iso: string, locale: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

const en = {
  readingPlans: 'Reading Plans',
  myPlans: 'My Plans',
  findPlans: 'Find Plans',
  completed: 'Completed',
  signedOutTitle: 'Sign in to start a plan',
  signedOutBody:
    'Your plans, progress and streak are saved to your account. You can browse every plan without signing in.',
  signIn: 'Sign In',
  browsePlans: 'Browse plans',
  yourPlans: 'your plans',
  plansWhat: 'plans',
  emptyTitle: 'No plans yet',
  emptyBody: 'A plan gives you a short reading each day. Pick one to start today.',
  findAPlan: 'Find a plan',
  noLongerFollowedTitle: 'You no longer follow that plan',
  noLongerFollowedBody:
    'It was stopped on another device, so its reminder has been turned off here.',
  searchPlans: 'Search plans',
  clearSearch: 'Clear search',
  noMatchTitle: (q: string) => `No plans match "${q}"`,
  noMatchBody: 'Try a book of the Bible, a topic such as hope, or a length such as 30 days.',
  resultCount: (n: number) => (n === 1 ? '1 plan' : `${n} plans`),
  completedEmptyTitle: 'No plans finished yet',
  completedEmptyBody: 'Plans you finish are kept here, with the date you finished them.',
  days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
  dayOf: (day: number, total: number) => `Day ${day} of ${total}`,
  completedOn: (iso: string) => `Finished ${shortDate(iso, 'en-US')}`,
  shelf: (_id: string, title: string) => title,
};

const shelvesEs: Record<string, string> = {
  featured: 'Destacados',
  theme: 'Por tema',
  book: 'Por libro',
  short: 'Planes cortos',
  year: 'La Biblia en un año',
};

const es: typeof en = {
  readingPlans: 'Planes de lectura',
  myPlans: 'Mis planes',
  findPlans: 'Buscar planes',
  completed: 'Terminados',
  signedOutTitle: 'Inicia sesión para empezar un plan',
  signedOutBody:
    'Tus planes, tu progreso y tu racha se guardan en tu cuenta. Puedes ver todos los planes sin iniciar sesión.',
  signIn: 'Iniciar sesión',
  browsePlans: 'Ver planes',
  yourPlans: 'tus planes',
  plansWhat: 'los planes',
  emptyTitle: 'Aún no tienes planes',
  emptyBody: 'Un plan te da una lectura corta cada día. Elige uno para empezar hoy.',
  findAPlan: 'Buscar un plan',
  noLongerFollowedTitle: 'Ya no sigues ese plan',
  noLongerFollowedBody: 'Se detuvo en otro dispositivo, así que su recordatorio se desactivó aquí.',
  searchPlans: 'Buscar planes',
  clearSearch: 'Borrar búsqueda',
  noMatchTitle: (q: string) => `Ningún plan coincide con "${q}"`,
  noMatchBody:
    'Prueba con un libro de la Biblia, un tema como esperanza o una duración como 30 días.',
  resultCount: (n: number) => (n === 1 ? '1 plan' : `${n} planes`),
  completedEmptyTitle: 'Aún no has terminado ningún plan',
  completedEmptyBody:
    'Los planes que termines se guardan aquí, con la fecha en que los terminaste.',
  days: (n: number) => (n === 1 ? '1 día' : `${n} días`),
  dayOf: (day: number, total: number) => `Día ${day} de ${total}`,
  completedOn: (iso: string) => `Terminado el ${shortDate(iso, 'es-ES')}`,
  shelf: (id: string, title: string) => shelvesEs[id] ?? title,
};

export const strings = { en, es };

export const formatDate = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
