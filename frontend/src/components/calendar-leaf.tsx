/** A day torn off a desk calendar: month on top, the day large underneath. */
export function CalendarLeaf({ at }: { at: string }) {
  const day = new Date(at);
  return (
    <time dateTime={at} className="paper grid w-11 shrink-0 overflow-hidden rounded-md text-center shadow-none">
      <span className="bg-[oklch(0.4_0.07_160)] py-0.5 text-[0.6875rem] leading-tight font-semibold text-[oklch(0.97_0.02_90)]">{new Intl.DateTimeFormat("en-IE", { month: "short" }).format(day)}</span>
      <span className="py-0.5 text-lg leading-tight font-semibold tabular-nums">{day.getDate()}</span>
    </time>
  );
}
