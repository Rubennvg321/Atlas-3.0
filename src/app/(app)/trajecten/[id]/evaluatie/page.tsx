import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { appointments, customers, trajects } from "@/db/schema";
import { Card, PageHeader } from "@/components/server-ui";
import { EvaluationForm } from "@/components/evaluation-form";
import { getEvaluation } from "@/server/evaluations";
import { montageDays } from "@/lib/montage-days";
import { getSpecs } from "@/server/traject-specs";
import { specsLabel } from "@/lib/quote-specs";

export const metadata = { title: "Project evalueren" };

export default async function EvaluatiePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const [row] = await db
    .select({ t: trajects, name: customers.displayName, city: customers.city })
    .from(trajects)
    .innerJoin(customers, eq(customers.id, trajects.customerId))
    .where(eq(trajects.id, id));
  if (!row || row.t.deletedAt) notFound();
  const apps = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.trajectId, id), eq(appointments.kind, "montage"), eq(appointments.status, "gepland"), isNull(appointments.deletedAt)));
  const days = montageDays(apps.map((a) => ({ startsAt: a.startsAt, endsAt: a.endsAt, allDay: a.allDay })));
  const [e, specs] = await Promise.all([getEvaluation(db, id), getSpecs(db, id)]);
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader title="Project evalueren" />
      <Card>
        <Link href={`/trajecten/${id}`} className="text-base font-semibold hover:underline">
          {row.name}
        </Link>
        <p className="text-sm text-stone-600">
          Traject #{row.t.number}
          {row.city ? ` · ${row.city}` : ""}
        </p>
        {days.length > 0 && (
          <p className="mt-1 text-sm text-stone-600">
            {days.length} montagedag{days.length === 1 ? "" : "en"}: {days.map(fmt).join(", ")}
          </p>
        )}
        {specs && <p className="mt-1 text-sm text-stone-600">Trap: {specsLabel(specs)}</p>}
      </Card>
      <Card>
        <EvaluationForm trajectId={id} initial={e ? { rating: e.rating, planning: e.planning, note: e.note } : null} />
      </Card>
    </div>
  );
}
