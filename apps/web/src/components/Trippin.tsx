import type { ExternalLink } from "@/lib/types";
import { Ic, Tag } from "./ui";

/** "Planned in Trippin" while it's linked, "Was linked to Trippin" once it's a normal event again. */
export function TrippinTag({ link }: { link: ExternalLink | null }) {
  if (!link || link.source !== "trippin") return null;
  return (
    <Tag quiet icon="trip">
      {link.linked ? "Planned in Trippin" : "Was linked to Trippin"}
    </Tag>
  );
}

/** Opens the trip. Nothing if it isn't linked any more. */
export function TripPlanLink({ link, className = "btn2", label = "Trip plan" }: { link: ExternalLink | null; className?: string; label?: string }) {
  if (!link?.linked || !link.url) return null;
  return (
    <a href={link.url} target="_blank" rel="noreferrer" className={className} title="Open the trip in Trippin (new tab)">
      <Ic n="trip" s={20} />
      {label}
    </a>
  );
}
