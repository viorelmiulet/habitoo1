# Motion (public site and CRM)

- One easing curve, `--ease-out`, and three durations, `--dur-fast`, `--dur-base`, `--dur-slow`; entrance distance `--rise`. New animations use only these tokens (loops and the marquee derive from them with `calc()`; the marquee alone runs linear). Why: one rhythm everywhere.
- No animation libraries (framer-motion, GSAP, Lottie): only the CSS classes between the `motion:start`/`motion:end` markers in `src/styles.css` and the components here. Why: no bundle weight on SSR pages.
- Animate only `transform` and `opacity`, never `width`, `height`, `top` or other layout properties; shadows fade through a pseudo-element's opacity. Why: no layout work per frame.
- Every new class is switched off inside the motion block's `prefers-reduced-motion: reduce` rule, and components skip their script when it matches; content shows complete at once. Why: the visitor's setting wins.
- Content is in the server HTML and visible there: animation classes are added only after mount, `anim-wait` only by script, and elements already on screen at mount are never hidden. Why: no-JS visitors and search engines see everything.
- `<Stagger>` passes `--delay` through `style`, so its children must forward `style`. `.lift`/`.btn-lift` draw their shadow outside the box (an `overflow-hidden` element clips it) and own the element's `transition`. A `.marquee` holding real content needs a visible pause button besides the hover pause (skill: auto-advancing-content).
- `src/components/marketing/Reveal.tsx` is the older reveal used by existing pages; new work uses `motion/Reveal`.
