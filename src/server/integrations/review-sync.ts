import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { appointments, contacts, customers, googleReviews, pipelineStages, trajects } from "@/db/schema";
import { matchReview, starNumber, starText, type ReviewCandidate } from "@/lib/review-match";
import { applyStageEvent } from "../automation";
import { DomainError, NotFoundError } from "../errors";
import { addTimeline, audit } from "../timeline";
import type { BusinessClient } from "./business-client";

/** Reviews van langer geleden worden wel bewaard, maar niet meer automatisch gekoppeld of onder Taken getoond. */
const LINK_WINDOW_DAYS = 120;

/**
 * Trajecten waarvoor een review kan binnenkomen: er loopt een reviewverzoek, of de
 * montage is begonnen/geweest. Nog geen review ontvangen, niet vervallen.
 */
export async function reviewCandidates(db: DbOrTx): Promise<ReviewCandidate[]> {
  const rows = await db
    .select({ id: trajects.id, customerId: trajects.customerId, requestedAt: trajects.reviewRequestedAt, stageChangedAt: trajects.stageChangedAt })
    .from(trajects)
    .innerJoin(pipelineStages, eq(pipelineStages.key, trajects.stage))
    .innerJoin(customers, eq(customers.id, trajects.customerId))
    .where(
      and(
        isNull(trajects.deletedAt),
        isNull(trajects.reviewReceivedAt),
        isNull(customers.mergedIntoId),
        sql`${pipelineStages.kind} <> 'lost'`,
        or(isNotNull(trajects.reviewRequestedAt), inArray(trajects.stage, ["in_uitvoering", "review_gestuurd"])),
      ),
    );
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const customerIds = [...new Set(rows.map((r) => r.customerId))];
  const people = await db
    .select({ customerId: contacts.customerId, firstName: contacts.firstName, lastName: contacts.lastName })
    .from(contacts)
    .where(and(inArray(contacts.customerId, customerIds), isNull(contacts.deletedAt)));
  const firstMontage = await db
    .select({ trajectId: appointments.trajectId, startsAt: sql<Date>`min(${appointments.startsAt})`.mapWith((v) => new Date(v)) })
    .from(appointments)
    .where(and(inArray(appointments.trajectId, ids), eq(appointments.kind, "montage"), eq(appointments.status, "gepland"), isNull(appointments.deletedAt)))
    .groupBy(appointments.trajectId);
  const montageStart = new Map(firstMontage.map((m) => [m.trajectId, m.startsAt]));
  return rows.map((r) => {
    const options = [montageStart.get(r.id), r.requestedAt].filter((d): d is Date => !!d);
    const since = options.length ? new Date(Math.min(...options.map((d) => d.getTime()))) : r.stageChangedAt;
    return { trajectId: r.id, customerId: r.customerId, since, people: people.filter((p) => p.customerId === r.customerId) };
  });
}

/**
 * Haalt de reviews op, bewaart nieuwe (uniek op Google-id) en koppelt wat zeker is.
 * Geeft het aantal nieuwe plus gekoppelde reviews terug.
 */
export async function syncReviews(db: DbOrTx, client: BusinessClient, now: Date = new Date()): Promise<number> {
  const list = await client.reviews();
  let n = 0;
  for (const r of list) {
    if (!r.reviewId || !r.createTime) continue;
    const values = {
      reviewerName: r.reviewer?.isAnonymous ? null : (r.reviewer?.displayName ?? null),
      starRating: starNumber(r.starRating),
      comment: r.comment ?? null,
      reviewedAt: new Date(r.createTime),
    };
    const inserted = await db
      .insert(googleReviews)
      .values({ googleReviewId: r.reviewId, ...values })
      .onConflictDoUpdate({ target: googleReviews.googleReviewId, set: { ...values, updatedAt: now } })
      .returning({ id: googleReviews.id, createdAt: googleReviews.createdAt, updatedAt: googleReviews.updatedAt });
    if (inserted[0] && inserted[0].createdAt.getTime() === inserted[0].updatedAt.getTime()) n++;
  }
  n += await autoLinkReviews(db, now);
  return n;
}

/** Koppelt losse, recente reviews die met zekerheid bij één traject horen. Oudste eerst. */
export async function autoLinkReviews(db: DbOrTx, now: Date = new Date()): Promise<number> {
  const loose = await db
    .select()
    .from(googleReviews)
    .where(and(isNull(googleReviews.trajectId), isNull(googleReviews.dismissedAt), gt(googleReviews.reviewedAt, new Date(now.getTime() - LINK_WINDOW_DAYS * 86400000))))
    .orderBy(asc(googleReviews.reviewedAt));
  if (!loose.length) return 0;
  let candidates = await reviewCandidates(db);
  let n = 0;
  for (const r of loose) {
    const m = matchReview(r.reviewerName, r.reviewedAt, candidates);
    if (m.kind !== "zeker") continue;
    if (await linkReview(db, r.id, m.trajectId, "automatisch")) {
      n++;
      candidates = candidates.filter((c) => c.trajectId !== m.trajectId);
    }
  }
  return n;
}

