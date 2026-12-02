# Keystone orb: motion sequence and audit

The Keystone orb (`components/nfc/KeystoneOrb.tsx`) is the claim control, the same for every operator. It sits bottom left on the claim screen (`/x/<slug>/tap`, `PlateClaim`) with no words beside it, and replaces the diamond; screen readers get each step from the hidden status text and the button labels. On the vault (`/x/<slug>/gallery`, `PlateVault`) the dashed orb sits at rest in the bottom-right corner, beside the back arrow when there is one.

The orb is monotone: black, white and greys only, so it no longer takes the operator's text colour.

- **Solid:** a lit sphere.
  - The highlight sits upper left, and the shading falls off through greys to a dark edge.
  - A rim light runs along the lower right, with a specular glint and a soft ground shadow underneath.
  - Its lines are dark grey and fade towards the edge, so they read as wrapping round the globe.
- **Wireframe:** the same globe as smoked glass under white dashed lines with a thin dark halo, so it reads on light and dark backgrounds.
- **The lines:** eight meridians and five latitude rings, each on its own HTML layer.
  - **The spin:** each meridian is a full circle squashed by `scaleX` from 1 to −1 on a sine curve, an eighth of a turn apart.
  - **The sweep:** each latitude ring moves down the globe (`y`), shrinking towards the poles (`scale`) and fading in and out there, a fifth of a pass apart.
  - **At rest:** every line springs to its own place.

## The flow

| Stage | When (`PlateClaim`) | What the orb does |
|---|---|---|
| `idle` | no tap yet, tap failed, revoked | Solid, dim (55%), still, disabled. |
| `aligning` | the chip is being checked | Solid; the meridians spin (a turn every 1.8 s) and the latitude rings sweep down the globe (a pass every 2.4 s). Disabled. |
| `ready` | aligned and ready to secure, or a retry after an error | Every line stops and springs to rest; the orb stays still while three rings ripple outward from its edge. Tapping it opens sign-in (or forges when already signed in). |
| `signing` | sign-in is open | Solid, still, 85%. |
| `forging` | signed in, minting, checking vault access | No longer solid: the fill fades into the smoked-glass wireframe, whose meridians spin slowly (a turn every 3.2 s) with the dashes flowing; the latitude rings stay at rest. |
| `enter` | minted and confirmed as a holder, or a holder returning | The dashed orb waits at the start of a track ("Enter the vault ›››", a dashed line, and a dashed ring at the end). It nudges right every 2 s. Sliding it past three quarters of the track opens the vault; anything short springs back. |
| `vault` | the vault's corner | Dashed, still. |

**The vault waits for the slide.** After minting, `TokenClaim` no longer opens the vault by itself when access is confirmed; it waits for the slide (`slid`). If the check after minting doesn't come back as a holder, it still goes to the vault route, as before, which redirects with the reason.

**Keyboard:** the orb in the track is a button. Enter, Space or the right arrow opens the vault (a slide needs a pointer), and its label says so. Pointer clicks without a slide do nothing.

## Springs and easings (`ORB_SEQUENCE.transitions`)

| Name | Used for | Value |
|---|---|---|
| `fade` | whole-orb opacity per stage | spring, visualDuration 0.35, bounce 0 |
| `toWire` | solid ↔ wireframe crossfade (the wireframe 0.15 s later) | spring, visualDuration 0.6, bounce 0 |
| `settle` | every line stopping at rest | spring, visualDuration 0.55, bounce 0.25 |
| `lines` | line colour and weight, dark on the solid orb to white on the wireframe | 0.45 s easeInOut |
| spin | meridian `scaleX` 1 → −1, an eighth of a turn apart | half a turn per loop, sine ease (0.37, 0, 0.63, 1), repeating |
| sweep | latitude `y` from the north pole to the south, `scale` √(1 − h²), opacity fading at the poles; 11 keyframes | 2.4 s linear per pass, repeating, a fifth of a pass apart |
| `ripple` | ready: three rings at the orb's edge, scale 1 → 1.85, opacity 0.6 → 0 | 2.1 s ease-out (0.2, 0.6, 0.35, 1), repeating, 0.7 s apart |
| flow | forging: the dashes move along the wireframe (CSS `.ks-orb-flow`) | 1.2 s linear, repeating |
| `nudge` | enter: x 0 → 10 px → 0 | 1.2 s easeInOut, then 1 s rest, repeating |
| `slideHome` | a slide past the mark: the orb finishes the track, then the vault opens | spring, visualDuration 0.25, bounce 0 |
| `slideBack` | a slide short of the mark: the orb returns | spring, visualDuration 0.35, bounce 0.3 |

## Reduced motion

- With `useReducedMotion()`, together with the root `MotionConfig reducedMotion="user"`:
  - the orb does not spin, sweep or nudge, and no rings ripple;
  - stage changes are instant;
  - the slide still works, with no spring.
- `.ks-orb-flow` is off inside `@media (prefers-reduced-motion: reduce)`.
- The orb drawing is `aria-hidden`. The claim button and the slider carry the labels, and the `role="status"` text announces each step.

## Audit: jank and layout thrash

- **No layout properties animate.** Nothing touches width, height, top, left, margin or padding. The orb has a fixed size and the track is laid out once; the slide moves the orb by `x` (transform).
- **Transform:** the meridian spin (`scaleX`), the latitude sweep (`y`, `scale`), the ripple rings (`scale`), the nudge (`x`) and the slide (`x`) are all on HTML `<div>` layers, so Motion can run them on the compositor. (Motion runs transforms on `<svg>` elements on the main thread, so none are used for motion.) The lines keep their stroke width through the squash with `vector-effect: non-scaling-stroke`.
- **Opacity:** the solid and glass layers (HTML `<div>`s), the latitudes fading at the poles, the ripple rings, the whole orb, and the track's label (fading as the orb is slid, through `useTransform` on the drag value, with no React re-render).
- **Filter and mask:** the depth fade is a static CSS mask, and the wireframe's dark halo a static drop shadow. Neither animates.
- **Main-thread work:** the line colour change (stroke and stroke-opacity, once per solid ↔ wireframe change), and the forging dash flow (`stroke-dashoffset`, CSS) on the meridians and outline, paint-only, only while forging. The drag itself is a motion value set by the pointer, which Motion applies outside React.
- **Repeating work:** only `aligning` (8 meridians and 5 latitudes), `forging` (the spin and the flow), `ready` (three ripple rings) and `enter` (the nudge) loop, and only while in those stages. Idle, signing and vault are static.
- **No per-frame React work:** no state updates during the spin or the slide.
