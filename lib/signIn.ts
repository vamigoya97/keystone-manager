import type { LoginModalOptions } from "@privy-io/react-auth";

/**
 * Who signs in how. The Privy app allows both methods (app/providers.tsx); each
 * entry point opens the modal with its audience's methods.
 *  - Keystone holders (claim, gallery, home, items): a code by text message or by email. A phone
 *    number and an email are separate accounts, each with its own wallet, until the member
 *    links them on My Keystones (components/nfc/AccountLine.tsx).
 *  - Operators (/manager): an email code. Only OPERATOR_EMAILS open the console (lib/auth.ts).
 */
// The empty phone prefill makes Privy open on the phone field; it opens on email otherwise.
export const MEMBER_LOGIN: LoginModalOptions = { loginMethods: ["sms", "email"], prefill: { type: "phone", value: "" } };
export const OPERATOR_LOGIN: LoginModalOptions = { loginMethods: ["email"] };

export type SignInAudience = "member" | "operator";

/**
 * Open Privy for one audience: SMS or email for holders, email for operators.
 * Both audiences use the same dark glass modal (app/globals.css).
 */
export function signIn(login: (options?: LoginModalOptions) => void, audience: SignInAudience) {
  document.documentElement.dataset.signin = audience;
  login(audience === "member" ? MEMBER_LOGIN : OPERATOR_LOGIN);
}
