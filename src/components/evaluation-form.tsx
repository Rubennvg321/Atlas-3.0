"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { saveEvaluationAction } from "@/app/(app)/evaluaties/actions";

const RATINGS = [
  { value: 1, emoji: "😫", label: "Slecht", on: "bg-red-500 border-red-600", off: "border-red-200 bg-red-50" },
  { value: 2, emoji: "🙁", label: "Matig", on: "bg-orange-400 border-orange-500", off: "border-orange-200 bg-orange-50" },
  { value: 3, emoji: "😐", label: "Oké", on: "bg-yellow-400 border-yellow-500", off: "border-yellow-200 bg-yellow-50" },
  { value: 4, emoji: "🙂", label: "Goed", on: "bg-lime-400 border-lime-500", off: "border-lime-200 bg-lime-50" },
  { value: 5, emoji: "😄", label: "Top", on: "bg-green-500 border-green-600", off: "border-green-200 bg-green-50" },
];
const PLANNING = [
  { value: "te_krap", label: "Te krap" },
  { value: "precies_goed", label: "Precies goed" },
  { value: "ruim", label: "Ruim" },
];

export function EvaluationForm({
  trajectId,
  initial,
}: {
  trajectId: string;
  initial: { rating: number; planning: string | null; note: string | null } | null;
}) {
  const [state, action, busy] = useActionState(saveEvaluationAction, null);
  const [rating, setRating] = useState<number | null>(initial?.rating ?? null);
  const [planning, setPlanning] = useState<string | null>(initial?.planning ?? null);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="trajectId" value={trajectId} />
      <input type="hidden" name="rating" value={rating ?? ""} />
      <input type="hidden" name="planning" value={planning ?? ""} />
      <div>
        <p className="mb-2 text-sm font-medium">Hoe is dit project bevallen?</p>
        <div className="grid grid-cols-5 gap-2">
          {RATINGS.map((r) => (
            <button
              key={r.value}
              type="button"
              aria-pressed={rating === r.value}
              onClick={() => setRating(r.value)}
              className={`flex flex-col items-center rounded-xl border-2 py-2 transition ${rating === r.value ? `${r.on} scale-105 text-white shadow` : r.off}`}
            >
              <span className="text-3xl leading-none sm:text-4xl" aria-hidden>
                {r.emoji}
              </span>
              <span className={`mt-1 text-xs ${rating === r.value ? "font-semibold" : "text-stone-600"}`}>{r.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">
          Hoe was de planning? <span className="font-normal text-stone-500">(optioneel)</span>
        </p>
        <div className="grid grid-cols-3 gap-2">
          {PLANNING.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={planning === p.value}
              onClick={() => setPlanning(planning === p.value ? null : p.value)}
              className={`rounded-lg border px-2 py-2 text-sm ${planning === p.value ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-medium">
          Notitie <span className="font-normal text-stone-500">(optioneel)</span>
        </span>
        <textarea
          name="note"
          rows={4}
          defaultValue={initial?.note ?? ""}
          placeholder="Bijv. trap was lastiger dan gedacht, 2 uur uitgelopen; volgende keer een halve dag extra plannen."
          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
        />
      </label>
      {state && !state.ok && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && (
        <p className="text-sm text-emerald-700">
          ✓ {state.message}{" "}
          <Link href={`/trajecten/${trajectId}`} className="underline">
            Terug naar het traject
          </Link>
        </p>
      )}
      <button disabled={busy || rating === null} className="w-full rounded-lg bg-stone-900 px-4 py-3 text-white disabled:opacity-40">
        {busy ? "Bezig…" : initial ? "Evaluatie bijwerken" : "Opslaan"}
      </button>
    </form>
  );
}
