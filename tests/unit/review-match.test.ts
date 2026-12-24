import { describe, expect, it } from "vitest";
import { matchReview, starNumber, type ReviewCandidate } from "@/lib/review-match";

const since = new Date("2026-12-01T08:00:00Z");
const after = new Date("2026-12-05T10:00:00Z");
const c = (trajectId: string, people: [string | null, string | null][]): ReviewCandidate => ({
  trajectId,
  customerId: `k-${trajectId}`,
  since,
  people: people.map(([firstName, lastName]) => ({ firstName, lastName })),
});

describe("review koppelen aan traject", () => {
  const list = [c("a", [["Peter", "Jansen"]]), c("b", [["Anne", "van der Velde"]]), c("c", [[null, "Bakker"]])];

  it("zelfde achternaam bij precies één traject: zeker", () => {
    expect(matchReview("Peter Jansen", after, list)).toEqual({ kind: "zeker", trajectId: "a" });
    expect(matchReview("Familie Janssen", after, list)).toEqual({ kind: "zeker", trajectId: "a" });
    expect(matchReview("Anne van der Velde", after, list)).toEqual({ kind: "zeker", trajectId: "b" });
    expect(matchReview("Velde, A. van der", after, list)).toEqual({ kind: "zeker", trajectId: "b" });
    expect(matchReview("M. Bakker", after, list)).toEqual({ kind: "zeker", trajectId: "c" });
  });

  it("alleen een voornaam: hooguit een voorstel", () => {
    expect(matchReview("Peter", after, list)).toEqual({ kind: "voorstel", trajectId: "a" });
    expect(matchReview("Bert", after, list)).toEqual({ kind: "geen" });
  });

  it("twee trajecten met dezelfde achternaam: voornaam beslist, anders niets", () => {
    const two = [c("a", [["Peter", "Jansen"]]), c("d", [["Karin", "Jansen"]])];
    expect(matchReview("Karin Jansen", after, two)).toEqual({ kind: "zeker", trajectId: "d" });
    expect(matchReview("Familie Jansen", after, two)).toEqual({ kind: "geen" });
  });

  it("review van vóór de montage telt niet voor dat traject", () => {
    expect(matchReview("Peter Jansen", new Date("2026-11-01T10:00:00Z"), list)).toEqual({ kind: "geen" });
  });

  it("anoniem of leeg: niets", () => {
    expect(matchReview(null, after, list)).toEqual({ kind: "geen" });
    expect(matchReview("", after, list)).toEqual({ kind: "geen" });
  });

  it("sterren", () => {
    expect(starNumber("FIVE")).toBe(5);
    expect(starNumber("STAR_RATING_UNSPECIFIED")).toBeNull();
  });
});
