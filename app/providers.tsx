"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { MotionConfig } from "motion/react";
import { base, baseSepolia } from "viem/chains";
import { keystonesWordmark } from "@/components/nfc/KeystonesWordmark";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <PrivyProvider
      appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
      config={{
        // Both methods are allowed for the app; each sign-in button opens the modal with
        // its audience's methods (lib/signIn.ts): SMS or email for holders, email for operators.
        loginMethods: ["sms", "email"],
        // Glass sheet (canvas option A): frosted dark over the page, one white action.
        // The finer palette, radii and typeface are Privy's CSS variables in
        // app/globals.css (#privy-dialog).
        appearance: {
          theme: "#141414",
          accentColor: "#FFFFFF",
          // The KEYSTONES wordmark (components/nfc/KeystonesWordmark.tsx), sized to the
          // sheet's width in app/globals.css. It is the title, so the header is empty.
          logo: keystonesWordmark(),
          landingHeader: "",
          loginMessage: "No password. We send you a one-time code.",
          showWalletLoginFirst: false,
          walletList: [],
        },
        embeddedWallets: {
          createOnLogin: "users-without-wallets",
        },
        defaultChain:
          process.env.NEXT_PUBLIC_GATE_CHAIN_ID === "84532"
            ? baseSepolia
            : base,
        supportedChains: [base, baseSepolia],
      }}
    >
      {/* Reduced motion: Motion skips transform and layout animations for people who ask for less motion. */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </PrivyProvider>
  );
}
