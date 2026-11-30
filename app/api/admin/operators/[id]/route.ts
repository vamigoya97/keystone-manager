import { handleAuthError, requireOperator } from "@/lib/auth";
import { getOperator, updateOperator } from "@/lib/store";
import { sanitizeMedia } from "@/lib/theme";
import type { Operator, OperatorAppearance, OperatorNetwork } from "@/lib/keystones";
import { sanitizeKeystonesStyle, sanitizeMenuStyle } from "@/lib/appearance";
import { NETWORK_IDS, WALLET_ENV_RE, isNetworkId, operatorNetworks } from "@/lib/networks";

const APPEARANCE_KEYS = ["icon", "background", "menuBackground"] as const;

/**
 * PATCH /api/admin/operators/:id   { appearance?, networks? }
 *
 * appearance: public artwork (icon, backgrounds) and page styling (menuStyle, keystonesStyle;
 *             null or {} restores the standard look).
 * networks:   { demo?: { enabled, wallet? }, mainnet?: { enabled, wallet? } } where wallet is the
 *             NAME of a server environment variable (PRIVATE_KEY or WALLET_*), never a key.
 * Console access itself still comes from the allowlist.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireOperator(req);
    const { id } = await params;
    if (!(await getOperator(id))) return Response.json({ error: "Operator not found" }, { status: 404 });
    let body: unknown;
    try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
    const networksIn = (body as { networks?: unknown } | null)?.networks;
    let networks: Operator["networks"] | undefined;
    if (networksIn !== undefined) {
      const parsed = parseNetworks(networksIn);
      if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });
      networks = parsed.value;
    }
    const appearance = (body as { appearance?: unknown } | null)?.appearance;
    if (appearance === undefined && networks) {
      return Response.json(await updateOperator(id, (o) => { o.networks = { ...operatorNetworks(o), ...networks }; }));
    }
    if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) return Response.json({ error: "Appearance is required" }, { status: 400 });
    const changes: Partial<Record<keyof OperatorAppearance, ReturnType<typeof sanitizeMedia> | null>> = {};
    for (const key of APPEARANCE_KEYS) {
      if (!(key in appearance)) continue;
      const value = (appearance as Record<string, unknown>)[key];
      if (value === null) { changes[key] = null; continue; }
      const media = sanitizeMedia(value);
      if (!media || (key === "icon" && media.kind !== "image")) return Response.json({ error: key === "icon" ? "Use an image for the operator icon" : "Use an HTTPS or IPFS image or video" }, { status: 400 });
      changes[key] = media;
    }
    // Page styling: clamped to lib/appearance limits; null (or nothing valid) restores the standard look.
    const styles: { menuStyle?: ReturnType<typeof sanitizeMenuStyle> | null; keystonesStyle?: ReturnType<typeof sanitizeKeystonesStyle> | null } = {};
    const a = appearance as Record<string, unknown>;
    if ("menuStyle" in a) styles.menuStyle = a.menuStyle === null ? null : sanitizeMenuStyle(a.menuStyle) ?? null;
    if ("keystonesStyle" in a) styles.keystonesStyle = a.keystonesStyle === null ? null : sanitizeKeystonesStyle(a.keystonesStyle) ?? null;
    const op = await updateOperator(id, (o) => {
      if (networks) o.networks = { ...operatorNetworks(o), ...networks };
      o.appearance ??= {};
      for (const key of APPEARANCE_KEYS) {
        if (!(key in changes)) continue;
        if (changes[key] === null) delete o.appearance[key];
        else o.appearance[key] = changes[key]!;
      }
      if (styles.menuStyle !== undefined) {
        if (styles.menuStyle) o.appearance.menuStyle = styles.menuStyle;
        else delete o.appearance.menuStyle;
      }
      if (styles.keystonesStyle !== undefined) {
        if (styles.keystonesStyle) o.appearance.keystonesStyle = styles.keystonesStyle;
        else delete o.appearance.keystonesStyle;
      }
    });
    return Response.json(op);
  } catch (err) { return handleAuthError(err); }
}

function parseNetworks(input: unknown): { value: NonNullable<Operator["networks"]> } | { error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Networks must be an object" };
  const out: NonNullable<Operator["networks"]> = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!isNetworkId(key)) return { error: `Unknown network "${key}" (use ${NETWORK_IDS.join(" or ")})` };
    if (!raw || typeof raw !== "object") return { error: `Settings for ${key} must be an object` };
    const { enabled, wallet } = raw as { enabled?: unknown; wallet?: unknown };
    if (typeof enabled !== "boolean") return { error: `Say whether ${key} is on` };
    const name = typeof wallet === "string" ? wallet.trim().toUpperCase() : wallet == null ? "" : null;
    if (name === null) return { error: `The ${key} wallet must be a variable name` };
    if (name && !WALLET_ENV_RE.test(name)) {
      return { error: `Wallet variables are PRIVATE_KEY or start with WALLET_ (letters, digits, _). Got "${name}".` };
    }
    if (enabled && !name) return { error: `Add a wallet variable before turning ${key} on` };
    const value: OperatorNetwork = { enabled };
    if (name) value.wallet = name;
    out[key] = value;
  }
  return { value: out };
}
