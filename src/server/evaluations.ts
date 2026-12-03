import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { appointments, customers, projectEvaluations, trajects } from "@/db/schema";
import { dayKey, montageDays } from "@/lib/montage-days";
import { amsterdamTime } from "@/lib/zoned";
import { DomainError, NotFoundError } from "./errors";
import { getTrajectFinance } from "./finance";
import { queueNotification } from "./notify";
import { getSetting } from "./settings";
import { addTimeline } from "./timeline";

/**
 * Evaluatie na afloop van een project.
 *  - Op de laatste montagedag (alle geplande rode afspraken van het traject) komt om
 *    het ingestelde tijdstip (standaard 19:30) een melding met een link naar de evaluatiepagina.
 *  - Is het traject al geëvalueerd, dan komt er geen melding meer.
 *  - Wordt de montage verlengd, dan geldt de nieuwe laatste dag (refKey bevat de dag).
 */

export const RATINGS = [
  { value: 1, emoji: "😫", label: "Slecht", color: "bg-red-500" },
  { value: 2, emoji: "🙁", label: "Matig", color: "bg-orange-400" },
  { value: 3, emoji: "😐", label: "Oké", color: "bg-yellow-400" },
  { value: 4, emoji: "🙂", label: "Goed", color: "bg-lime-400" },
  { value: 5, emoji: "😄", label: "Top", color: "bg-green-500" },
] as const;

export const PLANNING = {
  te_krap: "Te krap gepland",
  precies_goed: "Precies goed",
  ruim: "Ruim gepland",
} as const;
export type Planning = keyof typeof PLANNING;

/** Montagedagen van een traject (geplande montage-afspraken). */
async function montageDaysOf(db: DbOrTx, trajectId: string) {
  const apps = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.trajectId, trajectId), eq(appointments.kind, "montage"), eq(appointments.status, "gepland"), isNull(appointments.deletedAt)));
  return montageDays(apps.map((a) => ({ startsAt: a.startsAt, endsAt: a.endsAt, allDay: a.allDay })));
}

/** Zet de evaluatiemelding klaar voor trajecten waarvan vandaag de laatste montagedag is. */
export async function planEvaluationRequests(db: DbOrTx, now = new Date()): Promise<number> {
  const today = dayKey(now);
  const { time } = await getSetting(db, "evaluation");
  if (now < amsterdamTime(today, /^\d{2}:\d{2}$/.test(time) ? time : "19:30")) return 0;
  // Kandidaten: trajecten met een montage-afspraak die vandaag (ruim genomen) loopt.
  const day = 24 * 3600_000;
  const rows = await db
    .selectDistinct({ trajectId: appointments.trajectId })
    .from(appointments)
    .innerJoin(trajects, eq(trajects.id, appointments.trajectId))
    .where(
      and(
        eq(appointments.kind, "montage"),
        eq(appointments.status, "gepland"),
        isNull(appointments.deletedAt),
        isNull(trajects.deletedAt),
        lte(appointments.startsAt, new Date(now.getTime() + day)),
        gte(appointments.endsAt, new Date(now.getTime() - 2 * day)),
      ),
    );
  const ids = rows.map((r) => r.trajectId).filter((x): x is string => !!x);
  if (!ids.length) return 0;
  const done = new Set(
    (await db.select({ t: projectEvaluations.trajectId }).from(projectEvaluations).where(inArray(projectEvaluations.trajectId, ids))).map((r) => r.t),
  );
  let n = 0;
  for (const trajectId of ids) {
    if (done.has(trajectId)) continue;
    const days = await montageDaysOf(db, trajectId);
    if (days.at(-1) !== today) continue;
    const [t] = await db
      .select({ name: customers.displayName })
      .from(trajects)
      .innerJoin(customers, eq(customers.id, trajects.customerId))
      .where(eq(trajects.id, trajectId));
    const r = await queueNotification(db, {
      type: "evaluatie",
      refKey: `evaluatie:${trajectId}:${today}`,
      title: `Hoe is dit project bevallen? ${t?.name ?? ""}`.trim(),
      body: `${days.length} montagedag${days.length === 1 ? "" : "en"}. Tik om een gezichtje te kiezen en een notitie te maken.`,
      url: `/trajecten/${trajectId}/evaluatie`,
    });
    if (r.queued) n++;
  }
  return n;
}

export async function getEvaluation(db: DbOrTx, trajectId: string) {
  const [e] = await db.select().from(projectEvaluations).where(eq(projectEvaluations.trajectId, trajectId));
  return e ?? null;
}

export async function saveEvaluation(
  db: DbOrTx,
  input: { trajectId: string; rating: number; planning?: string | null; note?: string | null; userId?: string | null },
) {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new DomainError("Kies een gezichtje.");
  const planning = input.planning && input.planning in PLANNING ? (input.planning as Planning) : null;
  if (input.planning && !planning) throw new DomainError("Ongeldige keuze voor de planning.");
  const note = input.note?.trim().slice(0, 4000) || null;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(trajects).where(eq(trajects.id, input.trajectId));
    if (!t || t.deletedAt) throw new NotFoundError("Traject");
    const days = await montageDaysOf(tx, t.id);
    const existing = await getEvaluation(tx, t.id);
    const values = {
      rating: input.rating,
      planning,
      note,
      montageDays: t.montageDaysManual ?? (days.length || null),
      lastMontageDay: days.at(-1) ?? null,
      updatedAt: new Date(),
    };
    const [e] = await tx
      .insert(projectEvaluations)
      .values({ trajectId: t.id, createdBy: input.userId ?? null, ...values })
      .onConflictDoUpdate({ target: projectEvaluations.trajectId, set: values })
      .returning();
    const r = RATINGS.find((x) => x.value === input.rating)!;
    await addTimeline(tx, {
      customerId: t.customerId,
      trajectId: t.id,
      type: "evaluatie",
      title: `${existing ? "Evaluatie aangepast" : "Project geëvalueerd"}: ${r.emoji} ${r.label}${planning ? ` · ${PLANNING[planning]}` : ""}`,
      body: note,
      actorUserId: input.userId ?? null,
    });
    return e;
  });
}

/** Alle evaluaties met klant, montagedagen en marge per dag, nieuwste eerst. */
export async function listEvaluations(db: DbOrTx, limit = 300) {
  const rows = await db
    .select({ e: projectEvaluations, number: trajects.number, customerName: customers.displayName, city: customers.city })
    .from(projectEvaluations)
    .innerJoin(trajects, eq(trajects.id, projectEvaluations.trajectId))
    .innerJoin(customers, eq(customers.id, trajects.customerId))
    .where(isNull(trajects.deletedAt))
    .orderBy(desc(projectEvaluations.lastMontageDay), desc(projectEvaluations.createdAt))
    .limit(limit);
  const out = [];
  for (const r of rows) {
    const f = await getTrajectFinance(db, r.e.trajectId);
    out.push({ ...r, marginPerDay: f.marginPerDay, montageDaysNow: f.montageDays });
  }
  return out;
}

/** Samenvatting: gemiddelde score en verdeling van de planning. */
export function summarize(list: { e: { rating: number; planning: string | null } }[]) {
  const n = list.length;
  const avg = n ? Math.round((list.reduce((s, x) => s + x.e.rating, 0) / n) * 10) / 10 : null;
  const planning = { te_krap: 0, precies_goed: 0, ruim: 0 } as Record<Planning, number>;
  for (const x of list) if (x.e.planning && x.e.planning in planning) planning[x.e.planning as Planning]++;
  return { n, avg, planning };
}
