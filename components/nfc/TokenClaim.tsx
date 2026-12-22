"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLogin } from "@privy-io/react-auth";
import { signIn } from "@/lib/signIn";
import type { PublicKeystone } from "@/lib/keystones";
import { useAccess, useAuthedFetch } from "@/lib/useAccess";
import { useHoldsOthers } from "./member";
import { markDropsSeen, newDropIds } from "@/lib/drops";
import { PlateClaim, PlateDrops, PlateVault, PlateViewer, type ClaimAccess, type MintPhase } from "./plate";

export type TapParams = { c?: string; s?: string; picc_data?: string; cmac?: string };
type TapResult = { ok: boolean; error: string | null };

/**
 * One request per tap URL. Secure (NTAG 424 DNA) taps are single-use, so a
 * repeated POST — e.g. React re-running the effect in dev — would be
 * rejected as a replay. Everything for the same URL shares one request.
 */
const inflight = new Map<string, Promise<TapResult>>();

function submitTap(slug: string, tap: TapParams): Promise<TapResult> {
  const key = JSON.stringify([slug, tap]);
  let p = inflight.get(key);
  if (!p) {
    p = fetch("/api/tap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, ...tap }),
    })
      .then(async (res) => ({
        ok: res.ok,
        error: res.ok ? null : (((await res.json()) as { error?: string }).error ?? null),
      }))
      .catch(() => ({ ok: false, error: "Network error — try tapping again." }));
    inflight.set(key, p);
  }
  return p;
}

