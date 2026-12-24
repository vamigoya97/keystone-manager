"use client";

import GlowBars from "@/components/GlowBars";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { signIn } from "@/lib/signIn";
import {
  slugify,
  type Keystone,
  type ItemBatch,
  type Member,
  type Operator,
} from "@/lib/keystones";
import type { PassContent, PassMetadata } from "@/lib/passMetadata";
import type { NetworkId } from "@/lib/networks";
import { CheckCircle2Icon, ExternalLinkIcon, LogOutIcon, MailIcon } from "lucide-react";
import { Button as UiButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { HelpLabel, Tip } from "@/components/ui/tooltip";
import { Badge, Button, ConsoleRoot, Field, Notice, TabBar, shortAddr, useAdminApi } from "./ui";
import DropsTab from "./DropsTab";
import DetailsTab from "./DetailsTab";
import CustomizeTab from "./CustomizeTab";
import ItemsTab from "./ItemsTab";
import OperatorPanel, { PhaseBadge, newestFirst, type AdminKeystone } from "./OperatorPanel";
import OperatorAppearance from "./OperatorAppearance";
import { OperatorWalletsMenu, type OperatorWalletMap } from "./OperatorWallets";
import { ArchivedNotice, DeleteKeystone, KeystoneActions } from "./KeystoneLifecycle";

export type Detail = {
  keystone: Keystone;
  tokenStats: {
    name: string | null;
    totalSupply: string | null;
    explorerUrl: string;
    onchain: (PassMetadata & {
      frozen: boolean;
      /** null when the contract predates the transfer lock. */
      transferable: boolean | null;
      transferRuleFrozen: boolean | null;
    }) | null;
  } | null;
  members: Member[];
  /** What this keystone would commit on chain now, from its saved Details (or why it can't). */
  pass: PassContent | { error: string };
  /** Networks its operator may deploy a contract to. */
  deployNetworks: NetworkId[];
};

const TABS = ["Details", "Drops", "Customize", "Chips"] as const;
type Tab = (typeof TABS)[number];
const TAB_HELP: Record<Tab, string> = {
  Details: "The keystone's name, link, description, traits and artwork, and its contract.",
  Chips: "Links for your chips, which ones are set or aligned, and the member behind each.",
  Drops: "What members find in the vault: photos, clips, audio notes and QR codes, sent in drops.",
  Customize: "How the keystone, its drop cards and each member page look.",
};
/** A new keystone has only Details until its first save. */
const DRAFT_TABS = ["Details"] as const satisfies readonly Tab[];

const OPERATOR_KEY = "operator.selected";

/** The console at /manager: Privy sign-in and the operator check, then the console itself. */
export default function AdminApp() {
  const { ready, authenticated, login, logout, user } = usePrivy();
  const [gate, setGate] = useState<{ status?: number; message: string } | null>(null);

  // Privy still starting: the sign-in card, quiet, so nothing jumps when it is ready.
  if (!ready) return <Centered><SignInCard /></Centered>;

  if (!authenticated) {
    return (
      <Centered>
        <SignInCard onSignIn={() => signIn(login, "operator")} />
      </Centered>
    );
  }

  if (gate) {
    const who =
      user?.phone?.number || user?.email?.address || (user?.wallet?.address && shortAddr(user.wallet.address));
    return (
      <Centered>
        <div className="w-full max-w-sm text-center">
          <Logo />
          <h1 className="mt-6 text-xl font-semibold">
            {gate.status === 403 ? "Not an operator" : "Can't open the console"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {gate.status === 403 && user?.phone && user.email ? "This account also has a phone number, so it can't open the console. Sign in with an operator email that has no phone added." : gate.status === 403 ? `${who ?? "This account"} isn't on the operator list.` : gate.message}
          </p>
          <Button className="mt-8" onClick={() => logout()}>
            Sign out
          </Button>
        </div>
      </Centered>
    );
  }

  return (
    <ConsoleRoot>
      <OperatorConsole onSignOut={() => logout()} onGateError={setGate} signedInAs={user?.email?.address} />
    </ConsoleRoot>
  );
}

/**
 * The console once signed in: operators and their keystones, then the
 * selected keystone's tabs. All data comes through useAdminApi, so the design
 * lab can run it on sample data (AdminApiOverride).
 */
export function OperatorConsole({
  onSignOut,
  onGateError,
  signedInAs,
}: {
  onSignOut: () => void;
  /** The operator's email, shown while the console opens. */
  signedInAs?: string;
  /** The first load failed (not an operator, or the server is unreachable). */
  onGateError?: (error: { status?: number; message: string }) => void;
}) {
  const api = useAdminApi();

  const [operators, setOperators] = useState<Operator[] | null>(null);
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [keystones, setKeystones] = useState<AdminKeystone[]>([]);
  const [itemBatches, setItemBatches] = useState<ItemBatch[]>([]);
  const [wallets, setWallets] = useState<OperatorWalletMap>({});
  const [gateError, setGateError] = useState<{ status?: number; message: string } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  /** The selected keystone's setup (name, tabs, tab content), scrolled to when one is picked. */
  const setupRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>("Details");
  const [creating, setCreating] = useState(false);
  const [addingOperator, setAddingOperator] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /** A new keystone that isn't saved yet: it only exists here until Save details. */
  const [draft, setDraft] = useState<Keystone | null>(null);
  const loaded = useRef(false);

  const loadOverview = useCallback(async () => {
    try {
      const data = await api<{ operators: Operator[]; keystones: AdminKeystone[]; itemBatches: ItemBatch[]; wallets: OperatorWalletMap }>(
        "/api/admin/overview"
      );
      loaded.current = true;
      setOperators(data.operators);
      setKeystones(data.keystones);
      setItemBatches(data.itemBatches ?? []);
      setWallets(data.wallets ?? {});
      setGateError(null);
      setOperatorId((current) => {
        if (current && data.operators.some((o) => o.id === current)) return current;
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(OPERATOR_KEY);
        } catch {}
        return data.operators.find((o) => o.id === saved)?.id ?? data.operators[0]?.id ?? null;
      });
    } catch (e: any) {
      setGateError({ status: e.status, message: e.message });
      if (!loaded.current) onGateError?.({ status: e.status, message: e.message });
    }
  }, [api, onGateError]);

  const loadDetail = useCallback(
    async (slug: string) => {
      try {
        setDetail(await api<Detail>(`/api/admin/keystones/${slug}`));
      } catch (e: any) {
        setGateError({ status: e.status, message: e.message });
      }
    },
    [api]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const operator = operators?.find((o) => o.id === operatorId) ?? null;
  const operatorTokens = useMemo(() => newestFirst(keystones.filter((e) => e.operatorId === operatorId)), [keystones, operatorId]);

  // Keep the selected keystone inside the current operator.
  useEffect(() => {
    if (!operatorId) return;
    try {
      localStorage.setItem(OPERATOR_KEY, operatorId);
    } catch {}
    setSelected((s) => (s && operatorTokens.some((e) => e.slug === s) ? s : (operatorTokens.find((e) => !e.archivedAt) ?? operatorTokens[0])?.slug ?? null));
  }, [operatorId, operatorTokens]);

  useEffect(() => {
    if (selected) {
      setDetail(null);
      loadDetail(selected);
    } else setDetail(null);
  }, [selected, loadDetail]);

  /** Children call this after any mutation so lists + counts stay fresh. */
  const onChange = useCallback(
    (next?: Partial<Detail>) => {
      if (next) setDetail((d) => (d ? { ...d, ...next } : d));
      // A rename moves the keystone to a new slug: follow it (the selection effect reloads it).
      const slug = next?.keystone?.slug;
      if (slug && slug !== selected) setSelected(slug);
      else if (selected) loadDetail(selected);
      loadOverview();
    },
    [selected, loadDetail, loadOverview]
  );

  if (!operators) {
    return <Centered>{gateError ? <Notice tone="bad">{gateError.message}</Notice> : <Opening email={signedInAs} />}</Centered>;
  }


  const current: AdminKeystone | undefined = draft
    ? { ...draft, memberCount: 0, phase: null }
    : operatorTokens.find((e) => e.slug === selected);
  /** Leaving an unsaved new keystone asks first; returns whether to go on. */
  const leaveDraft = () => {
    if (!draft) return true;
    if (!confirm(`Discard "${draft.name}"? It hasn't been saved.`)) return false;
    setDraft(null);
    return true;
  };
  const shown: Detail | null = draft
    ? { keystone: draft, tokenStats: null, members: [], pass: { error: "Save details first" }, deployNetworks: [] }
    : detail;
  /** First Save details of a new keystone: create it, then save the rest of the form. */
  const saveDraft = async (form: Record<string, unknown> & { name: string }) => {
    if (!draft) throw new Error("Nothing to save");
    const slug = typeof form.slug === "string" && form.slug ? form.slug : draft.slug;
    await api("/api/admin/keystones", { method: "POST", json: { operatorId: draft.operatorId, name: form.name.trim() || draft.name, slug } });
    const saved = await api<Keystone>(`/api/admin/keystones/${slug}`, { method: "PATCH", json: { ...form, slug } });
    setDraft(null);
    await loadOverview();
    setSelected(saved.slug);
    return saved;
  };
  const setArchived = async (archived: boolean) => {
    if (!current) return;
    try {
      onChange({ keystone: await api<Keystone>(`/api/admin/keystones/${current.slug}`, { method: "PATCH", json: { archived } }) });
    } catch (e: any) {
      setGateError({ status: e.status, message: e.message });
    }
  };

  // ── Console ───────────────────────────────────────────────────
  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo small />
            <span className="text-sm font-semibold">Operator console</span>
            <Separator orientation="vertical" className="!h-5" />
            {operator && (
              <OperatorWalletsMenu
                key={operator.id}
                operator={operator}
                wallets={wallets[operator.id]}
                onSaved={(op) => {
                  setOperators((list) => list?.map((o) => (o.id === op.id ? op : o)) ?? list);
                  // Fresh balances for the new wallets, and the deploy form's network list.
                  onChange();
                }}
              />
            )}
          </div>
          <UiButton variant="ghost" size="sm" onClick={onSignOut}>
            <LogOutIcon />
            Sign out
          </UiButton>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {!operator ? (
          <Notice>
            No operators yet.{" "}
            <button onClick={() => setAddingOperator(true)} className="font-medium text-foreground underline underline-offset-4">
              Add one
            </button>{" "}
            to start issuing keystones.
          </Notice>
        ) : (
          <>
            <OperatorPanel
              operators={operators}
              operator={operator}
              keystones={operatorTokens}
              allKeystones={keystones}
              selected={draft ? null : selected}
              onOperator={(id) => leaveDraft() && setOperatorId(id)}
              onAddOperator={() => leaveDraft() && setAddingOperator(true)}
              onSelect={(slug) => {
                if (!leaveDraft()) return;
                setSelected(slug);
                // Bring the keystone's setup into view once it has rendered.
                requestAnimationFrame(() => {
                  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  setupRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
                });
              }}
              onCreate={() => leaveDraft() && setCreating(true)}
            />

            {current && (
              <div ref={setupRef} className="scroll-mt-20">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-sm text-muted-foreground">{operator.name}</div>
                    <div className="mt-1 flex items-center gap-2">
                      <h1 className="text-2xl font-semibold tracking-tight">{current.name}</h1>
                      {draft ? (
                        <Badge tone="warn">Not saved</Badge>
                      ) : current.archivedAt ? (
                        <Badge>Archived</Badge>
                      ) : (
                        current.phase && <PhaseBadge phase={current.phase} />
                      )}
                      {!draft && <KeystoneActions keystone={current} onChanged={(keystone) => onChange({ keystone })} onDelete={() => setDeleting(true)} />}
                    </div>
                    {draft ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Saved when you click Save details. Until then it&apos;s only in this window.{" "}
                        <button onClick={leaveDraft} className="underline underline-offset-4 hover:text-foreground">Discard</button>
                      </p>
                    ) : (
                    <Tip text="Opens the keystone's page as members see it." side="right">
                    <a
                      href={`/x/${current.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground"
                    >
                      /x/{current.slug}
                      <ExternalLinkIcon className="size-3" />
                    </a>
                    </Tip>
                    )}
                  </div>
                  <TabBar tabs={draft ? DRAFT_TABS : TABS} value={draft ? "Details" : tab} help={TAB_HELP} onChange={setTab} />
                </div>

                {!draft && current.archivedAt && <ArchivedNotice keystone={current} onRestore={() => setArchived(false)} onDelete={() => setDeleting(true)} />}

                {draft && shown ? (
                  <DetailsTab key={`draft-${draft.slug}`} detail={shown} onChange={onChange} onSaveNew={saveDraft} />
                ) : !detail ? (
                  <div className="flex h-64 items-center justify-center rounded-xl border text-muted-foreground"><GlowBars /></div>
                ) : tab === "Drops" ? (
                  <DropsTab detail={detail} onChange={onChange} />
                ) : tab === "Chips" ? (
                  <ItemsTab
                    key={detail.keystone.slug}
                    detail={detail}
                    operator={operator}
                    keystones={operatorTokens}
                    batches={itemBatches.filter((b) => b.operatorId === operator.id)}
                    onChange={onChange}
                    onItemsChange={loadOverview}
                  />
                ) : tab === "Details" ? (
                  <DetailsTab key={detail.keystone.slug} detail={detail} onChange={onChange} />
                ) : (
                  <>
                    {/* Items (how each thing looks, the same on every page) apart from pages (each page's background and layout). */}
                    <CustomizeTab key={detail.keystone.slug} detail={detail} onChange={onChange}>
                      {(k) => (
                        <OperatorAppearance
                          key={operator.id}
                          operator={operator}
                          keystones={operatorTokens}
                          onSaved={(updated) => setOperators((ops) => ops?.map((op) => (op.id === updated.id ? updated : op)) ?? null)}
                        >
                          {(o) => (
                            <>
                              <section aria-labelledby="customize-items-heading">
                                <h2 className="text-lg font-semibold tracking-tight">
                                  <HelpLabel help={`How the keystone artwork, its drop cards and ${operator.name}'s logo look, the same on every page they appear. The logo applies to all of ${operator.name}'s keystones.`}>
                                    <span id="customize-items-heading">Items</span>
                                  </HelpLabel>
                                </h2>
                                <div className="mt-5 flex flex-wrap items-stretch gap-4">{k.items}{o.items}</div>
                              </section>
                              <section aria-labelledby="customize-pages-heading" className="mt-10 border-t pt-8">
                                <h2 className="text-lg font-semibold tracking-tight">
                                  <HelpLabel help={`Each page's background and layout. Claim Screen and Drops Window are this keystone's; Main Menu and My Keystones apply to all of ${operator.name}'s keystones.`}>
                                    <span id="customize-pages-heading">Pages</span>
                                  </HelpLabel>
                                </h2>
                                <div className="mt-5 flex flex-wrap items-stretch gap-4">{k.pages}{o.pages}</div>
                              </section>
                            </>
                          )}
                        </OperatorAppearance>
                      )}
                    </CustomizeTab>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {creating && operator && (
        <NewKeystone
          operator={operator}
          taken={(slug) => {
            const holder = keystones.find((k) => k.slug === slug || k.chipScope === slug || k.previousSlugs?.includes(slug));
            if (!holder) return null;
            const used = (s: string) => keystones.some((k) => k.slug === s || k.chipScope === s || k.previousSlugs?.includes(s));
            let n = 2;
            while (used(`${slug.slice(0, 40 - `-${n}`.length)}-${n}`)) n++;
            const free = `${slug.slice(0, 40 - `-${n}`.length)}-${n}`;
            const how = holder.slug === slug ? "is the link of" : "is the old link of";
            return `/x/${slug} ${how} “${holder.name}”${holder.slug === slug ? "" : " (old links and its chips still use it)"}. Try ${free}, or change the URL name.`;
          }}
          onClose={() => setCreating(false)}
          onCreated={({ name, slug }) => {
            setCreating(false);
            // Not saved yet: the same starting values the server gives a new keystone, kept here until Save details.
            setDraft({
              slug,
              operatorId: operator.id,
              name,
              description: "",
              palette: ["#C8FF2E", "#2EE6FF"],
              token: { standard: "erc721", symbol: slug.replace(/-/g, "").slice(0, 8).toUpperCase(), minBalance: "1" },
              gallery: [],
            });
            setTab("Details");
          }}
        />
      )}

      {deleting && current && (
        <DeleteKeystone
          keystone={current}
          memberCount={detail?.members.length ?? current.memberCount}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            setDeleting(false);
            setSelected(null);
            setDetail(null);
            loadOverview();
          }}
        />
      )}

      {addingOperator && (
        <NewOperator
          onClose={() => setAddingOperator(false)}
          onCreated={(id) => {
            setAddingOperator(false);
            loadOverview().then(() => setOperatorId(id));
          }}
        />
      )}
    </div>
  );
}

function NewOperator({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const api = useAdminApi();
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/admin/operators", { method: "POST", json: { id, name } });
      onCreated(id);
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New operator</DialogTitle>
            <DialogDescription>A creator, community or brand that issues keystones.</DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!idTouched) setId(slug(e.target.value));
              }}
              placeholder="GOAT community"
            />
          </Field>
          <Field label="ID" help="Used internally. Lowercase letters, numbers and dashes.">
            <Input
              className="font-mono"
              value={id}
              onChange={(e) => {
                setIdTouched(true);
                setId(slug(e.target.value));
              }}
              placeholder="goat"
            />
          </Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <DialogFooter>
            <Button type="button" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy} disabled={!name || !id}>Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewKeystone({
  operator,
  taken,
  onClose,
  onCreated,
}: {
  operator: Operator;
  /** Why this URL name can't be used (another keystone's link, old link or chip link), or null when it's free. */
  taken: (slug: string) => string | null;
  onClose: () => void;
  onCreated: (draft: { name: string; slug: string }) => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nothing is saved here: the keystone opens as a draft and is created on its first Save details.
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = taken(slug);
    if (problem) return setError(problem);
    onCreated({ name: name.trim(), slug });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New keystone</DialogTitle>
            <DialogDescription>
              Holders tap an item to claim it and unlock its vault. For <span className="text-foreground">{operator.name}</span>. Nothing is saved until you click Save details.
            </DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
              placeholder="Night One"
            />
          </Field>
          <Field
            label="URL name"
            help="The members' link. It doesn't follow the name. You can change it until you make chip links or deploy a contract; then it's permanent."
            hint={<>Members&apos; link: <span className="font-mono">/x/{slug || "…"}</span></>}
          >
            <Input
              className="font-mono"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(slugify(e.target.value));
              }}
              placeholder="night-one"
            />
          </Field>
          {error && <Notice tone="bad">{error}</Notice>}
          <DialogFooter>
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || !slug}>
              Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <ConsoleRoot className="flex items-center justify-center px-5">{children}</ConsoleRoot>;
}

