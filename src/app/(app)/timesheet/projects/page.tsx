import Link from "next/link";
import { Suspense } from "react";
import { ProjectForm } from "@/components/timesheet/project-form";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { listProjects } from "@/modules/timesheet/time-entries";

/** Active customers, plus any archived one a project still bills, by name. */
function customerOptions() {
  return prisma.customer.findMany({
    where: { OR: [{ archivedAt: null }, { projects: { some: {} } }] },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

async function Projects() {
  await requireSession();
  const [projects, customers] = await Promise.all([listProjects(prisma), customerOptions()]);
  const options = customers.map((c) => ({ value: c.id, label: c.name }));
  return (
    <>
      <section className="max-w-4xl rounded-md border p-4">
        <ProjectForm id={null} defaults={{ name: "", customerId: "", hourlyRate: "" }} customers={options} />
      </section>
      {projects.length === 0 ? (
        <p className="text-muted-foreground">No projects yet. Add one above, then log its hours on the timesheet.</p>
      ) : (
        <div className="flex max-w-4xl flex-col gap-2">
          <div className="flex gap-4 border-b pb-2 text-sm font-medium text-muted-foreground">
            <span className="w-60">Project</span>
            <span className="w-60">Customer</span>
            <span className="w-32">Hourly rate</span>
          </div>
          {projects.map((p) => (
            <ProjectForm key={p.id} id={p.id} defaults={{ name: p.name, customerId: p.customerId ?? "", hourlyRate: p.hourlyRate?.toString() ?? "" }} customers={options} />
          ))}
        </div>
      )}
    </>
  );
}

export default function ProjectsPage() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-4xl items-center justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <Link href="/timesheet" className="link text-sm">
          Back to timesheet
        </Link>
      </div>
      <Suspense>
        <Projects />
      </Suspense>
    </div>
  );
}
