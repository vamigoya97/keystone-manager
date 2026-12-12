"use client";

import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

export type RangeControl = { label: string; value: number; unit: string; min: number; max: number; standard: number; onChange: (v: number) => void };
/** `color` undefined means the standard color; picking one sets it, Standard clears it. */
export type ColorControl = { label: string; color?: string; standard: string; onColor: (c: string | undefined) => void };
/** A small set of named options (e.g. Column / Row); the standard one reads as the default. */
export type ChoiceControl = { label: string; choice: string; standard: string; options: { value: string; label: string }[]; onChoice: (v: string) => void };
export type StyleGroup = { title?: string; fields: (RangeControl | ColorControl | ChoiceControl)[] };

/**
 * The console's styling controls (operator Appearance, keystone Customize):
 * sliders and color pickers in titled groups. A value at its default reads
 * "Standard", and Back to standard resets the whole set.
 */
export default function StyleControls({ groups, onReset, className = "w-[232px]" }: { groups: StyleGroup[]; onReset?: () => void; className?: string }) {
  return (
    <div className={cn("grid gap-3", className)}>
      {groups.map((g, i) => (
        <fieldset key={g.title ?? i} className="grid gap-1">
          {g.title && <legend className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.title}</legend>}
          {g.fields.map((f) => {
            const name = g.title ? `${g.title} ${f.label.toLowerCase()}` : f.label;
            return "onChoice" in f ? (
              <div key={f.label} className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs">
                <span className="font-medium">{f.label}</span>
                <span role="radiogroup" aria-label={name} className="flex max-w-full flex-wrap rounded-md border border-input p-0.5">
                  {f.options.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={f.choice === o.value}
                      onClick={() => f.onChoice(o.value)}
                      className={cn("rounded px-2.5 py-1 transition-colors", f.choice === o.value ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
                    >
                      {o.label}
                    </button>
                  ))}
                </span>
              </div>
            ) : "onColor" in f ? (
              <div key={f.label} className="flex items-center justify-between gap-2 py-1 text-xs">
                <span className="font-medium">{f.label}</span>
                <span className="flex items-center gap-2">
                  {f.color ? (
                    <button type="button" onClick={() => f.onColor(undefined)} className="text-muted-foreground underline underline-offset-4 hover:text-foreground" aria-label={`Reset ${name} to standard`}>
                      Standard
                    </button>
                  ) : null}
                  <span className="font-mono tabular-nums text-muted-foreground">{f.color ?? "Standard"}</span>
                  <input
                    type="color"
                    value={(f.color ?? f.standard).toLowerCase()}
                    onChange={(e) => f.onColor(e.target.value.toUpperCase())}
                    aria-label={name}
                    className="size-6 cursor-pointer rounded border border-input bg-transparent p-0.5"
                  />
                </span>
              </div>
            ) : (
              <div key={f.label} className="grid gap-0.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">{f.label}</span>
                  <span className="tabular-nums text-muted-foreground">{f.value === f.standard ? "Standard" : `${f.value}${f.unit}`}</span>
                </div>
                <Slider className="py-2" min={f.min} max={f.max} value={[f.value]} onValueChange={([v]) => f.onChange(v)} aria-label={name} />
              </div>
            );
          })}
        </fieldset>
      ))}
      {onReset && (
        <button type="button" onClick={onReset} className="justify-self-start text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Back to standard
        </button>
      )}
    </div>
  );
}
