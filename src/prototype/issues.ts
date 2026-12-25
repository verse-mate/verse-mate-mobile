type Issue = {
  manifest: { screens: { name: string; states: { name: string; route: string; fixtures: string; setup?: string[] }[] }[] };
  fixtures: Record<string, Record<string, unknown>>;
};

const issues: Issue[] = [
  {
    manifest: require("./noticket-92-design/prototype.json"),
    fixtures: {
      "ana-after-block": require("./noticket-92-design/fixtures/ana-after-block.json"),
      "ana-after-report": require("./noticket-92-design/fixtures/ana-after-report.json"),
      "ana-alone": require("./noticket-92-design/fixtures/ana-alone.json"),
      "ana-bruno-joined": require("./noticket-92-design/fixtures/ana-bruno-joined.json"),
      "ana-day3": require("./noticket-92-design/fixtures/ana-day3.json"),
      "ana-finished": require("./noticket-92-design/fixtures/ana-finished.json"),
      "ana-last-day": require("./noticket-92-design/fixtures/ana-last-day.json"),
      "ana-missed": require("./noticket-92-design/fixtures/ana-missed.json"),
      "ana-no-comments": require("./noticket-92-design/fixtures/ana-no-comments.json"),
      "ana-removed-bruno": require("./noticket-92-design/fixtures/ana-removed-bruno.json"),
      "ana-sent": require("./noticket-92-design/fixtures/ana-sent.json"),
      "ana-starts-monday": require("./noticket-92-design/fixtures/ana-starts-monday.json"),
      "ana-starts-tomorrow": require("./noticket-92-design/fixtures/ana-starts-tomorrow.json"),
      "ana-unkind": require("./noticket-92-design/fixtures/ana-unkind.json"),
      "ana-worried": require("./noticket-92-design/fixtures/ana-worried.json"),
      "blocked": require("./noticket-92-design/fixtures/blocked.json"),
      "bruno-day3": require("./noticket-92-design/fixtures/bruno-day3.json"),
      "bruno-hidden": require("./noticket-92-design/fixtures/bruno-hidden.json"),
      "clara-after-block": require("./noticket-92-design/fixtures/clara-after-block.json"),
      "clara-alone": require("./noticket-92-design/fixtures/clara-alone.json"),
      "clara-day3": require("./noticket-92-design/fixtures/clara-day3.json"),
      "clara-joined-late": require("./noticket-92-design/fixtures/clara-joined-late.json"),
      "five-day3": require("./noticket-92-design/fixtures/five-day3.json"),
      "invitation": require("./noticket-92-design/fixtures/invitation.json"),
      "invitation-already-reading": require("./noticket-92-design/fixtures/invitation-already-reading.json"),
      "invitation-error": require("./noticket-92-design/fixtures/invitation-error.json"),
      "invitation-full": require("./noticket-92-design/fixtures/invitation-full.json"),
      "invitation-hidden-host": require("./noticket-92-design/fixtures/invitation-hidden-host.json"),
      "invitation-in-another": require("./noticket-92-design/fixtures/invitation-in-another.json"),
      "invitation-unavailable": require("./noticket-92-design/fixtures/invitation-unavailable.json"),
      "plan-page": require("./noticket-92-design/fixtures/plan-page.json"),
      "talk-checking": require("./noticket-92-design/fixtures/talk-checking.json"),
      "talk-empty": require("./noticket-92-design/fixtures/talk-empty.json"),
      "talk-error": require("./noticket-92-design/fixtures/talk-error.json"),
      "talk-german": require("./noticket-92-design/fixtures/talk-german.json"),
      "talk-hidden": require("./noticket-92-design/fixtures/talk-hidden.json"),
      "talk-long": require("./noticket-92-design/fixtures/talk-long.json"),
      "talk-not-sent": require("./noticket-92-design/fixtures/talk-not-sent.json"),
      "talk-refused-later": require("./noticket-92-design/fixtures/talk-refused-later.json"),
      "talk-removed": require("./noticket-92-design/fixtures/talk-removed.json"),
    },
  },
];

export default issues;
