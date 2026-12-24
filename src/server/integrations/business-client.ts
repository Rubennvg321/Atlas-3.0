import { googleFetch } from "./google-oauth";

/** Een review zoals de Google Business Profile API hem geeft. */
export interface GoogleReview {
  reviewId: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string; // ONE … FIVE
  comment?: string;
  createTime: string;
  updateTime?: string;
}

export interface BusinessClient {
  /** Alle reviews van alle vestigingen van het bedrijfsprofiel, nieuwste eerst. */
  reviews(): Promise<GoogleReview[]>;
}

/** Max. aantal pagina's (van 50) per vestiging per ronde. */
const MAX_PAGES = 20;

export function liveBusiness(token: string): BusinessClient {
  return {
    async reviews() {
      const out: GoogleReview[] = [];
      const acc = await googleFetch<{ accounts?: { name: string }[] }>(token, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
      for (const a of acc.accounts ?? []) {
        let locToken: string | undefined;
        do {
          const p = new URLSearchParams({ readMask: "name,title", pageSize: "100" });
          if (locToken) p.set("pageToken", locToken);
          const locs = await googleFetch<{ locations?: { name: string }[]; nextPageToken?: string }>(
            token,
            `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?${p}`,
          );
          for (const l of locs.locations ?? []) {
            // Reviews zitten nog in de oude v4-API: accounts/{a}/locations/{l}/reviews
            const path = `${a.name}/${l.name}`;
            let pageToken: string | undefined;
            let pages = 0;
            do {
              const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc" });
              if (pageToken) q.set("pageToken", pageToken);
              const r = await googleFetch<{ reviews?: GoogleReview[]; nextPageToken?: string }>(token, `https://mybusiness.googleapis.com/v4/${path}/reviews?${q}`);
              out.push(...(r.reviews ?? []));
              pageToken = r.nextPageToken;
            } while (pageToken && ++pages < MAX_PAGES);
          }
          locToken = locs.nextPageToken;
        } while (locToken);
      }
      return out;
    },
  };
}
