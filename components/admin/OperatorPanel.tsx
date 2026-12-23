"use client";

/* eslint-disable @next/next/no-img-element */
import { Fragment } from "react";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { formatDates, type Keystone, type KeystonePhase, type Operator } from "@/lib/keystones";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/ui/tooltip";
import { Button as UiButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MediaView } from "@/components/nfc/themed";
import { Badge, Panel } from "./ui";

export type AdminKeystone = Keystone & { memberCount: number; phase: KeystonePhase | null };
export function PhaseBadge({ phase }: { phase: KeystonePhase }) {
  return phase === "live" ? <Badge tone="good">Live</Badge> : phase === "upcoming" ? <Badge tone="warn">Upcoming</Badge> : <Badge>Past</Badge>;
}

/**
 * The console's top bar: one dropdown picks the operator, the one beside it
 * picks which of its keystones to set up (newest first) or starts a new one.
 * The operator's member-page appearance lives in the Customize tab.
 */
export default function OperatorPanel({
  operators,
  operator,
  keystones,
  allKeystones,
  selected,
  onOperator,
  onAddOperator,
  onSelect,
  onCreate,
}: {
  operators: Operator[];
  operator: Operator;
  /** The selected operator's keystones. */
  keystones: AdminKeystone[];
  /** Everyone's, for counts and avatar colors in the dropdown. */
  allKeystones: AdminKeystone[];
  selected: string | null;
  onOperator: (id: string) => void;
  onAddOperator: () => void;
  onSelect: (slug: string) => void;
  onCreate: () => void;
}) {
  const sorted = newestFirst(keystones);

  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-3">
        <OperatorPicker operators={operators} value={operator.id} keystones={allKeystones} onChange={onOperator} onAdd={onAddOperator} />
        <KeystonePicker keystones={sorted} value={selected} operatorName={operator.name} onChange={onSelect} onAdd={onCreate} />
      </div>
    </Panel>
  );
}

/** Dropdown of the operator's keystones: the selected one on the button, all of them (and "New keystone") in the menu. */
function KeystonePicker({
  keystones,
  value,
  operatorName,
  onChange,
  onAdd,
}: {
  keystones: AdminKeystone[];
  value: string | null;
  operatorName: string;
  onChange: (slug: string) => void;
  onAdd: () => void;
}) {
  const current = keystones.find((k) => k.slug === value);
  const active = keystones.filter((k) => !k.archivedAt);
  const archived = keystones.filter((k) => k.archivedAt);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <UiButton variant="outline" className="h-auto min-w-[260px] justify-start gap-3 px-3 py-2 text-left" aria-label="Keystone">
          {current ? <Thumb keystone={current} className="size-9 rounded-md" /> : <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground"><PlusIcon className="size-4" /></span>}
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-normal text-muted-foreground"><Tip text="The keystone you're working on. Open the list to switch, or to make a new one."><span>Keystone</span></Tip></span>
            <span className="block truncate text-sm font-semibold">{current?.name ?? (keystones.length ? "Choose a keystone" : "None yet")}</span>
          </span>
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </UiButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{operatorName}&apos;s keystones</DropdownMenuLabel>
        <div className="max-h-96 overflow-y-auto">
          {keystones.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">{operatorName} hasn&apos;t issued a keystone yet.</p>
          ) : (
            // Archived ones last, under their own label.
            [...active, ...archived].map((k, i) => (
              <Fragment key={k.slug}>
              {i === active.length && <DropdownMenuLabel className="mt-1 text-xs font-normal text-muted-foreground">Archived</DropdownMenuLabel>}
              <DropdownMenuItem onSelect={() => onChange(k.slug)} className={cn("gap-3", k.archivedAt && "opacity-70")}>
                <Thumb keystone={k} className="size-8 rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{k.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[formatDates(k), k.token.address ? `${k.memberCount} members` : "No contract"].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {!k.archivedAt && k.phase && k.phase !== "past" && <PhaseBadge phase={k.phase} />}
                {k.slug === value && <CheckIcon />}
              </DropdownMenuItem>
              </Fragment>
            ))
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onAdd}>
          <PlusIcon />
          New keystone
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Dropdown of operators: the current one on the button, the rest (and "New operator") in the menu. */
function OperatorPicker({
  operators,
  value,
  keystones,
  onChange,
  onAdd,
}: {
  operators: Operator[];
  value: string;
  keystones: AdminKeystone[];
  onChange: (id: string) => void;
  onAdd: () => void;
}) {
  const current = operators.find((o) => o.id === value);
  const count = (id: string) => keystones.filter((k) => k.operatorId === id).length;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <UiButton variant="outline" className="h-auto min-w-[240px] justify-start gap-3 px-3 py-2 text-left" aria-label="Operator">
          {current && <Avatar operator={current} keystones={keystones} />}
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-normal text-muted-foreground"><Tip text="The creator, community or brand that issues keystones. Open the list to switch, or to add one."><span>Operator</span></Tip></span>
            <span className="block truncate text-sm font-semibold">{current?.name ?? "Choose an operator"}</span>
          </span>
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </UiButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Operators</DropdownMenuLabel>
        <div className="max-h-80 overflow-y-auto">
          {operators.map((o) => {
            const n = count(o.id);
            return (
              <DropdownMenuItem key={o.id} onSelect={() => onChange(o.id)} className="gap-3">
                <Avatar operator={o} keystones={keystones} small />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {n} keystone{n === 1 ? "" : "s"}
                  </span>
                </span>
                {o.id === value && <CheckIcon />}
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onAdd}>
          <PlusIcon />
          New operator
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Avatar({ operator, keystones, small = false }: { operator: Operator; keystones: AdminKeystone[]; small?: boolean }) {
  const swatch = keystones.find((k) => k.operatorId === operator.id)?.palette ?? ["#3a3a3a", "#1f1f1f"];
  return (
    <span
      className={cn("flex shrink-0 items-center justify-center font-semibold text-white", small ? "size-8 rounded-full overflow-hidden text-xs" : "size-9 rounded-full overflow-hidden text-sm")}
      style={{ background: `linear-gradient(135deg, ${swatch[0]}, ${swatch[1]})` }}
    >
      {operator.appearance?.icon ? <MediaView media={operator.appearance.icon} className="h-full w-full object-cover" /> : operator.name.replace(/[^a-z0-9]/gi, "").charAt(0).toUpperCase() || "•"}
    </span>
  );
}

/**
 * Newest first. Keystones created before creation dates were recorded have none;
 * they come after dated ones, latest-added first (the store keeps creation order).
 */
export function newestFirst<K extends Pick<Keystone, "createdAt">>(keystones: K[]): K[] {
  return keystones
    .map((k, i) => ({ k, i }))
    .sort((a, b) => (b.k.createdAt ?? "").localeCompare(a.k.createdAt ?? "") || b.i - a.i)
    .map(({ k }) => k);
}

/** The keystone's artwork still (or its colors when there's no artwork yet). */
function Thumb({ keystone, className }: { keystone: AdminKeystone; className: string }) {
  return (
    <span
      className={`block shrink-0 overflow-hidden ${className}`}
      style={{ background: `linear-gradient(135deg, ${keystone.palette[0]}, ${keystone.palette[1]})` }}
    >
      {keystone.tokenImage && <img src={keystone.tokenImage} alt="" loading="lazy" className="h-full w-full object-cover" />}
    </span>
  );
}
