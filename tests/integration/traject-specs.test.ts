import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb } from "@/db";
import { quotes, trajectSpecs } from "@/db/schema";
import { intakeLead } from "@/server/intake";
import { getSpecs, readSpecsFromQuote, refreshQuoteSpecs, saveManualSpecs } from "@/server/traject-specs";
import { groupBySpecs, listEvaluations, saveEvaluation } from "@/server/evaluations";
import { db, lead, resetDb, uid } from "./helpers";
import { fakeWefact } from "./fakes";

beforeEach(resetDb);
afterAll(closeDb);

// De nep-WeFact geeft "%PDF-1.4 offerte <nummer>"; de nep-pdftotext geeft per nummer een offertetekst.
const TEKST: Record<string, string> = {
  "OF-0001": `Aantal  Omschrijving   Prijs
 1        Traprenovatie, 12x overzettrede, 13x stootbord        €   3.000,00
 1        Linker en rechter wang                                €   1.200,00
          Totaal                                                €   4.200,00`,
  "OF-0002": `Aantal  Omschrijving   Prijs
 1        Traprenovatie, 15x overzettrede, 16x stootbord        €   3.600,00
 1        8x ledverlichting om en om                            €     580,00
          Totaal                                                €   4.180,00`,
};
const pdfText = async (buf: Buffer) => TEKST[buf.toString().split(" ").at(-1)!] ?? "";

async function project(name: string) {
  return intakeLead(db(), lead({ name, email: `${uid()}@example.nl` }), { provider: "handmatig", externalId: uid() });
}
async function offerte(r: { trajectId: string | null; customerId: string }, wefactId: string, number: string, status = "verzonden", date = "2026-11-01") {
  const [q] = await db()
    .insert(quotes)
    .values({ trajectId: r.trajectId, customerId: r.customerId, wefactId, number, status, quoteDate: new Date(`${date}T12:00:00Z`) })
    .returning();
  return q;
}
const wf = fakeWefact(
  [
    { Identifier: "1", PriceQuoteCode: "OF-0001" },
    { Identifier: "2", PriceQuoteCode: "OF-0002" },
  ],
  [],
);

describe("trapkenmerken uit de offerte", () => {
  it("de worker leest elke offerte één keer", async () => {
    const r = await project("Rik Voorbeeld");
    await offerte(r, "1", "OF-0001");
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(1);
    expect(await getSpecs(db(), r.trajectId!)).toMatchObject({ treden: 12, stootborden: 13, wangen: 2, verlichting: false, source: "offerte" });
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(0);
  });

  it("geaccepteerde offerte gaat voor en wordt opnieuw gelezen", async () => {
    const r = await project("Anna Voorbeeld");
    await offerte(r, "1", "OF-0001", "verzonden", "2026-11-01");
    await refreshQuoteSpecs(db(), wf, { pdfText });
    const q2 = await offerte(r, "2", "OF-0002", "verzonden", "2026-10-01"); // ouder, maar...
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(0);
    await db().update(quotes).set({ status: "geaccepteerd" }).where(eq(quotes.id, q2.id)); // ...geaccepteerd
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(1);
    expect(await getSpecs(db(), r.trajectId!)).toMatchObject({ treden: 15, wangen: 0, verlichting: true, lampen: 8, quoteId: q2.id });
  });

  it("met de hand aangepast wordt niet overschreven, behalve bij 'opnieuw lezen'", async () => {
    const r = await project("Bert Voorbeeld");
    await offerte(r, "1", "OF-0001");
    await saveManualSpecs(db(), r.trajectId!, { treden: 14, stootborden: 15, wangen: 1, verlichting: false, lampen: null, leuning: true, openTrap: false });
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(0);
    expect(await getSpecs(db(), r.trajectId!)).toMatchObject({ treden: 14, wangen: 1, leuning: true, source: "handmatig" });
    await readSpecsFromQuote(db(), r.trajectId!, { client: wf, pdfText, force: true });
    expect(await getSpecs(db(), r.trajectId!)).toMatchObject({ treden: 12, wangen: 2, source: "offerte" });
  });

  it("geen PDF: leeg vastgelegd en niet elke ronde opnieuw geprobeerd", async () => {
    const r = await project("Cor Voorbeeld");
    await offerte(r, "99", "OF-0099");
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(1);
    expect(await getSpecs(db(), r.trajectId!)).toMatchObject({ treden: null });
    expect(await refreshQuoteSpecs(db(), wf, { pdfText })).toBe(0);
  });

  it("ongeldige invoer met de hand", async () => {
    const r = await project("Dirk Voorbeeld");
    await expect(saveManualSpecs(db(), r.trajectId!, { treden: -1, stootborden: null, wangen: 0, verlichting: false, lampen: null, leuning: false, openTrap: false })).rejects.toThrow(/treden/);
    await expect(saveManualSpecs(db(), r.trajectId!, { treden: 12, stootborden: null, wangen: 3, verlichting: false, lampen: null, leuning: false, openTrap: false })).rejects.toThrow(/zijkanten/);
    expect(await db().select().from(trajectSpecs)).toHaveLength(0);
  });
});

describe("evaluaties per soort trap", () => {
  it("groepeert op treden, zijkanten en verlichting", async () => {
    const mk = async (name: string, treden: number, wangen: number, rating: number, planning: string) => {
      const r = await project(name);
      await saveManualSpecs(db(), r.trajectId!, { treden, stootborden: null, wangen, verlichting: false, lampen: null, leuning: false, openTrap: false });
      await saveEvaluation(db(), { trajectId: r.trajectId!, rating, planning });
      return r;
    };
    await mk("Eva Voorbeeld", 15, 0, 2, "te_krap");
    await mk("Fien Voorbeeld", 15, 0, 3, "te_krap");
    await mk("Gijs Voorbeeld", 12, 2, 5, "precies_goed");
    const zonder = await project("Hans Voorbeeld");
    await saveEvaluation(db(), { trajectId: zonder.trajectId!, rating: 4 });

    const list = await listEvaluations(db());
    const groups = groupBySpecs(list);
    expect(groups.map((g) => g.key)).toEqual(["12 treden · met zijkanten", "15 treden · zonder zijkanten"]);
    expect(groups[1]).toMatchObject({ n: 2, avgRating: 2.5, planning: { te_krap: 2, precies_goed: 0, ruim: 0 } });
    expect(groups[0]).toMatchObject({ n: 1, avgRating: 5, planning: { precies_goed: 1 } });
  });
});
