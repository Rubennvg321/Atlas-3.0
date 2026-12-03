import Link from "next/link";
import { getDb } from "@/db";
import { Card, PageHeader } from "@/components/server-ui";
import { listEvaluations, PLANNING, RATINGS, summarize, type Planning } from "@/server/evaluations";
import { getSetting } from "@/server/settings";
import { euroCents as euro } from "@/lib/format";
import { EvaluationTimeForm } from "@/components/evaluation-time-form";

export const metadata = { title: "Evaluaties" };

const PLAN_TONE: Record<Planning, string> = { te_krap: "bg-red-100 text-red-800", precies_goed: "bg-emerald-100 text-emerald-800", ruim: "bg-sky-100 text-sky-800" };

export default async function EvaluatiesPage() {
  const db = getDb();
  const [list, setting] = await Promise.all([listEvaluations(db), getSetting(db, "evaluation")]);
  const s = summarize(list);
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
