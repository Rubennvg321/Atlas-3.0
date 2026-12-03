"use client";

import { useActionState, useEffect, useState } from "react";
import { readSpecsAction, saveSpecsAction } from "@/app/(app)/trajecten/specs-actions";
import { Field, FormMessage, Input, Select, SubmitButton } from "./ui";

export interface TrapSpecsView {
  treden: number | null;
  stootborden: number | null;
  wangen: number;
  verlichting: boolean;
  lampen: number | null;
  leuning: boolean;
  openTrap: boolean;
  extras: string[];
  source: string;
  quoteNumber: string | null;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-0.5">
      <dt className="text-stone-500">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

export function TrapSpecs({ trajectId, specs, hasQuote }: { trajectId: string; specs: TrapSpecsView | null; hasQuote: boolean }) {
  const [editing, setEditing] = useState(false);
  const [saveState, save] = useActionState(saveSpecsAction, null);
  const [readState, read] = useActionState(readSpecsAction, null);
  const yes = (b: boolean) => (b ? "Ja" : "Nee");
  // Na opslaan terug naar het overzicht (bij een fout blijft het formulier open).
  useEffect(() => {
    if (saveState?.ok) setEditing(false);
  }, [saveState]);

  if (editing) {
    return (
      <form action={save} className="space-y-3 text-sm">
        <input type="hidden" name="trajectId" value={trajectId} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Treden">
            <Input name="treden" type="number" inputMode="numeric" min={0} max={60} defaultValue={specs?.treden ?? ""} />
          </Field>
          <Field label="Stootborden">
            <Input name="stootborden" type="number" inputMode="numeric" min={0} max={60} defaultValue={specs?.stootborden ?? ""} />
          </Field>
          <Field label="Zijkanten (wangen)">
            <Select name="wangen" defaultValue={String(specs?.wangen ?? 0)}>
              <option value="0">Geen</option>
              <option value="1">1 zijkant</option>
              <option value="2">2 zijkanten</option>
            </Select>
          </Field>
          <Field label="Aantal lampjes">
            <Input name="lampen" type="number" inputMode="numeric" min={0} max={100} defaultValue={specs?.lampen ?? ""} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="verlichting" defaultChecked={specs?.verlichting} /> Verlichting
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="leuning" defaultChecked={specs?.leuning} /> Leuning
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="openTrap" defaultChecked={specs?.openTrap} /> Open trap
          </label>
        </div>
        <FormMessage state={saveState} />
        <div className="flex gap-2">
          <SubmitButton pendingText="Opslaan…">Opslaan</SubmitButton>
          <button type="button" className="text-sm text-stone-600 underline" onClick={() => setEditing(false)}>
            Annuleren
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-2 text-sm">
      {specs ? (
        <>
          <dl>
            <Row label="Treden" value={specs.treden ? String(specs.treden) : "onbekend"} />
            {specs.stootborden !== null && <Row label="Stootborden" value={String(specs.stootborden)} />}
            <Row label="Zijkanten" value={specs.wangen ? String(specs.wangen) : "Geen"} />
            <Row label="Verlichting" value={specs.verlichting ? (specs.lampen ? `Ja, ${specs.lampen} lampjes` : "Ja") : "Nee"} />
            <Row label="Leuning" value={yes(specs.leuning)} />
            {specs.openTrap && <Row label="Open trap" value="Ja" />}
          </dl>
          {specs.extras.length > 0 && <p className="text-stone-600">Verder: {specs.extras.join(", ")}</p>}
          <p className="text-xs text-stone-500">
            {specs.source === "handmatig" ? "Met de hand ingevuld." : `Gelezen uit offerte ${specs.quoteNumber ?? ""}`.trim() + "."}
          </p>
        </>
      ) : (
        <p className="text-stone-500">
          {hasQuote ? "Nog niet uit de offerte gelezen. Dit gebeurt vanzelf binnen ongeveer een kwartier." : "Nog geen offerte gekoppeld. Je kunt de kenmerken ook zelf invullen."}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="text-xs text-stone-600 underline" onClick={() => setEditing(true)}>
          {specs ? "Aanpassen" : "Zelf invullen"}
        </button>
        {hasQuote && (
          <form action={read}>
            <input type="hidden" name="trajectId" value={trajectId} />
            <SubmitButton variant="ghost" className="!px-0 !py-0 text-xs text-stone-600 underline" pendingText="Bezig met lezen…">
              Opnieuw uit offerte lezen
            </SubmitButton>
          </form>
        )}
      </div>
      <FormMessage state={readState} />
    </div>
  );
}
