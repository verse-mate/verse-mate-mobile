type Issue = {
  manifest: {
    screens: {
      name: string;
      states: { name: string; route: string; fixtures: string; setup?: string[] }[];
    }[];
  };
  fixtures: Record<string, Record<string, unknown>>;
};

const issues: Issue[] = [
  {
    manifest: require('./noticket-54/prototype.json'),
    fixtures: {
      'badges-empty': require('./noticket-54/fixtures/badges-empty.json'),
      'badges-highest': require('./noticket-54/fixtures/badges-highest.json'),
      'badges-view': require('./noticket-54/fixtures/badges-view.json'),
      catalog: require('./noticket-54/fixtures/catalog.json'),
      'catalog-error': require('./noticket-54/fixtures/catalog-error.json'),
      'catalog-signed-out': require('./noticket-54/fixtures/catalog-signed-out.json'),
      completed: require('./noticket-54/fixtures/completed.json'),
      'completed-empty': require('./noticket-54/fixtures/completed-empty.json'),
      'day-1-complete': require('./noticket-54/fixtures/day-1-complete.json'),
      'day-30-complete-missed': require('./noticket-54/fixtures/day-30-complete-missed.json'),
      'day-ahead': require('./noticket-54/fixtures/day-ahead.json'),
      'day-complete': require('./noticket-54/fixtures/day-complete.json'),
      'day-devotional': require('./noticket-54/fixtures/day-devotional.json'),
      'day-error': require('./noticket-54/fixtures/day-error.json'),
      'day-last-segment': require('./noticket-54/fixtures/day-last-segment.json'),
      'day-long': require('./noticket-54/fixtures/day-long.json'),
      'day-missed': require('./noticket-54/fixtures/day-missed.json'),
      'day-missed-many': require('./noticket-54/fixtures/day-missed-many.json'),
      'day-on-track': require('./noticket-54/fixtures/day-on-track.json'),
      'day-partial': require('./noticket-54/fixtures/day-partial.json'),
      'day-started': require('./noticket-54/fixtures/day-started.json'),
      'day-wrong-date-load': require('./noticket-54/fixtures/day-wrong-date-load.json'),
      'home-empty': require('./noticket-54/fixtures/home-empty.json'),
      'home-error': require('./noticket-54/fixtures/home-error.json'),
      'home-my': require('./noticket-54/fixtures/home-my.json'),
      'home-my-long': require('./noticket-54/fixtures/home-my-long.json'),
      'home-wrong-date': require('./noticket-54/fixtures/home-wrong-date.json'),
      'plan-complete': require('./noticket-54/fixtures/plan-complete.json'),
      'plan-completed': require('./noticket-54/fixtures/plan-completed.json'),
      'plan-completed-running-again': require('./noticket-54/fixtures/plan-completed-running-again.json'),
      'plan-error': require('./noticket-54/fixtures/plan-error.json'),
      'plan-long': require('./noticket-54/fixtures/plan-long.json'),
      'plan-page': require('./noticket-54/fixtures/plan-page.json'),
      'plan-page-signed-out': require('./noticket-54/fixtures/plan-page-signed-out.json'),
      'plan-running': require('./noticket-54/fixtures/plan-running.json'),
      reader: require('./noticket-54/fixtures/reader.json'),
      search: require('./noticket-54/fixtures/search.json'),
      'search-empty': require('./noticket-54/fixtures/search-empty.json'),
      shell: require('./noticket-54/fixtures/shell.json'),
      'streak-broken': require('./noticket-54/fixtures/streak-broken.json'),
      'streak-empty': require('./noticket-54/fixtures/streak-empty.json'),
      'streak-today-unread': require('./noticket-54/fixtures/streak-today-unread.json'),
      'streak-view': require('./noticket-54/fixtures/streak-view.json'),
    },
  },
];

export default issues;
