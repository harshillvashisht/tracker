# Final design direction

The selected direction is Option C: a quiet, near-black habit calendar with a large score, joined activity pills, and few boxed surfaces. The standalone responsive reference is [design/option-c.html](./design/option-c.html). It is a visual prototype with fake data and interactions, not app code.

## Colour

| Use | Colour |
| --- | --- |
| Canvas | `#121314` |
| Primary text | `#ECEAE4` |
| Muted text | `#8E8B84` |
| Dividers | `#343537` |
| Inactive score segments | `#292A2C` |
| Activity: 1-2 tasks | `#71341F` |
| Activity: 3-4 tasks | `#AD3E1F` |
| Activity: 5-6 tasks | `#F05A28` |

Use the orange shades as one accent family. Keep text readable on every activity level; use primary text on the two darker oranges and dark text on the brightest orange.

## Type and scale

- **Unbounded**, weight 400, for the weekly score and compact numeric scores.
- **IBM Plex Sans**, weights 400-700, for interface text. Use tabular numerals for counts and scores. The prototype loads both families from Google Fonts.
- Laptop weekly score: `120px`. Phone weekly score: `clamp(120px, 31vw, 150px)`.
- Page headings: 22-25px; task names and primary interface text: 13-14px; supporting labels: 11-13px.
- Keep clear space between the score and its “Weekly score” label; do not compress the digits together.

## Layout

- At widths below `900px`, show Today, Month, and Year as separate bottom-tab views. Keep task rows at least 56px tall and easy to tap.
- At `900px` and wider, keep Today on the left and a switchable Month or Year view on the right; do not stretch the phone layout.
- At `1366 x 650`, use a compact laptop rhythm so the score and all six task rows remain visible.
- Prefer open space and thin dividers to card grids. Reserve the strongest orange for high activity and key progress.

## Calendar and score states

- The week runs Monday-Saturday. Sunday is a rest day: it is not ticked, missed, or scored.
- Join consecutive active dates into a single horizontal pill. Use three orange strengths for days with 1-2, 3-4, or 5-6 tasks done, respectively.
- Mark today with a centered 34px light circle. Keep adjacent active-day pills visible around it.
- Show the current week as in progress, without a grade or monthly average contribution.
- Tag exam weeks. In Today, confirming exam mode makes DSA the only scored task; show DSA at 100% weight and dim the other five rows as paused, without their weights.
- Mark best and worst finished weeks. Show an empty month as `--` with no grade; exclude it from the year average.
- Assign a week to the month containing its Thursday. Include the Nov 30-Dec 5 week in December.

## Motion

Keep all motion under 600ms and respect `prefers-reduced-motion`:

- Score count-up: 440ms; score roll on a tick: 220ms.
- Segments fill in order: 230ms each, staggered by 11ms (under 440ms total).
- Calendar dates fade in: 230ms each, staggered by 7ms (under 470ms total).
- Check drawing: 220ms; paused-row and switch transitions: 200ms.
- With reduced motion enabled, update values immediately and remove staggered movement.

## Interaction and accessibility

- Today checkboxes update the fake weekly score and counts. Keep previous-day editing and the confirmed exam-week toggle in the prototype.
- Provide visible keyboard focus with a 2px orange outline. Preserve readable contrast and one-thumb use on phones.
- Keep the prototype's fake-state behavior in `design/option-c.html`; do not copy it into app code as part of this design decision.
