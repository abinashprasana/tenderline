import { cn } from "@/lib/cn";

/** Small pictures from the sorting office for empty screens. The title beside them says it all, so they are decorative. */
function Picture({ name, className }: { name: string; className?: string }) {
  return <img src={`/art/empty-${name}.webp`} alt="" className={cn("h-28 w-36 object-contain", className)} />;
}

/** A clear letter tray: everything is decided. */
export const AllDone = () => <Picture name="tray" />;
/** The lamp is on: something is watching on your behalf. */
export const Watching = () => <Picture name="lamp" />;
/** An empty rack: nothing in the pipeline yet. */
export const EmptyBoard = () => <Picture name="rack" />;
/** A blank desk calendar. */
export const EmptyCalendar = () => <Picture name="calendar" />;
/** A magnifying glass over a letter. */
export const NoResults = () => <Picture name="search" />;
/** A closed ledger. */
export const EmptyLog = () => <Picture name="ledger" />;
/** A sack of post: where notices come from. */
export const PostSack = () => <Picture name="sack" />;
/** A letter that has been round the houses: page not found. */
export const LostLetter = () => <Picture name="lost" className="h-36 w-44" />;
