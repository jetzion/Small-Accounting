import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { TimeEntryForm } from "@/components/timesheet/time-entry-form";
import { Button } from "@/components/ui/button";
import { formatDate, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { Decimal } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listProjects, listTimeEntries } from "@/modules/timesheet/time-entries";
import { deleteTimeEntryAction } from "./actions";

/** Links to show all entries or one project's. */
function ProjectFilter({ projects, current }: { projects: { id: string; name: string }[]; current?: string }) {
  const links = [{ id: undefined, name: "All projects" }, ...projects];
  return (
    <nav aria-label="Projects" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((p) => (
        <Link key={p.id ?? "all"} href={p.id ? `/timesheet?project=${p.id}` : "/timesheet"} className={cn("link", p.id === current && "font-semibold no-underline text-foreground")}>
          {p.name}
        </Link>
      ))}
    </nav>
  );
}

async function Timesheet({ searchParams }: { searchParams: PageProps<"/timesheet">["searchParams"] }) {
  await requireSession();
  const param = (await searchParams).project;
  const projectId = z.uuid().safeParse(param).success ? (param as string) : undefined;
  const [projects, entries] = await Promise.all([listProjects(prisma), listTimeEntries(prisma, projectId)]);
  const total = entries.reduce((sum, e) => sum.plus(e.hours), new Decimal(0));

  return (
    <>
      <TimeEntryForm projects={projects.map((p) => p.name)} today={todayISO()} />
      {projects.length > 0 && <ProjectFilter projects={projects} current={projectId} />}
      {entries.length === 0 ? (
        <p className="text-muted-foreground">No hours yet. Enter a project, date, and hours above.</p>
      ) : (
        <table className="w-full max-w-4xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Project</th>
              <th className="py-2 text-right font-medium">Hours</th>
              <th className="py-2 pl-6 font-medium">Notes</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-b">
                <td className="py-2">{formatDate(e.date)}</td>
                <td className="py-2">{e.project.name}</td>
                <td className="py-2 text-right tabular-nums">{e.hours.toFixed(2)}</td>
                <td className="py-2 pl-6 text-muted-foreground">{e.notes}</td>
                <td className="py-1 text-right">
                  <form action={deleteTimeEntryAction.bind(null, e.id)}>
                    <Button type="submit" variant="ghost" size="sm" aria-label={`Delete ${e.hours.toFixed(2)} hours on ${formatDate(e.date)}`}>
                      Delete
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-medium">
              <td className="py-2" colSpan={2}>
                Total
              </td>
              <td className="py-2 text-right tabular-nums">{total.toFixed(2)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      )}
    </>
  );
}

export default function TimesheetPage({ searchParams }: PageProps<"/timesheet">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Timesheet</h1>
      <Suspense>
        <Timesheet searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
