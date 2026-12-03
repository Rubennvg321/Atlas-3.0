import { describe, expect, it } from "vitest";
import { parseQuoteSpecs, specsGroup, specsLabel } from "@/lib/quote-specs";

// Opbouw zoals pdftotext -layout een WeFact-offerte teruggeeft (fictieve klant).
const offerte = (regels: string, aanhef = "Bedankt voor het prettige gesprek!") => `
fam. Voorbeeld                                                     Datum: 01-09-2026
Teststraat 1 1234 AB Voorbeeldstad                                 Offerte nr: OF-00001
OFFERTE
Beste fam. Voorbeeld
${aanhef}
Met vriendelijke groet,

 Aantal            Omschrijving                                                     Stuks prijs incl. btw
${regels}
                                                           Totaal te betalen        €         4.000,00
Voor akkoord:
     Teststraat 1, 1234AB Voorbeeldstad                     KVK: 00000000
`;

describe("trapkenmerken uit de offerte", () => {
  it("dichte trap met leuning en extra werk", () => {
    const s = parseQuoteSpecs(
      offerte(` 1                 Traprenovatie PP treden, gebleekt eiken                       €          3.154,00
                   - 1x uitlooptrede, decor: Gebleekt eiken
                   - 9x overzettrede, type 1, decor: Gebleekt eiken
                   - 3x overzettrede, type 2., decor: Gebleekt eiken
                   - 1x overzettrede, type 3. decor: Gebleekt eiken
                   - 14x stootbord, decor: Platinum white
 1                 Eiken leuningen, behandeld met olie                           €            590,00
 1                 Maken van berg ruimte                                         €            475,00`),
    );
    expect(s).toMatchObject({ treden: 13, stootborden: 14, uitlooptrede: true, wangen: 0, verlichting: false, leuning: true, openTrap: false });
    expect(s.extras).toEqual(["Maken van berg ruimte"]);
    expect(specsLabel(s)).toBe("13 treden · leuning");
    expect(specsGroup(s)).toBe("13 treden · zonder zijkanten");
  });

  it("linker en rechter wang = 2 zijkanten", () => {
    const s = parseQuoteSpecs(
      offerte(` 1                 Traprenovatie HPL overzettrede, decor: Eiken                  €          3.357,00
                   - 1x uitlooptrede, zilver
                   - 8x overzettrede, type 1, decor: Eiken
                   - 4x overzettrede, type 2, decor: Eiken
                   - 2x overzettrede, type 3, decor: Eiken
                   - 15x stootbord, decor: wit
 1                 renoveren van de linker wang, decor: wit                      €          1.050,00
 1                 renoveren v.d. rechter wang                                   €            300,00`),
    );
    expect(s).toMatchObject({ treden: 14, stootborden: 15, wangen: 2 });
    expect(specsGroup(s)).toBe("14 treden · met zijkanten");
  });

  it("één zijkant", () => {
    const s = parseQuoteSpecs(offerte(` 1                 Traprenovatie, 12x overzettrede, 13x stootbord               €          3.000,00
 1                 Linker wang bekleden                                          €            950,00`));
    expect(s).toMatchObject({ treden: 12, wangen: 1 });
  });

  it("open trap met verlichting (aantal lampjes)", () => {
    const s = parseQuoteSpecs(
      offerte(` 1                 Traprenovatie eiken, 1bis                                     €          3.050,00
                   1x uitlooptrede, zilver
                   11x overzettrede, type 1, afgewerkt in olie
 1                 13x ledverlichting aangesloten op bewegingssensor            €            850,00`),
    );
    expect(s).toMatchObject({ treden: 11, stootborden: null, openTrap: true, verlichting: true, lampen: 13 });
    expect(specsLabel(s)).toBe("11 treden · open trap · verlichting (13)");
    expect(specsGroup(s)).toBe("11 treden · zonder zijkanten · verlichting");
  });

  it("de aanhef telt niet mee", () => {
    const s = parseQuoteSpecs(
      offerte(` 1                 Traprenovatie, 13x overzettrede, 14x stootbord               €          3.000,00`, "De ledverlichting en de wangen laten we zoals besproken weg."),
    );
    expect(s).toMatchObject({ treden: 13, verlichting: false, wangen: 0 });
  });

  it("lege of onleesbare tekst", () => {
    const s = parseQuoteSpecs("");
    expect(s).toMatchObject({ treden: null, wangen: 0, verlichting: false, extras: [] });
    expect(specsLabel(s)).toBe("treden onbekend");
  });
});