/**
 * Koppelt een review aan een traject: "review ontvangen" vastleggen (dan geen
 * herinnering meer), tijdlijn, en de kaart vooruit naar "Review ontvangen".
 * Doet niets als de review al gekoppeld is.
 */
export async function linkReview(db: DbOrTx, reviewId: string, trajectId: string, source: "automatisch" | "handmatig", userId?: string | null): Promise<boolean> {
  const [r] = await db.select().from(googleReviews).where(eq(googleReviews.id, reviewId));
  if (!r) throw new NotFoundError("Review");
  if (r.trajectId) return false;
  const [t] = await db.select().from(trajects).where(and(eq(trajects.id, trajectId), isNull(trajects.deletedAt)));
  if (!t) throw new NotFoundError("Traject");
  const claimed = await db
    .update(googleReviews)
    .set({ trajectId, customerId: t.customerId, linkSource: source, dismissedAt: null, updatedAt: new Date() })
    .where(and(eq(googleReviews.id, reviewId), isNull(googleReviews.trajectId)))
    .returning();
  if (!claimed.length) return false;
  if (!t.reviewReceivedAt) await db.update(trajects).set({ reviewReceivedAt: r.reviewedAt }).where(eq(trajects.id, trajectId));
  await addTimeline(db, {
    customerId: t.customerId,
    trajectId,
    type: "review",
    title: `Review ontvangen op Google ${starText(r.starRating)}`.trim(),
    body: [r.reviewerName ? `Door ${r.reviewerName}` : null, r.comment].filter(Boolean).join("\n") || null,
    actorUserId: userId ?? null,
    occurredAt: r.reviewedAt,
  });
  await applyStageEvent(db, trajectId, "review_ontvangen", { refType: "review", refId: r.googleReviewId });
  if (source === "handmatig") await audit(db, userId, "link_review", "google_review", reviewId, { trajectId });
  return true;
}

/** "Hoort bij geen klant": niet meer tonen onder Taken (niets wordt verwijderd). */
export async function dismissReview(db: DbOrTx, reviewId: string, userId?: string | null) {
  const res = await db.update(googleReviews).set({ dismissedAt: new Date(), updatedAt: new Date() }).where(and(eq(googleReviews.id, reviewId), isNull(googleReviews.trajectId))).returning();
  if (!res.length) throw new DomainError("Deze review is al gekoppeld of bestaat niet.");
  await audit(db, userId, "dismiss_review", "google_review", reviewId);
}

/** Recente reviews zonder traject, met een voorstel als de voornaam bij precies één traject past. */
export async function unlinkedReviews(db: DbOrTx, now: Date = new Date()) {
  const rows = await db
    .select()
    .from(googleReviews)
    .where(and(isNull(googleReviews.trajectId), isNull(googleReviews.dismissedAt), gt(googleReviews.reviewedAt, new Date(now.getTime() - LINK_WINDOW_DAYS * 86400000))))
    .orderBy(desc(googleReviews.reviewedAt));
  if (!rows.length) return [];
  const candidates = await reviewCandidates(db);
  return rows.map((r) => {
    const m = matchReview(r.reviewerName, r.reviewedAt, candidates);
    return { ...r, suggestedTrajectId: m.kind === "geen" ? null : m.trajectId };
  });
}

/** Keuzelijst bij een losse review: trajecten waarvoor een review kan binnenkomen. */
export async function reviewTrajectOptions(db: DbOrTx) {
  const candidates = await reviewCandidates(db);
  if (!candidates.length) return [];
  const rows = await db
    .select({ id: trajects.id, number: trajects.number, stage: pipelineStages.label, name: customers.displayName, city: customers.city })
    .from(trajects)
    .innerJoin(customers, eq(customers.id, trajects.customerId))
    .innerJoin(pipelineStages, eq(pipelineStages.key, trajects.stage))
    .where(inArray(trajects.id, candidates.map((c) => c.trajectId)))
    .orderBy(asc(customers.displayName));
  return rows.map((t) => ({ id: t.id, label: `${t.name}${t.city ? `, ${t.city}` : ""} · #${t.number} · ${t.stage}` }));
}
