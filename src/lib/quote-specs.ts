/**
 * Kenmerken van de trap uit de tekst van een offerte (WeFact-PDF).
 *
 * Offertes zien er zo uit:
 *   1   Traprenovatie HPL overzettrede, decor: ...        € 3.357,00
 *         - 1x uitlooptrede, zilver
 *         - 8x overzettrede, type 1, decor: ...
 *         - 15x stootbord, decor: ...
 *   1   renoveren van de linker wang                      € 1.050,00
 *   1   8x ledverlichting om en om                        €   580,00
 *
 * We lezen alleen het deel tussen de kop ("Aantal  Omschrijving") en "Totaal",
 * zodat een opmerking in de aanhef ("verlichting laten we weg") niet meetelt.
 */
export interface QuoteSpecs {
  /** Aantal treden (overzettreden), zonder de uitlooptrede. */
  treden: number | null;
  stootborden: number | null;
  uitlooptrede: boolean;
  /** Aantal zijkanten (wangen): 0, 1 of 2. */
  wangen: number;
  verlichting: boolean;
  /** Aantal lampjes, als dat op de offerte staat. */
  lampen: number | null;
  leuning: boolean;
  /** Open trap (zonder stootborden, of "open trap dicht maken"). */
  openTrap: boolean;
  /** Overige regels van de offerte, bv. "Maken van bergruimte". */
  extras: string[];
}

export const EMPTY_SPECS: QuoteSpecs = {
  treden: null,
  stootborden: null,
  uitlooptrede: false,
  wangen: 0,
  verlichting: false,
  lampen: null,
  leuning: false,
  openTrap: false,
  extras: [],
};

function itemsSection(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => /\bomschrijving\b/i.test(l) && /\baantal\b/i.test(l));
  if (start < 0) return text;
  let end = lines.findIndex((l, i) => i > start && /\btotaal\b/i.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join("\n");
}

const sum = (text: string, re: RegExp) => {
  let n = 0;
  let found = false;
  for (const m of text.matchAll(re)) {
    n += Number(m[1]);
    found = true;
  }
  return found ? n : null;
};

/** Hoofdregels: "1   Omschrijving   € 123,00" → "Omschrijving". */
function mainItems(section: string): string[] {
  const out: string[] = [];
  for (const line of section.split("\n")) {
    const m = line.match(/^\s*\d+(?:[.,]\d+)?\s{2,}(\S.*?)\s{2,}€/);
    if (m) out.push(m[1].trim());
  }
  return out;
}

const RE_WANG = /\bwang(?:en)?\b|wangpane(?:el|len)|\bzijkant(?:en)?\b|linkerwang|rechterwang/i;
const RE_LICHT = /verlichting|\bled\b|\bleds\b|ledstrip|\bspots?\b|\blampjes?\b/i;
const RE_LEUNING = /leuning/i;
const RE_RENOVATIE = /traprenovatie|overzettrede|traptrede|stootbord|uitlooptrede/i;

export function parseQuoteSpecs(text: string): QuoteSpecs {
  const section = itemsSection(text ?? "");
  const lower = section.toLowerCase();

  const uitloop = sum(lower, /(\d+)\s*x\s*uitloop\s*trede/g);
  const overzet = sum(lower, /(\d+)\s*x\s*(?:overzet\s*trede|overzettrede|trap\s*trede|traptrede|treden?\b)/g);
  const losTreden = overzet === null ? lower.match(/(\d+)\s*(?:overzet)?treden\b/) : null;
  const treden = overzet ?? (losTreden ? Number(losTreden[1]) : null);
  const stootborden = sum(lower, /(\d+)\s*x\s*stootbord/g) ?? (lower.match(/(\d+)\s*stootborden\b/) ? Number(lower.match(/(\d+)\s*stootborden\b/)![1]) : null);

  // Zijkanten: links + rechts, "2x wang", "beide wangen", of één keer genoemd.
  let wangen = 0;
  const wangLines = section.split("\n").filter((l) => RE_WANG.test(l));
  if (wangLines.length) {
    const all = wangLines.join(" ").toLowerCase();
    const links = /\blinker|\blinks\b|linkerwang/.test(all);
    const rechts = /\brechter|\brechts\b|rechterwang/.test(all);
    const num = all.match(/(\d)\s*x\s*(?:wang|zijkant)/);
    if (links && rechts) wangen = 2;
    else if (num) wangen = Math.min(2, Number(num[1]));
    else if (/beide|wangen\b|zijkanten\b/.test(all) && !links && !rechts) wangen = 2;
    else wangen = 1;
  }

  const lichtLines = section.split("\n").filter((l) => RE_LICHT.test(l));
  const verlichting = lichtLines.length > 0;
  const lampMatch = lichtLines.join(" ").toLowerCase().match(/(\d+)\s*x?\s*(?:led|verlichting|spots?|lampjes?)/);
  const lampen = lampMatch ? Number(lampMatch[1]) : null;

  const leuning = RE_LEUNING.test(section);
  // Geen stootborden bij een opsomming van overzettreden = open trap.
  const openTrap = /open\s*trap/i.test(section) || (treden !== null && treden > 0 && (stootborden === 0 || (stootborden === null && overzet !== null)));

  const extras = mainItems(section).filter((d) => !RE_RENOVATIE.test(d) && !RE_WANG.test(d) && !RE_LICHT.test(d) && !RE_LEUNING.test(d) && !/open\s*trap/i.test(d));

  return {
    treden: treden && treden > 0 && treden < 60 ? treden : null,
    stootborden: stootborden !== null && stootborden < 60 ? stootborden : null,
    uitlooptrede: (uitloop ?? 0) > 0,
    wangen,
    verlichting,
    lampen: lampen && lampen < 100 ? lampen : null,
    leuning,
    openTrap,
    extras: extras.slice(0, 10),
  };
}

/** Korte omschrijving, bv. "14 treden · 2 zijkanten · verlichting (8)". */
export function specsLabel(s: Pick<QuoteSpecs, "treden" | "wangen" | "verlichting" | "lampen" | "leuning" | "openTrap">): string {
  const parts: string[] = [];
  parts.push(s.treden ? `${s.treden} treden` : "treden onbekend");
  if (s.openTrap) parts.push("open trap");
  if (s.wangen) parts.push(s.wangen === 1 ? "1 zijkant" : `${s.wangen} zijkanten`);
  if (s.verlichting) parts.push(s.lampen ? `verlichting (${s.lampen})` : "verlichting");
  if (s.leuning) parts.push("leuning");
  return parts.join(" · ");
}

/** Groep voor het overzicht: treden + zijkanten + verlichting (leuning telt niet mee). */
export function specsGroup(s: Pick<QuoteSpecs, "treden" | "wangen" | "verlichting">): string {
  const parts = [s.treden ? `${s.treden} treden` : "Treden onbekend"];
  parts.push(s.wangen ? "met zijkanten" : "zonder zijkanten");
  if (s.verlichting) parts.push("verlichting");
  return parts.join(" · ");
}