/** Signed out: email sign-in only. Without onSignIn (Privy still starting) the button waits. */
function SignInCard({ onSignIn }: { onSignIn?: () => void }) {
  return (
    <div className="w-full max-w-sm text-center">
      <Logo />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">Operator console</h1>
      <p className="mt-2 text-sm text-muted-foreground">Sign in with your operator email. We&apos;ll send you a code.</p>
      <Button variant="primary" className="mt-8 h-12 w-full text-sm" disabled={!onSignIn} onClick={onSignIn}>
        {onSignIn ? (
          <>
            <MailIcon />
            Continue with email
          </>
        ) : (
          <GlowBars size="sm" label={undefined} />
        )}
      </Button>
    </div>
  );
}

/**
 * After a successful sign-in, while the console checks operator access and loads
 * keystones (one request): who is signed in, what is done, what is happening.
 */
function Opening({ email }: { email?: string }) {
  return (
    <div className="w-full max-w-sm" role="status" aria-live="polite">
      <Logo />
      <h1 className="mt-6 text-center text-xl font-semibold tracking-tight">Opening the console</h1>
      <ol className="mt-8 space-y-3 rounded-xl border bg-card p-4 text-sm">
        <li className="flex items-center gap-3">
          <CheckCircle2Icon className="size-4 shrink-0 text-foreground" />
          <span className="min-w-0 flex-1 truncate">
            Signed in{email && <span className="text-muted-foreground"> as {email}</span>}
          </span>
        </li>
        <li className="flex items-center gap-3">
          <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"><GlowBars size="sm" decorative /></span>
          <span>Checking access and loading keystones…</span>
        </li>
      </ol>
      <div className="mt-10 flex justify-center text-foreground/70" aria-hidden>
        <GlowBars size="md" decorative />
      </div>
    </div>
  );
}

function Logo({ small = false }: { small?: boolean }) {
  return (
    <div
      className={cn(
        "mx-auto flex items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground",
        small ? "size-7 text-xs" : "size-12 text-lg"
      )}
    >
      M
    </div>
  );
}
