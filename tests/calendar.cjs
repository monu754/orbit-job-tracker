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
  const entries = agenda({ jobs: [job], events });
  assert.equal(entries.filter((e) => e.kind === "Applied").length, 1);
  assert(
    entries.some((e) => e.kind === "Interview" && e.date === "2027-01-20"),
  );
  assert(
    entries.some((e) => e.kind === "Interview" && e.date === "2027-01-12"),
  );
  assert(entries.some((e) => e.kind === "Follow-up sent"));
  const closed = agenda({ jobs: [{ ...job, status: "Rejected" }], events });
  assert(closed.some((e) => e.kind === "Applied"));
  assert(!closed.some((e) => e.key === "scheduled-1-Interview"));
  assert.equal(new Set(entries.map((e) => e.key)).size, entries.length);
  console.log("Calendar activity tests passed");
}
test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
