import { useId, type ReactNode } from "react";

import { cn } from "@/lib/cn";

/** An on/off switch. The real checkbox lies invisibly on top, so keyboard, touch and screen readers get a native control. */
export function Switch({
  label,
  checked,
  disabled,
  describedBy,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  describedBy?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <span className="relative inline-flex h-6 w-10 shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={describedBy}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      <span
        aria-hidden
        className={cn(
          "absolute inset-0 rounded-full border border-hairline-strong bg-surface-3 transition-colors duration-150 peer-checked:border-accent peer-checked:bg-accent peer-disabled:opacity-50",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
          "after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-muted after:transition-[transform,background-color] after:duration-150 peer-checked:after:translate-x-4 peer-checked:after:bg-accent-fg motion-reduce:after:transition-none",
        )}
      />
    </span>
  );
}

/** A setting on one line: what it does on the left, its switch on the right. */
export function SwitchRow({ label, hint, checked, onChange }: { label: string; hint: ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  const hintId = useId();
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-3.5">
      <span>
        <span className="block font-medium" aria-hidden>
          {label}
        </span>
        <span id={hintId} className="mt-0.5 block text-[0.8125rem] text-muted">
          {hint}
        </span>
      </span>
      <Switch label={label} describedBy={hintId} checked={checked} onChange={onChange} />
    </div>
  );
}
