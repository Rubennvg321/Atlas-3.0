import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb } from "@/db";
import { appointments, googleReviews, trajects } from "@/db/schema";
import { intakeLead } from "@/server/intake";
import { changeStage } from "@/server/trajects";
import { setSetting } from "@/server/settings";
import { runDaily } from "@/server/daily";
import { dismissReview, linkReview, syncReviews, unlinkedReviews } from "@/server/integrations/review-sync";
import type { BusinessClient, GoogleReview } from "@/server/integrations/business-client";
import { DEFAULT_SETTINGS } from "@/lib/settings-defaults";
import { db, lead, resetDb, uid } from "./helpers";
import { fakeGmail } from "./fakes";

beforeEach(resetDb);
afterAll(closeDb);

const fakeBusiness = (reviews: GoogleReview[]): BusinessClient => ({ reviews: async () => reviews });
const review = (id: string, name: string | null, createTime: string, starRating = "FIVE"): GoogleReview => ({
  reviewId: id,
  reviewer: name ? { displayName: name } : { isAnonymous: true },
  starRating,
  comment: "Heel netjes gewerkt!",
  createTime,
});
const traject = async (id: string) => (await db().select().from(trajects).where(eq(trajects.id, id)))[0];

/** Traject waarvan de montage op 7 en 8 december was en het reviewverzoek al verstuurd is. */
async function reviewSent(name: string, email: string) {
  const r = await intakeLead(db(), lead({ name, email }), { provider: "handmatig", externalId: uid() });
  await changeStage(db(), { trajectId: r.trajectId!, toStage: "montage_gepland", source: "manual" });
  for (const d of ["2026-12-07", "2026-12-08"])
    await db().insert(appointments).values({ trajectId: r.trajectId, customerId: r.customerId, kind: "montage", title: "Fam. X", startsAt: new Date(`${d}T07:00:00Z`), endsAt: new Date(`${d}T15:00:00Z`) });
  const g = fakeGmail([]);
  await runDaily(db(), g, new Date("2026-12-09T09:00:00Z"));
  expect(g.sent).toHaveLength(1);
  return { ...r, gmail: g };
}

describe("Google-reviews", () => {
  beforeEach(() => setSetting(db(), "reviews", { ...DEFAULT_SETTINGS.reviews, enabled: true, link: "https://g.page/r/test/review" }));

  it("review met dezelfde achternaam: automatisch gekoppeld, kaart naar 'Review ontvangen', geen herinnering", async () => {
    const r = await reviewSent("Peter Jansen", "peter@example.nl");
    const n = await syncReviews(db(), fakeBusiness([review("g1", "Peter Jansen", "2026-12-10T18:00:00Z")]), new Date("2026-12-11T09:00:00Z"));
    expect(n).toBe(2); // nieuw + gekoppeld
    const t = await traject(r.trajectId!);
    expect(t.stage).toBe("review_ontvangen");
    expect(t.reviewReceivedAt?.toISOString()).toBe("2026-12-10T18:00:00.000Z");
    await runDaily(db(), r.gmail, new Date("2026-12-20T09:00:00Z"));
    expect(r.gmail.sent).toHaveLength(1);

    // Nog eens ophalen: niets dubbel.
    expect(await syncReviews(db(), fakeBusiness([review("g1", "Peter Jansen", "2026-12-10T18:00:00Z")]), new Date("2026-12-11T10:00:00Z"))).toBe(0);
    expect(await db().select().from(googleReviews)).toHaveLength(1);
  });

  it("alleen een voornaam: niet automatisch, wel onder Taken met voorstel; met de hand koppelen werkt", async () => {
    const r = await reviewSent("Karin de Boer", "karin@example.nl");
    await syncReviews(db(), fakeBusiness([review("g2", "Karin", "2026-12-10T18:00:00Z")]), new Date("2026-12-11T09:00:00Z"));
    expect((await traject(r.trajectId!)).stage).toBe("review_gestuurd");
    const loose = await unlinkedReviews(db(), new Date("2026-12-11T09:00:00Z"));
    expect(loose).toHaveLength(1);
    expect(loose[0].suggestedTrajectId).toBe(r.trajectId);
    expect(await linkReview(db(), loose[0].id, r.trajectId!, "handmatig")).toBe(true);
    expect((await traject(r.trajectId!)).stage).toBe("review_ontvangen");
    expect(await unlinkedReviews(db(), new Date("2026-12-11T09:00:00Z"))).toHaveLength(0);
  });

  it("oude review (van vóór de montage) wordt bewaard maar niet gekoppeld; 'Geen klant' haalt hem uit de lijst", async () => {
    const r = await reviewSent("Sanne Visser", "sanne@example.nl");
    await syncReviews(db(), fakeBusiness([review("g3", "Henk Visser", "2026-11-20T18:00:00Z"), review("g4", null, "2026-12-10T18:00:00Z")]), new Date("2026-12-11T09:00:00Z"));
    expect((await traject(r.trajectId!)).stage).toBe("review_gestuurd");
    const loose = await unlinkedReviews(db(), new Date("2026-12-11T09:00:00Z"));
    expect(loose).toHaveLength(2);
    expect(loose.every((x) => x.suggestedTrajectId === null)).toBe(true);
    await dismissReview(db(), loose[0].id);
    expect(await unlinkedReviews(db(), new Date("2026-12-11T09:00:00Z"))).toHaveLength(1);
  });
});
