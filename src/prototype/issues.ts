type Issue = {
  manifest: { screens: { name: string; states: { name: string; route: string; fixtures: string; setup?: string[] }[] }[] };
  fixtures: Record<string, Record<string, unknown>>;
};

const issues: Issue[] = [
  {
    manifest: require("./noticket-100-design/prototype.json"),
    fixtures: {
      "after-advent": require("./noticket-100-design/fixtures/after-advent.json"),
      "behind": require("./noticket-100-design/fixtures/behind.json"),
      "catalog-failed": require("./noticket-100-design/fixtures/catalog-failed.json"),
      "day-behind": require("./noticket-100-design/fixtures/day-behind.json"),
      "day-today": require("./noticket-100-design/fixtures/day-today.json"),
      "fifty": require("./noticket-100-design/fixtures/fifty.json"),
      "friends": require("./noticket-100-design/fixtures/friends.json"),
      "list-failed": require("./noticket-100-design/fixtures/list-failed.json"),
      "new": require("./noticket-100-design/fixtures/new.json"),
      "nine": require("./noticket-100-design/fixtures/nine.json"),
      "one": require("./noticket-100-design/fixtures/one.json"),
      "one-featured": require("./noticket-100-design/fixtures/one-featured.json"),
      "plan-hope": require("./noticket-100-design/fixtures/plan-hope.json"),
      "reader": require("./noticket-100-design/fixtures/reader.json"),
      "search-failed": require("./noticket-100-design/fixtures/search-failed.json"),
      "search-jesus": require("./noticket-100-design/fixtures/search-jesus.json"),
      "search-none": require("./noticket-100-design/fixtures/search-none.json"),
      "starts-later": require("./noticket-100-design/fixtures/starts-later.json"),
      "wrong-date": require("./noticket-100-design/fixtures/wrong-date.json"),
    },
  },
];

export default issues;
