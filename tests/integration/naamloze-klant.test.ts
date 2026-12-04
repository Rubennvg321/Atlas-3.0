import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb } from "@/db";
import { appointments, customers, purchaseOrders, trajects } from "@/db/schema";
import { intakeLead } from "@/server/intake";
import { changeStage } from "@/server/trajects";
import { processEvent } from "@/server/integrations/calendar-sync";
import { recordSupplierOrder, relinkPurchases } from "@/server/purchases";
import { db, lead, resetDb, uid } from "./helpers";

beforeEach(resetDb);
afterAll(closeDb);

const stageOf = async (id: string) => (await db().select().from(trajects).where(eq(trajects.id, id)))[0].stage;

/** Klant die alleen met een e-mailadres in Atlas staat (bijv. uit WeFact), kaart al op "Offerte geaccepteerd". */
async function naamloos(stage = "offerte_geaccepteerd") {
  const r = await intakeLead(db(), lead({ email: "berthendriksen62@example.nl", city: "Zevenaar" }), { provider: "handmatig", externalId: uid() });
  await changeStage(db(), { trajectId: r.trajectId!, toStage: stage, source: "manual" });
  return r;
}

const order = (commission: string) => ({ supplier: "PPC", orderNumber: uid("o"), orderDate: new Date("2026-12-01"), commission, amountExcl: 500, amountIncl: 605 });

describe("klant zonder naam, achternaam staat in het e-mailadres", () => {
  it("montage 'Fam. Hendriksen zacht' wordt gekoppeld, kaart naar 'Montage gepland', naam wordt ingevuld", async () => {
    const r = await naamloos();
    await processEvent(db(), { id: "m1", etag: "1", status: "confirmed", summary: "Fam. Hendriksen zacht", colorId: "11", start: { date: "2026-12-14" }, end: { date: "2026-12-16" } }, []);
    const [a] = await db().select().from(appointments);
    expect(a.trajectId).toBe(r.trajectId);
    expect(await stageOf(r.trajectId!)).toBe("montage_gepland");
    const [c] = await db().select().from(customers).where(eq(customers.id, r.customerId));
    expect(c.displayName).toBe("Fam. Hendriksen");
  });

  it("orderbevestiging met commissie 'Fam. Hendriksen' wordt gekoppeld: kaart naar 'Materiaal besteld'", async () => {
    const r = await naamloos("montage_gepland");
    const { purchase } = await recordSupplierOrder(db(), order("Fam. Hendriksen"));
    expect(purchase.trajectId).toBe(r.trajectId);
    expect(await stageOf(r.trajectId!)).toBe("materiaal_besteld");
  });

  it("orderbevestiging die eerder 'te koppelen' was, wordt later alsnog gekoppeld", async () => {
    await recordSupplierOrder(db(), order("Fam. Hendriksen"));
    expect((await db().select().from(purchaseOrders))[0].status).toBe("te_koppelen");
    const r = await naamloos("montage_gepland");
    expect(await relinkPurchases(db())).toBe(1);
    const [p] = await db().select().from(purchaseOrders);
    expect(p.status).toBe("gekoppeld");
    expect(p.trajectId).toBe(r.trajectId);
    expect(await stageOf(r.trajectId!)).toBe("materiaal_besteld");
    expect(await relinkPurchases(db())).toBe(0);
  });

  it("een klant mét een andere achternaam wordt niet via het e-mailadres herkend, en een bestaande naam wordt niet overschreven", async () => {
    const r = await intakeLead(db(), lead({ name: "Anna Willemsen", email: "berthendriksen62@example.nl" }), { provider: "handmatig", externalId: uid() });
    await changeStage(db(), { trajectId: r.trajectId!, toStage: "offerte_geaccepteerd", source: "manual" });
    await processEvent(db(), { id: "m2", etag: "1", status: "confirmed", summary: "Fam. Hendriksen", colorId: "11", start: { date: "2026-12-14" }, end: { date: "2026-12-15" } }, []);
    expect(await stageOf(r.trajectId!)).toBe("offerte_geaccepteerd");
    const [c] = await db().select().from(customers).where(eq(customers.id, r.customerId));
    expect(c.displayName).toBe("Anna Willemsen");
  });
});
