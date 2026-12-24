"use client";

import { useActionState, useTransition } from "react";
import { dismissReviewAction, linkReviewAction } from "@/app/actions";
import { Button, FormMessage, Select, SubmitButton } from "./ui";

export function LinkReviewForm({ reviewId, options, suggested }: { reviewId: string; options: { id: string; label: string }[]; suggested: string | null }) {
  const [state, action] = useActionState(linkReviewAction, null);
  const [pending, start] = useTransition();
  return (
    <form action={action} className="mt-1 flex flex-wrap items-center gap-2">
      <input type="hidden" name="reviewId" value={reviewId} />
      <Select name="trajectId" required className="min-w-0 flex-1 py-1 text-sm" defaultValue={suggested ?? ""}>
        <option value="" disabled>
          Kies het traject…
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.id === suggested ? "Voorstel: " : ""}
            {o.label}
          </option>
        ))}
      </Select>
      <SubmitButton variant="secondary" className="px-2.5 py-1 text-xs">
        Koppelen
      </SubmitButton>
      <Button
        type="button"
        variant="ghost"
        className="px-2.5 py-1 text-xs"
        disabled={pending}
        onClick={() => start(async () => void (await dismissReviewAction(reviewId)))}
      >
        Geen klant
      </Button>
      <FormMessage state={state} />
    </form>
  );
}
