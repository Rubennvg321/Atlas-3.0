"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { readSpecsFromQuote, saveManualSpecs } from "@/server/traject-specs";
import { DomainError, NotFoundError } from "@/server/errors";

type Result = { ok: true; message?: string } | { ok: false; error: string };

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : Number(s);
};

function refresh(trajectId: string) {
  revalidatePath(`/trajecten/${trajectId}`);
  revalidatePath(`/trajecten/${trajectId}/evaluatie`);
  revalidatePath("/evaluaties");
}

export async function saveSpecsAction(_prev: Result | null, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const trajectId = String(fd.get("trajectId") ?? "");
  try {
    await saveManualSpecs(
      getDb(),
      trajectId,
      {
        treden: num(fd.get("treden")),
        stootborden: num(fd.get("stootborden")),
        wangen: Number(fd.get("wangen") ?? 0),
        verlichting: fd.get("verlichting") === "on",
        lampen: num(fd.get("lampen")),
        leuning: fd.get("leuning") === "on",
        openTrap: fd.get("openTrap") === "on",
      },
      user.id,
    );
  } catch (e) {
    return { ok: false, error: e instanceof DomainError ? e.message : "Opslaan is niet gelukt. Probeer het opnieuw." };
  }
  refresh(trajectId);
  return { ok: true, message: "Opgeslagen." };
}

export async function readSpecsAction(_prev: Result | null, fd: FormData): Promise<Result> {
  await requireUser();
  const trajectId = String(fd.get("trajectId") ?? "");
  try {
    await readSpecsFromQuote(getDb(), trajectId, { force: true });
  } catch (e) {
    if (e instanceof NotFoundError) return { ok: false, error: "De offerte-PDF is niet gevonden in WeFact." };
    return { ok: false, error: e instanceof DomainError ? e.message : "Inlezen is niet gelukt. Probeer het later opnieuw." };
  }
  refresh(trajectId);
  return { ok: true, message: "Opnieuw uit de offerte gelezen." };
}
