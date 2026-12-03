import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db";
import { appointments, notifications, projectEvaluations, timelineEvents } from "@/db/schema";
import { getEvaluation, listEvaluations, planEvaluationRequests, saveEvaluation, summarize } from "@/server/evaluations";
import { intakeLead } from "@/server/intake";
import { setSetting } from "@/server/settings";
import { amsterdamTime } from "@/lib/zoned";
import { db, lead, resetDb, uid } from "./helpers";

beforeEach(resetDb);
afterAll(closeDb);

async function project(days: string[], name = "Rik Voorbeeld") {
  const r = await intakeLead(db(), lead({ name, email: `${uid()}@example.nl` }), { provider: "handmatig", externalId: uid() });
  for (const d of days)
    await db()
      .insert(appointments)
      .values({ trajectId: r.trajectId, customerId: r.customerId, kind: "montage", title: "Montage", startsAt: amsterdamTime(d, "08:00"), endsAt: amsterdamTime(d, "17:00") });
  return r;
}

describe("evaluatiemelding op de laatste montagedag", () => {
  it("om 19:30 op de laatste dag, niet eerder, niet op de eerste dag en niet dubbel", async () => {
    const r = await project(["2026-12-07", "2026-12-08"]);
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-07", "20:00"))).toBe(0); // eerste dag
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-08", "19:29"))).toBe(0);
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-08", "19:30"))).toBe(1);
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-08", "21:00"))).toBe(0);
    const [n] = await db().select().from(notifications);
    expect(n.title).toBe("Hoe is dit project bevallen? Rik Voorbeeld");
    expect(n.body).toContain("2 montagedagen");
    expect(n.url).toBe(`/trajecten/${r.trajectId}/evaluatie`);
  });

  it("tijdstip is in te stellen; al geëvalueerd = geen melding", async () => {
    await setSetting(db(), "evaluation", { time: "20:00" });
    const a = await project(["2026-12-08"], "Anna Voorbeeld");
    await project(["2026-12-08"], "Bert Voorbeeld");
    await saveEvaluation(db(), { trajectId: a.trajectId!, rating: 4 });
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-08", "19:45"))).toBe(0);
    expect(await planEvaluationRequests(db(), amsterdamTime("2026-12-08", "20:00"))).toBe(1);
    const [n] = await db().select().from(notifications);
    expect(n.title).toContain("Bert Voorbeeld");
  });
});

describe("evaluatie opslaan", () => {
  it("gezichtje, planning en notitie; aanpassen overschrijft; tijdlijn en overzicht", async () => {
    const r = await project(["2026-12-07", "2026-12-08", "2026-12-09"]);
    await saveEvaluation(db(), { trajectId: r.trajectId!, rating: 2, planning: "te_krap", note: "Trap lastiger dan gedacht" });
    await saveEvaluation(db(), { trajectId: r.trajectId!, rating: 3, planning: "te_krap", note: "Toch nog oké" });
    expect(await db().select().from(projectEvaluations)).toHaveLength(1);
    const e = await getEvaluation(db(), r.trajectId!);
    expect(e).toMatchObject({ rating: 3, planning: "te_krap", note: "Toch nog oké", montageDays: 3, lastMontageDay: "2026-12-09" });
    const tl = await db().select().from(timelineEvents);
    expect(tl.map((x) => x.title)).toEqual(expect.arrayContaining(["Project geëvalueerd: 🙁 Matig · Te krap gepland", "Evaluatie aangepast: 😐 Oké · Te krap gepland"]));
    const list = await listEvaluations(db());
    expect(summarize(list)).toEqual({ n: 1, avg: 3, planning: { te_krap: 1, precies_goed: 0, ruim: 0 } });
  });

  it("ongeldige invoer wordt geweigerd", async () => {
    const r = await project(["2026-12-08"]);
    await expect(saveEvaluation(db(), { trajectId: r.trajectId!, rating: 0 })).rejects.toThrow(/gezichtje/);
    await expect(saveEvaluation(db(), { trajectId: r.trajectId!, rating: 6 })).rejects.toThrow(/gezichtje/);
    await expect(saveEvaluation(db(), { trajectId: r.trajectId!, rating: 3, planning: "onzin" })).rejects.toThrow(/planning/);
  });
});
