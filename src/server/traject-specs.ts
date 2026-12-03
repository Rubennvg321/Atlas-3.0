import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { quotes, trajectSpecs, trajects } from "@/db/schema";
import { parseQuoteSpecs, specsLabel, type QuoteSpecs } from "@/lib/quote-specs";
import { DomainError, NotFoundError } from "./errors";
import { getQuotePdf } from "./quote-pdf";
import { pdfToText } from "./pdf";
import { addTimeline } from "./timeline";
import type { WefactClient } from "./integrations/wefact-client";

/**
 * Kenmerken van de trap (treden, zijkanten, verlichting, ...) per traject.
 *  - Automatisch: de worker leest na de WeFact-ronde de offerte-PDF en haalt de kenmerken eruit.
 *    De geaccepteerde offerte gaat voor; anders de nieuwste.
 *  - Komt er later een andere (geaccepteerde) offerte, dan wordt opnieuw gelezen.
 *  - Met de hand aangepast ("handmatig") wordt nooit automatisch overschreven.
 */

type PdfText = (buf: Buffer) => Promise<string>;

export async function getSpecs(db: DbOrTx, trajectId: string) {
  const [s] = await db.select().from(trajectSpecs).where(eq(trajectSpecs.trajectId, trajectId));
  return s ?? null;
}

/** De offerte die bij het traject hoort: geaccepteerd gaat voor, daarna de nieuwste. */
async function bestQuote(db: DbOrTx, trajectId: string) {
  const list = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.trajectId, trajectId), isNull(quotes.deletedAt)))
    .orderBy(desc(quotes.quoteDate), desc(quotes.createdAt));
  const usable = list.filter((q) => q.wefactId || q.number);
  return usable.find((q) => q.status === "geaccepteerd") ?? usable[0] ?? null;
}

async function upsert(db: DbOrTx, trajectId: string, specs: QuoteSpecs, source: "offerte" | "handmatig", quoteId: string | null) {
  const values = { ...specs, source, quoteId, updatedAt: new Date() };
  const [row] = await db
    .insert(trajectSpecs)
    .values({ trajectId, ...values })
    .onConflictDoUpdate({ target: trajectSpecs.trajectId, set: values })
    .returning();
  return row;
}

/**
 * Leest de kenmerken uit de offerte van één traject. Slaat over als ze al uit
 * dezelfde offerte gelezen zijn of met de hand zijn ingevuld (tenzij force).
 * Geeft null als er niets te lezen viel.
 */
export async function readSpecsFromQuote(
  db: DbOrTx,
  trajectId: string,
  opts: { client?: WefactClient; pdfText?: PdfText; force?: boolean } = {},
) {
  const existing = await getSpecs(db, trajectId);
  if (existing?.source === "handmatig" && !opts.force) return existing;
  const q = await bestQuote(db, trajectId);
  if (!q) {
    if (opts.force) throw new DomainError("Er is nog geen offerte aan dit traject gekoppeld.");
    return existing;
  }
  if (existing && existing.quoteId === q.id && !opts.force) return existing;
  const { pdf } = await getQuotePdf(db, q.id, opts.client);
  const text = await (opts.pdfText ?? pdfToText)(pdf);
  return upsert(db, trajectId, parseQuoteSpecs(text), "offerte", q.id);
}

/**
 * Worker: leest de kenmerken voor trajecten met een offerte die nog niet (of uit
 * een oudere offerte) gelezen zijn. Hooguit `limit` PDF's per ronde.
 */
export async function refreshQuoteSpecs(db: DbOrTx, client: WefactClient, opts: { limit?: number; pdfText?: PdfText } = {}) {
  const limit = opts.limit ?? 20;
  const rows = await db
    .selectDistinct({ trajectId: quotes.trajectId })
    .from(quotes)
    .innerJoin(trajects, eq(trajects.id, quotes.trajectId))
    .where(and(isNotNull(quotes.trajectId), isNull(quotes.deletedAt), isNull(trajects.deletedAt)));
  const ids = rows.map((r) => r.trajectId!).filter(Boolean);
  if (!ids.length) return 0;
  const specs = new Map((await db.select().from(trajectSpecs).where(inArray(trajectSpecs.trajectId, ids))).map((s) => [s.trajectId, s]));
  let n = 0;
  for (const id of ids) {
    if (n >= limit) break;
    const s = specs.get(id);
    if (s?.source === "handmatig") continue;
    const q = await bestQuote(db, id);
    if (!q || s?.quoteId === q.id) continue;
    n++;
    try {
      await readSpecsFromQuote(db, id, { client, pdfText: opts.pdfText });
    } catch (e) {
      // Geen PDF of onleesbaar: leeg vastleggen zodat we het niet elke ronde opnieuw proberen.
      console.error(`trapkenmerken ${id}:`, e instanceof Error ? e.message : e);
      await upsert(db, id, parseQuoteSpecs(""), "offerte", q.id);
    }
  }
  return n;
}

export interface ManualSpecsInput {
  treden: number | null;
  stootborden: number | null;
  wangen: number;
  verlichting: boolean;
  lampen: number | null;
  leuning: boolean;
  openTrap: boolean;
}

export async function saveManualSpecs(db: DbOrTx, trajectId: string, input: ManualSpecsInput, userId?: string | null) {
  const okNum = (v: number | null, max: number) => v === null || (Number.isInteger(v) && v >= 0 && v <= max);
  if (!okNum(input.treden, 60)) throw new DomainError("Vul een geldig aantal treden in (0–60).");
  if (!okNum(input.stootborden, 60)) throw new DomainError("Vul een geldig aantal stootborden in (0–60).");
  if (!okNum(input.lampen, 100)) throw new DomainError("Vul een geldig aantal lampjes in.");
  if (![0, 1, 2].includes(input.wangen)) throw new DomainError("Kies 0, 1 of 2 zijkanten.");
  const [t] = await db.select().from(trajects).where(eq(trajects.id, trajectId));
  if (!t || t.deletedAt) throw new NotFoundError("Traject");
  const existing = await getSpecs(db, trajectId);
  const specs: QuoteSpecs = {
    treden: input.treden,
    stootborden: input.stootborden,
    uitlooptrede: existing?.uitlooptrede ?? false,
    wangen: input.wangen,
    verlichting: input.verlichting || (input.lampen ?? 0) > 0,
    lampen: input.verlichting || input.lampen ? input.lampen : null,
    leuning: input.leuning,
    openTrap: input.openTrap,
    extras: existing?.extras ?? [],
  };
  const row = await upsert(db, trajectId, specs, "handmatig", existing?.quoteId ?? null);
  await addTimeline(db, { customerId: t.customerId, trajectId, type: "notitie", title: `Trapkenmerken aangepast: ${specsLabel(specs)}`, actorUserId: userId ?? null });
  return row;
}

/** Kenmerken van meerdere trajecten tegelijk (voor het evaluatie-overzicht). */
export async function specsFor(db: DbOrTx, trajectIds: string[]) {
  if (!trajectIds.length) return new Map<string, typeof trajectSpecs.$inferSelect>();
  const rows = await db.select().from(trajectSpecs).where(inArray(trajectSpecs.trajectId, trajectIds));
  return new Map(rows.map((r) => [r.trajectId, r]));
}