export default function TokenClaim({
  keystone,
  source,
  tap,
}: {
  keystone: PublicKeystone;
  /** Whether an earlier chip tap already opened a claim session. */
  source: "chip" | null;
  /** Chip parameters when the page was opened by a tap; verified here before minting is allowed. */
  tap?: TapParams;
}) {
  const { slug } = keystone;
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState<number | null>(null);
  const holdsOthers = useHoldsOthers(slug);
  const enteredVault = useRef(false);
  const [access, setAccess] = useState<ClaimAccess>(tap ? "verifying" : source);
  const [tapError, setTapError] = useState<string | null>(null);
  // The screen shows "securing" while Privy is open. Closing sign-in enables the orb again.
  const [signingIn, setSigningIn] = useState(false);
  // Privy reported success: the screen moves on to forging while access is checked.
  const [signedIn, setSignedIn] = useState(false);
  const { login } = useLogin({
    onComplete: () => {
      if (claimAfterLogin.current) setSignedIn(true);
    },
    onError: () => {
      claimAfterLogin.current = false;
      setSigningIn(false);
      setSignedIn(false);
    },
  });
  const authedFetch = useAuthedFetch();
  const { status, gallery: items, drops, claimedAt, error: accessError, refetch, accessCheck } = useAccess(slug);

  // Set when the member taps the orb while signed out; the forge resumes after sign-in.
  const claimAfterLogin = useRef(false);
  const [vaultCheck, setVaultCheck] = useState<number | null>(null);
  // Minted and confirmed as a holder: the vault opens when the member slides the orb in.
  const [slid, setSlid] = useState(false);
  const [phase, setPhase] = useState<MintPhase>("idle");
  const [error, setError] = useState<string | null>(null);

  const galleryHref = `/x/${slug}/gallery`;
  const completed = phase === "minted";
  const showVault = completed && status === "holder" && pathname === galleryHref;

  useEffect(() => {
    if (pathname === galleryHref && status !== "holder" && status !== "loading") router.replace(`/x/${slug}`);
  }, [galleryHref, pathname, router, slug, status]);

  useEffect(() => {
    if (!completed || vaultCheck !== accessCheck || enteredVault.current || status === "loading") return;
    if (status === "holder" && !slid) return;
    enteredVault.current = true;
    if (status === "holder") {
      window.history.pushState(null, "", galleryHref);
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      // The regular vault route owns access checks and redirects on a failed check.
      router.push(galleryHref);
    }
  }, [accessCheck, completed, galleryHref, router, slid, status, vaultCheck]);

  // Opened by a chip: the claim page is already showing; unlock minting once the
  // chip checks out, then drop the tap query so a reload can't replay a single-use tap.
  useEffect(() => {
    if (!tap) return;
    let cancelled = false;
    submitTap(slug, tap).then(({ ok, error: message }) => {
      if (cancelled) return;
      setTapError(ok ? null : message);
      setAccess(ok ? "chip" : "failed");
      window.history.replaceState(null, "", `/x/${slug}`);
    });
    return () => {
      cancelled = true;
    };
    // tap is rebuilt each render; its fields are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, tap?.c, tap?.s, tap?.picc_data, tap?.cmac]);

  /**
   * `holding`: they already hold the keystone, so the server mints nothing; it
   * only saves their member record again (one an operator released, say), so
   * the console lists them. If that fails they still hold it: go to Enter.
   */
  async function mint(holding = false) {
    setPhase("minting");
    setError(null);
    try {
      // The server mints to the signed-in user's own wallet; gas is paid
      // by the operator wallet.
      // A first-time member's wallet is created just after sign-in: while the server
      // doesn't see it yet, wait and try again (up to ~20 s) instead of failing.
      let res: Response;
      let data: { error?: string; code?: string };
      for (let attempt = 0; ; attempt++) {
        res = await authedFetch(`/api/k/${slug}/mint`, { method: "POST" });
        data = (await res.json()) as { error?: string; code?: string };
        if (res.status !== 409 || data.code !== "no-wallet" || attempt >= 12) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!res.ok) throw new Error(data.error || "Forge failed");

      // Check vault access after minting.
      setPhase("minted");
      setVaultCheck(refetch());
    } catch (e: any) {
      if (holding) {
        setSignedIn(false);
        return setPhase("idle");
      }
      setError(e?.message || "Forge failed");
      setPhase("error");
    }
  }

  // Resume the claim once Privy login completes and the wallet is known.
  useEffect(() => {
    if (claimAfterLogin.current && status === "not-holder") {
      claimAfterLogin.current = false;
      setSigningIn(false);
      mint();
    } else if (claimAfterLogin.current && status === "holder") {
      // Signed in as someone who already holds it: nothing to forge on chain, but the
      // server saves their member record, and the keystone still seats before Enter.
      claimAfterLogin.current = false;
      setSigningIn(false);
      mint(true);
    } else if (claimAfterLogin.current && status === "revoked") {
      // Signed in as someone whose access was revoked: stop, so the screen shows why.
      claimAfterLogin.current = false;
      setSigningIn(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  function onClaim() {
    if (status === "signed-out") {
      claimAfterLogin.current = true;
      setSigningIn(true);
      setSignedIn(false);
      signIn(login, "member");
    } else {
      mint();
    }
  }

  // As on the gallery page: with two or more vaults (the original set and drops) the member
  // picks one in the Drops window; with one, it opens straight away.
  const many = drops.length > 1;
  // Which drops are new, worked out once when the vault opens (a single vault counts them as seen).
  const dropIds = drops.map((d) => d.id).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fresh = useMemo(() => (showVault ? newDropIds(slug, drops, claimedAt) : []), [showVault, slug, dropIds, claimedAt]);
  useEffect(() => {
    if (showVault && !many) markDropsSeen(slug, fresh);
  }, [showVault, many, slug, fresh]);

  return showVault && many ? (
    <PlateDrops
      keystone={keystone}
      drops={drops}
      items={items}
      newDrops={fresh}
      myKeystones={holdsOthers}
      onOpen={(id) => {
        markDropsSeen(slug, [id]);
        router.push(`${galleryHref}/${encodeURIComponent(id)}`);
      }}
    />
  ) : showVault ? (
    <>
      <PlateVault
        keystone={keystone}
        items={items}
        drops={drops}
        newDrops={fresh}
        animateGalleryEntrance
        onOpen={setOpen}
        myKeystones={holdsOthers}
      />
      {open !== null && items[open] && (
        <PlateViewer items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} logo={keystone.tokenImage} />
      )}
    </>
  ) : (
    <PlateClaim
      keystone={keystone}
      status={status}
      access={access}
      phase={completed && status === "holder" && enteredVault.current ? "idle" : phase}
      securing={signingIn}
      signedIn={signedIn}
      error={tapError || error || accessError}
      onClaim={onClaim}
      onEnter={() => (completed ? setSlid(true) : router.push(galleryHref))}
    />
  );
}
