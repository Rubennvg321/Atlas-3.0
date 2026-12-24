import { lastNameKey, splitDutchName } from "./normalize";

/**
 * Welk traject hoort bij een Google-review? Google geeft alleen de naam die de
 * klant op Google gebruikt ("Jan de Vries", "Familie Jansen", soms alleen "Bert").
 * Daarom kijkt Atlas alleen naar trajecten waarvoor nu een reviewverzoek loopt of
 * waarvan de montage net is geweest; nooit naar alle klanten.
 *
 *  - Precies één van die trajecten heeft dezelfde achternaam -> zeker (automatisch koppelen).
 *  - Meerdere met dezelfde achternaam, maar één met ook dezelfde voornaam -> zeker.
 *  - Alleen de voornaam komt overeen, bij precies één traject -> voorstel (met de hand bevestigen).
 *  - Anders: geen koppeling; de review komt onder Taken te staan.
 */
export interface ReviewCandidate {
  trajectId: string;
  customerId: string;
  /** Vanaf dit moment telt een review voor dit traject (bv. de eerste montagedag). */
  since: Date;
  people: { firstName: string | null; lastName: string | null }[];
}

export type ReviewMatch = { kind: "zeker"; trajectId: string } | { kind: "voorstel"; trajectId: string } | { kind: "geen" };

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Een dag speling: een klant kan al op de laatste montagedag een review schrijven. */
const GRACE_MS = 86400000;

export function matchReview(reviewerName: string | null, reviewedAt: Date, candidates: ReviewCandidate[]): ReviewMatch {
  const name = plain(reviewerName ?? "").replace(/^(de\s+)?(familie|fam)\s+/, "");
  if (!name) return { kind: "geen" };
  const words = name.split(" ");

  // Achternaam-sleutels uit de reviewnaam: de "nette" splitsing én elk los woord
  // (Google-namen zijn vaak "Voornaam Achternaam", maar soms omgedraaid).
  const keys = new Set<string>();
  const split = splitDutchName(name);
  const k = lastNameKey(split.lastName);
  if (k) keys.add(k);
  for (const w of words) {
    const wk = w.length >= 3 ? lastNameKey(w) : null;
    if (wk) keys.add(wk);
  }
  const first = words[0];

  const active = candidates.filter((c) => reviewedAt.getTime() >= c.since.getTime() - GRACE_MS);
  const byLast = active.filter((c) => c.people.some((p) => {
    const pk = lastNameKey(p.lastName);
    return !!pk && keys.has(pk);
  }));
  const sameFirst = (c: ReviewCandidate) => c.people.some((p) => !!p.firstName && plain(p.firstName).split(" ")[0] === first);

  const unique = (list: ReviewCandidate[]) => [...new Set(list.map((c) => c.trajectId))];
  if (unique(byLast).length === 1) return { kind: "zeker", trajectId: byLast[0].trajectId };
  if (unique(byLast).length > 1) {
    const both = byLast.filter(sameFirst);
    if (unique(both).length === 1) return { kind: "zeker", trajectId: both[0].trajectId };
    return { kind: "geen" };
  }
  const byFirst = active.filter(sameFirst);
  if (unique(byFirst).length === 1) return { kind: "voorstel", trajectId: byFirst[0].trajectId };
  return { kind: "geen" };
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
export const starNumber = (s: string | undefined | null) => (s ? (STARS[s] ?? null) : null);
export const starText = (n: number | null) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
