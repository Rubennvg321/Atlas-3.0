"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { saveEvaluation } from "@/server/evaluations";
import { getSetting, setSetting } from "@/server/settings";
import { DomainError } from "@/server/errors";

type Result = { ok: true; message?: string } | { ok: false; error: string };

export async function saveEvaluationAction(_prev: Result | null, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const trajectId = String(fd.get("trajectId") ?? "");
  try {
    await saveEvaluation(getDb(), {
      trajectId,
      rating: Number(fd.get("rating")),
      planning: (fd.get("planning") as string) || null,
      note: (fd.get("note") as string) || null,
      userId: user.id,
    });
  } catch (e) {
    return { ok: false, error: e instanceof DomainError ? e.message : "Opslaan is niet gelukt. Probeer het opnieuw." };
  }
  revalidatePath(`/trajecten/${trajectId}`);
  revalidatePath("/evaluaties");
  return { ok: true, message: "Opgeslagen. Bedankt!" };
}

export async function saveEvaluationTimeAction(_prev: Result | null, fd: FormData): Promise<Result> {
  await requireUser();
  const time = String(fd.get("time") ?? "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, error: "Vul een tijd in, bijvoorbeeld 19:30." };
  const db = getDb();
  await setSetting(db, "evaluation", { ...(await getSetting(db, "evaluation")), time });
  revalidatePath("/evaluaties");
  return { ok: true, message: `Opgeslagen: de melding komt om ${time}.` };
}
