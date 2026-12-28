type Issue = {
  manifest: { screens: { name: string; states: { name: string; route: string; fixtures: string; setup?: string[] }[] }[] };
  fixtures: Record<string, Record<string, unknown>>;
};

const issues: Issue[] = [
  {
    manifest: require("./noticket-100-design/prototype.json"),
    fixtures: {
      "reader": require("./noticket-100-design/fixtures/reader.json"),
    },
  },
];

export default issues;
