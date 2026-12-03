import Link from "next/link";
import { getDb } from "@/db";
import { Card, PageHeader } from "@/components/server-ui";
import { groupBySpecs, listEvaluations, PLANNING, RATINGS, summarize, type Planning } from "@/server/evaluations";
import { specsLabel } from "@/lib/quote-specs";
import { getSetting } from "@/server/settings";
import { euroCents as euro } from "@/lib/format";
import { EvaluationTimeForm } from "@/components/evaluation-time-form";

export const metadata = { title: "Evaluaties" };

const PLAN_TONE: Record<Planning, string> = { te_krap: "bg-red-100 text-red-800", precies_goed: "bg-emerald-100 text-emerald-800", ruim: "bg-sky-100 text-sky-800" };
const PLAN_SHORT: Record<Planning, string> = { te_krap: "te krap", precies_goed: "precies goed", ruim: "ruim" };

export default async function EvaluatiesPage() {
  const db = getDb();
  const [list, setting] = await Promise.all([listEvaluations(db), getSetting(db, "evaluation")]);
  const s = summarize(list);
  const groups = groupBySpecs(list);
  const withoutSpecs = list.filter((r) => !r.specs?.treden).length;
  const emojiFor = (avg: number | null) => (avg ? RATINGS[Math.min(4, Math.max(0, Math.round(avg) - 1))].emoji : "");
  const daysText = (g: { avgDays: number | null; minDays: number | null; maxDays: number | null }) =>
    g.avgDays === null ? "—" : g.minDays !== g.maxDays ? `${g.avgDays.toLocaleString("nl-NL")} (${g.minDays}–${g.maxDays})` : `${g.avgDays.toLocaleString("nl-NL")}`;
  const avgEmoji = s.avg ? RATINGS[Math.min(4, Math.max(0, Math.round(s.avg) - 1))].emoji : null;
  const fmt = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" }) : "—");
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Evaluaties" />
      <Card title="Samenvatting">
        {s.n ? (
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <p className="text-stone-500">Projecten</p>
              <p className="text-xl font-semibold">{s.n}</p>
            </div>
            <div>
              <p className="text-stone-500">Gemiddeld</p>
              <p className="text-xl font-semibold">
                {avgEmoji} {s.avg?.toLocaleString("nl-NL")}
              </p>
            </div>
            {(Object.keys(PLANNING) as Planning[]).map((k) => (
              <div key={k}>
                <p className="text-stone-500">{PLANNING[k]}</p>
                <p className="text-xl font-semibold">{s.planning[k]}×</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-stone-500">Nog geen evaluaties. Op de avond van de laatste montagedag krijg je een melding om het project te beoordelen.</p>
        )}
      </Card>
      {list.length > 0 && (
        <Card title="Per soort trap">
          {groups.length ? (
            <ul className="divide-y divide-stone-100">
              {groups.map((g) => (
                <li key={g.key} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{g.key}</p>
                    <p className="text-xs text-stone-500">
                      {g.n} project{g.n === 1 ? "" : "en"} · gem. {daysText(g)} montagedag{g.avgDays === 1 ? "" : "en"}
                    </p>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {(Object.keys(PLANNING) as Planning[])
                        .filter((k) => g.planning[k])
                        .map((k) => (
                          <span key={k} className={`rounded px-1.5 py-0.5 text-xs ${PLAN_TONE[k]}`}>
                            {g.planning[k]}× {PLAN_SHORT[k]}
                          </span>
                        ))}
                    </span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-lg" title="Gemiddelde score">
                    {emojiFor(g.avgRating)} <span className="text-sm font-medium">{g.avgRating?.toLocaleString("nl-NL")}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">Nog geen projecten met bekende trapkenmerken.</p>
          )}
          <p className="mt-2 text-xs text-stone-500">
            Het aantal treden, de zijkanten en de verlichting worden automatisch uit de offerte gelezen. Klopt iets niet, pas het dan aan op de
            trajectpagina (kaart &ldquo;Trap&rdquo;).
            {withoutSpecs > 0 ? ` ${withoutSpecs} project${withoutSpecs === 1 ? "" : "en"} zonder kenmerken tel${withoutSpecs === 1 ? "t" : "len"} hier niet mee.` : ""}
          </p>
        </Card>
      )}
      {list.length > 0 && (
        <Card title="Per project">
          <ul className="divide-y divide-stone-100">
            {list.map((r) => {
              const rating = RATINGS.find((x) => x.value === r.e.rating);
              const plan = r.e.planning as Planning | null;
              return (
                <li key={r.e.id} className="py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/trajecten/${r.e.trajectId}/evaluatie`} className="font-medium hover:underline">
                        {r.customerName}
                      </Link>
                      <p className="text-xs text-stone-500">
                        {fmt(r.e.lastMontageDay)}
                        {r.city ? ` · ${r.city}` : ""} · #{r.number}
                        {r.e.montageDays ? ` · ${r.e.montageDays} dag${r.e.montageDays === 1 ? "" : "en"}` : ""}
                        {r.marginPerDay !== null ? ` · ${euro(r.marginPerDay)} marge/dag` : ""}
                      </p>
                      {r.specs && <p className="text-xs text-stone-500">{specsLabel(r.specs)}</p>}
                    </div>
                    <span className="flex shrink-0 items-center gap-2">
                      {plan && <span className={`rounded px-1.5 py-0.5 text-xs ${PLAN_TONE[plan]}`}>{PLANNING[plan]}</span>}
                      <span className="text-2xl" title={rating?.label}>
                        {rating?.emoji}
                      </span>
                    </span>
                  </div>
                  {r.e.note && <p className="mt-1 whitespace-pre-line text-stone-700">{r.e.note}</p>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card title="Tijdstip van de melding">
        <EvaluationTimeForm time={setting.time} />
      </Card>
    </div>
  );
}
