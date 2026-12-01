import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { keystonePhase } from "@/lib/keystones";
import { deployableNetworks, operatorNetworks, NETWORK_IDS, NETWORKS } from "@/lib/networks";
import { passContent } from "@/lib/passMetadata";
import { resolveGallery } from "@/lib/pinata/private";
import { listItemBatches, listKeystones, listMembers, listOperators } from "@/lib/store";
import LabConsole, { type LabConsoleData } from "@/components/lab/LabConsole";

export const metadata: Metadata = { title: "Lab · Operator console" };
export const dynamic = "force-dynamic";

/**
 * Design lab (development only): the real operator console on this machine's
 * operators, keystones, members and vaults, with no sign-in. Saving is off:
 * the console's API calls are answered from this snapshot and changes are refused.
 */
export default async function LabConsolePage() {
  if (process.env.NODE_ENV === "production") notFound();

  const [all, operators] = await Promise.all([listKeystones(), listOperators()]);
  const keystones = await Promise.all(
    all.map(async (exp) => {
      const members = await listMembers(exp.slug);
      let gallery = await resolveGallery(exp.gallery).catch(() => exp.gallery.map((g) => ({ ...g, key: g.src })));
      // A sample draft (lab only) when the keystone has none, so the draft editor shows: the original set's last two items.
      let drops = exp.drops;
      const loose = gallery.map((g, i) => (g.dropId ? -1 : i)).filter((i) => i >= 0);
      if (loose.length > 2 && !drops?.some((d) => d.status === "draft")) {
        const id = "lab-draft";
        const take = new Set(loose.slice(-2));
        gallery = gallery.map((g, i) => (take.has(i) ? { ...g, dropId: id } : g));
        drops = [...(drops ?? []), { id, title: "Night two, the full set", note: "Sample draft (lab only)", status: "draft", createdAt: new Date().toISOString(), sendAt: new Date().toISOString() }];
      }
      return {
        summary: { ...exp, phase: keystonePhase(exp), memberCount: members.filter((m) => !m.revoked).length },
        detail: {
          keystone: { ...exp, gallery, ...(drops ? { drops } : {}) },
          // No chain reads in the lab: the Contract section shows its not-deployed state.
          tokenStats: null,
          members,
          pass: passContent(exp, { baseUrl: "http://localhost:3000" }),
          deployNetworks: deployableNetworks(operators.find((o) => o.id === exp.operatorId)),
        },
      };
    })
  );

  const data: LabConsoleData = {
    overview: {
      operators,
      keystones: keystones.map((k) => k.summary),
      itemBatches: await listItemBatches(),
      // Made-up balances for each operator's configured wallets, so the header menu shows its normal state.
      wallets: Object.fromEntries(
        operators.map((op) => {
          const nets = operatorNetworks(op);
          return [
            op.id,
            Object.fromEntries(
              NETWORK_IDS.filter((n) => nets[n].wallet).map((network) => [
                network,
                {
                  network,
                  wallet: nets[network].wallet,
                  address: "0x0000000000000000000000000000000000000000",
                  chain: NETWORKS[network].chainName,
                  balanceEth: network === "mainnet" ? "0.0120" : "0.0421",
                  costPerMintEth: "0.0000052",
                  mintsRemaining: network === "mainnet" ? 2307 : 8096,
                  explorerUrl: NETWORKS[network].scan,
                },
              ])
            ),
          ];
        })
      ),
    },
    details: Object.fromEntries(keystones.map((k) => [k.summary.slug, k.detail])),
  };

  return <LabConsole data={data} />;
}
