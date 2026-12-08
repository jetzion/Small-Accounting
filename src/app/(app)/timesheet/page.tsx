import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { InvoiceHoursButton } from "@/components/timesheet/invoice-hours-button";
import { TimeEntryForm } from "@/components/timesheet/time-entry-form";
import { Button } from "@/components/ui/button";
import { formatDate, todayISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { Decimal, formatUSD } from "@/lib/money";
import { requireSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listProjects, listTimeEntries } from "@/modules/timesheet/time-entries";
import { deleteTimeEntryAction } from "./actions";

type Project = Awaited<ReturnType<typeof listProjects>>[number];
type Entry = Awaited<ReturnType<typeof listTimeEntries>>[number];

const sumHours = (entries: Entry[]) => entries.reduce((sum, e) => sum.plus(e.hours), new Decimal(0));

/** Links to show all entries or one project's. */
function ProjectFilter({ projects, current }: { projects: Project[]; current?: string }) {
  const links = [{ id: undefined, name: "All projects" }, ...projects];
  return (
    <nav aria-label="Filter by project" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((p) => (
        <Link key={p.id ?? "all"} href={p.id ? `/timesheet?project=${p.id}` : "/timesheet"} className={cn("link", p.id === current && "font-semibold text-foreground no-underline")}>
          {p.name}
        </Link>
      ))}
    </nav>
  );
}

/** The project's customer and rate, its unbilled hours, and the button that invoices them. */
function BillingBar({ project, entries }: { project: Project; entries: Entry[] }) {
  const unbilled = sumHours(entries.filter((e) => !e.invoice));
  const rate = project.hourlyRate;
  return (
    <section aria-label="Billing" className="flex max-w-5xl flex-wrap items-center justify-between gap-4 rounded-md bg-muted px-4 py-3 text-sm">
      <p>
        {project.customer?.name ?? "No customer"} · {rate ? `${formatUSD(rate)}/hr` : "No hourly rate"} · Unbilled: {unbilled.toFixed(2)} hr
        {rate && ` (${formatUSD(unbilled.times(rate))})`} ·{" "}
        <Link href="/timesheet/projects" className="link">
          Edit project
        </Link>
      </p>
      {!unbilled.isZero() && <InvoiceHoursButton projectId={project.id} label="Invoice unbilled hours" />}
    </section>
  );
}

function EntryRow({ entry: e }: { entry: Entry }) {
  return (
    <tr className="border-b">
      <td className="py-2">{formatDate(e.date)}</td>
      <td className="py-2">{e.project.name}</td>
      <td className="py-2">{e.project.customer?.name}</td>
      <td className="py-2 text-right tabular-nums">{e.hours.toFixed(2)}</td>
      <td className="py-2 pl-6 text-muted-foreground">{e.notes}</td>
      <td className="py-2">
        {e.invoice && (
          <Link href={`/invoices/${e.invoice.id}`} className="link">
            {e.invoice.number ?? "Draft"}
          </Link>
        )}
      </td>
      <td className="py-1 text-right">
        {!e.invoice && (
          <form action={deleteTimeEntryAction.bind(null, e.id)}>
            <Button type="submit" variant="ghost" size="sm" aria-label={`Delete ${e.hours.toFixed(2)} hours on ${formatDate(e.date)}`}>
              Delete
            </Button>
          </form>
        )}
      </td>
    </tr>
  );
}

async function Timesheet({ searchParams }: { searchParams: PageProps<"/timesheet">["searchParams"] }) {
  await requireSession();
  const projects = await listProjects(prisma);
  const param = (await searchParams).project;
  const project = z.uuid().safeParse(param).success ? projects.find((p) => p.id === param) : undefined;
  const entries = await listTimeEntries(prisma, project?.id);

  if (projects.length === 0) {
    return (
      <p className="text-muted-foreground">
        Add a project first:{" "}
        <Link href="/timesheet/projects" className="link">
          Projects
        </Link>
        .
      </p>
    );
  }
  const options = projects.map((p) => ({ value: p.id, label: p.customer ? `${p.name} (${p.customer.name})` : p.name }));
  return (
    <>
      <TimeEntryForm projects={options} defaultProjectId={project?.id ?? ""} today={todayISO()} />
      <ProjectFilter projects={projects} current={project?.id} />
      {project && <BillingBar project={project} entries={entries} />}
      {entries.length === 0 ? (
        <p className="text-muted-foreground">No hours yet. Choose a project, date, and hours above.</p>
      ) : (
        <table className="w-full max-w-5xl text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Project</th>
              <th className="py-2 font-medium">Customer</th>
              <th className="py-2 text-right font-medium">Hours</th>
              <th className="py-2 pl-6 font-medium">Notes</th>
              <th className="py-2 font-medium">Invoice</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
          </tbody>
          <tfoot>
            <tr className="font-medium">
              <td className="py-2" colSpan={3}>
                Total
              </td>
              <td className="py-2 text-right tabular-nums">{sumHours(entries).toFixed(2)}</td>
              <td colSpan={3} />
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
      <div className="flex max-w-5xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Timesheet</h1>
        <Link href="/timesheet/projects" className="link text-sm">
          Projects
        </Link>
      </div>
      <Suspense>
        <Timesheet searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
