"use client";

import { useActionState } from "react";
import { saveEvaluationTimeAction } from "@/app/(app)/evaluaties/actions";

export function EvaluationTimeForm({ time }: { time: string }) {
  const [state, action, busy] = useActionState(saveEvaluationTimeAction, null);
  return (
    <form action={action} className="space-y-2 text-sm">
      <p className="text-stone-600">Op de laatste montagedag van een project krijg je om dit tijdstip een melding.</p>
      <div className="flex items-center gap-2">
        <input name="time" type="time" defaultValue={time} required className="rounded-lg border border-stone-300 bg-white px-3 py-2" />
        <button disabled={busy} className="rounded-lg bg-stone-900 px-3 py-2 text-white disabled:opacity-50">
          Opslaan
        </button>
      </div>
      {state && !state.ok && <p className="text-red-700">{state.error}</p>}
      {state?.ok && <p className="text-emerald-700">✓ {state.message}</p>}
    </form>
  );
}
