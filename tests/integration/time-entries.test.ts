import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addTimeEntry, deleteTimeEntry, listProjects, listTimeEntries, timeEntrySchema } from "@/modules/timesheet/time-entries";
import { createTestUser, resetDb, testDb } from "../test-db";

let userId: string;
const entry = (project: string, date: string, hours: string, notes = "") => timeEntrySchema.parse({ project, date, hours, notes });

beforeAll(async () => {
  await resetDb();
  userId = await createTestUser();
});

beforeEach(async () => {
  await testDb.timeEntry.deleteMany();
  await testDb.project.deleteMany();
});

afterAll(() => testDb.$disconnect());

describe("timeEntrySchema", () => {
  it("accepts hours in hundredths up to 24 and refuses the rest", () => {
    expect(entry("Project ABC", "2026-07-23", "2.5").hours).toBe("2.5");
    for (const hours of ["0", "24.01", "2.555", "abc", ""]) {
      expect(timeEntrySchema.safeParse({ project: "P", date: "2026-07-23", hours, notes: "" }).success, hours).toBe(false);
    }
    expect(timeEntrySchema.safeParse({ project: " ", date: "2026-07-23", hours: "1", notes: "" }).success).toBe(false);
  });
});

describe("time entries", () => {
  it("records hours for a project, creating the project once whatever the case", async () => {
    await addTimeEntry(testDb, entry("Project ABC", "2026-07-23", "2.5", "Kickoff"), userId);
    await addTimeEntry(testDb, entry("project abc", "2026-07-24", "1.25"), userId);
    const projects = await listProjects(testDb);
    expect(projects.map((p) => p.name)).toEqual(["Project ABC"]);
    const entries = await listTimeEntries(testDb);
    expect(entries.map((e) => [e.project.name, e.date.toISOString().slice(0, 10), e.hours.toString(), e.notes])).toEqual([
      ["Project ABC", "2026-07-24", "1.25", null],
      ["Project ABC", "2026-07-23", "2.5", "Kickoff"],
    ]);
  });

  it("lists one project's entries when asked, and deletes an entry", async () => {
    const a = await addTimeEntry(testDb, entry("Alpha", "2026-07-23", "3"), userId);
    await addTimeEntry(testDb, entry("Beta", "2026-07-23", "4"), userId);
    expect((await listTimeEntries(testDb, a.projectId)).map((e) => e.project.name)).toEqual(["Alpha"]);
    await deleteTimeEntry(testDb, a.id, userId);
    expect((await listTimeEntries(testDb)).map((e) => e.project.name)).toEqual(["Beta"]);
  });
});
