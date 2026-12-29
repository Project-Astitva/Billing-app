import { Avatar } from "primereact/avatar";
import { cn } from "@/lib/utils";

/** A small badge with someone's initials (PrimeReact Avatar), used next to names. */
export function Initials({ name, className }: { name: string; className?: string }) {
  const letters =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return <Avatar label={letters} aria-hidden className={cn("shrink-0 text-xs font-bold", className)} />;
}
