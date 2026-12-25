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
    manifest: require('./noticket-92-design/prototype.json'),
    fixtures: {
      'day-with-friends': require('./noticket-92-design/fixtures/day-with-friends.json'),
    },
  },
];

export default issues;
