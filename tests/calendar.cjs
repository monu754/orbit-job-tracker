const assert = require("node:assert/strict");

async function test() {
  const { agenda } = await import("../app/lib.ts");
  const job = {
    id: 1,
    company: "Example",
    title: "Engineer",
    status: "Interview",
    applied: "2027-01-05",
    interview: "2027-01-20",
    assessment: "",
    followup: "",
    deadline: "",
    history: ["Applied", "Interview"],
  };
  const events = [
    {
      id: 1,
      job: 1,
      kind: "Application",
      text: "Applied · Engineer at Example",
      created: "2027-01-05T12:00:00",
    },
    {
      id: 2,
      job: 1,
      kind: "Application",
      text: "Interview · Engineer at Example",
      created: "2027-01-12T12:00:00",
    },
    {
      id: 3,
      job: 1,
      kind: "Follow-up sent",
      text: "Email sent",
      created: "2027-01-10T12:00:00",
    },
  ];
  const entries = agenda({
    jobs: [
      job,
      { ...job, id: 2, status: "Rejected" },
      { ...job, id: 3, applied: "" },
    ],
    events,
  });
  assert.equal(entries.length, 2);
  assert(entries.every((e) => e.kind === "Applied" && e.date === "2027-01-05"));
  const closed = agenda({ jobs: [{ ...job, status: "Rejected" }], events });
  assert(closed.some((e) => e.kind === "Applied"));
  assert.equal(closed.length, 1);
  assert.equal(new Set(entries.map((e) => e.key)).size, entries.length);
  console.log("Calendar activity tests passed");
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
