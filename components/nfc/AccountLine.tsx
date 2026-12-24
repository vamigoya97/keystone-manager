"use client";

import { useRef, useState } from "react";
import { useLinkAccount, usePrivy } from "@privy-io/react-auth";

/**
 * Who is signed in, at the foot of My Keystones. A member can add their other sign-in (email or
 * phone) here, so either one opens the same account and wallet. Operators aren't offered a phone:
 * a text-message code would then open the console too (lib/auth.ts).
 */
export default function AccountLine({ operator = false }: { operator?: boolean }) {
  const { user, logout } = usePrivy();
  const [error, setError] = useState<string | null>(null);
  // A ref: Privy may call back with the handler from before the click.
  const adding = useRef<"email" | "phone">("email");
  const { linkEmail, linkPhone } = useLinkAccount({
    onSuccess: () => setError(null),
    onError: (code) => setError(linkError(code, adding.current)),
  });
  const phone = user?.phone?.number;
  const email = user?.email?.address;
  const missing = !email ? "email" : !phone && !operator ? "phone" : undefined;
  if (!user) return null;
  return (
    <AccountLineView
      phone={phone}
      email={email}
      missing={missing}
      error={error}
      onAdd={() => {
        if (!missing) return;
        setError(null);
        adding.current = missing;
        (missing === "email" ? linkEmail : linkPhone)();
      }}
      onSignOut={() => logout()}
    />
  );
}

/** What went wrong, for the member; null when they just closed the sheet. */
function linkError(code: string, what: "email" | "phone"): string | null {
  const it = what === "email" ? "email" : "phone number";
  if (code === "exited_link_flow") return null;
  if (code === "linked_to_another_user" || code === "account_transfer_required")
    return `That ${it} already has its own account, so it can't be added to this one.`;
  return `Your ${it} wasn't added. Try again.`;
}

/** The line itself, also drawn in the development lab. */
export function AccountLineView({ phone, email, missing, error, onAdd, onSignOut }: {
  phone?: string;
  email?: string;
  /** The sign-in they can still add. */
  missing?: "email" | "phone";
  error?: string | null;
  onAdd?: () => void;
  onSignOut?: () => void;
}) {
  const link = "py-2 font-medium text-[var(--p-ink)] underline underline-offset-4 focus-visible:outline-offset-2";
  const who = [phone, email].filter(Boolean).join(" and ");
  return (
    <div className="px-5 text-center text-[13px] leading-[1.5] text-[var(--p-slate)]">
      {error && <p role="alert" className="mb-1 text-[var(--p-alert)]">{error}</p>}
      {who && <p className="[overflow-wrap:anywhere]">Signed in with {who}</p>}
      <p className="flex justify-center gap-5">
        {missing && <button type="button" onClick={onAdd} className={link}>Add {missing}</button>}
        <button type="button" onClick={onSignOut} className={link}>Sign out</button>
      </p>
    </div>
  );
}
