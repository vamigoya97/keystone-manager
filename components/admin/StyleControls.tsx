"use client";

import { Slider } from "@/components/ui/slider";
import { HelpLabel } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type RangeControl = { label: string; value: number; unit: string; min: number; max: number; standard: number; onChange: (v: number) => void };
/** `color` undefined means the standard color; picking one sets it, Standard clears it. */
export type ColorControl = { label: string; color?: string; standard: string; onColor: (c: string | undefined) => void };
/** A small set of named options (e.g. Column / Row); the standard one reads as the default. */
export type ChoiceControl = { label: string; choice: string; standard: string; options: { value: string; label: string }[]; onChoice: (v: string) => void };
export type StyleGroup = { title?: string; fields: (RangeControl | ColorControl | ChoiceControl)[] };

/** What each control does, by "Group label", else by label: the same wording wherever it appears. */
const HELP: Record<string, string> = {
  "Background color": "The page's color, seen behind the background image or clip, or on its own without one.",
  "Text color": "The color of the text on this page.",
  "Description color": "The color of the description text in this drop's vault.",
  "Dial look": "The ring around the edge. None hides it.",
  "Dial color": "The ring's color.",
  "Dial opacity": "How solid the ring is. Lower lets the page show through.",
  Opacity: "How solid the background image or clip is. Lower lets the page color show through.",
  Saturation: "How strong the background's colors are. 0% is black and white.",
  Darken: "Dims the background so text is easier to read.",
  Thickness: "How wide the ring's line is.",
  "Distance from edge": "The space between the ring and the item.",
  Shadow: "How strong the shadow under it is. 0% removes it.",
  "Corner radius": "How round the corners are. 0 is square.",
  "Border width": "How thick the border around the logo is. 0 removes it.",
  "Border color": "The color of the border around the logo.",
  Shape: "The card's width to its height.",
  "Keystone size": "The keystone's width, as a share of the screen's width.",
  "Card size": "How large each drop card is on the screen.",
  Size: "How large each keystone is on the page.",
  Direction: "Stack them in a column or set them side by side in a row.",
  "X (left ↔ right)": "Moves it left or right from its usual place.",
  "Y (up ↕ down)": "Moves it up or down from its usual place.",
  Padding: "The space kept clear at the sides of the screen.",
  Spacing: "The space between one and the next.",
};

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
            const help = HELP[name] ?? HELP[f.label];
            const title = <span className="font-medium"><HelpLabel help={help} subtle>{f.label}</HelpLabel></span>;
            return "onChoice" in f ? (
              <div key={f.label} className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs">
                {title}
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
                {title}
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
                  {title}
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
