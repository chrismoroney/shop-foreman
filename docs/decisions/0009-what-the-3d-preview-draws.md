# 9. What the 3D preview draws, and what it leaves out

Status: proposed, 2027-01-01

## Context

A drawing looks exact even where the data isn't. The app doesn't know the width of the user's studs, the wall's thickness, the height of the rods in the slab, or how far they go into the wall. Sometimes it doesn't know a rod's size either. A guess drawn to scale would look like a fact.

## Decision

- **A pure function turns the design, brief, hardware and check results into shapes.** It is in `src/preview/scene.ts`, in inches, and is tested without WebGL. The component only draws them.
- **Unknown sizes are never filled in.** A rod without a known diameter or length is a broken line in another color, with a label and a sentence saying what is missing. Studs are center lines. The wall is a flat surface.
- **Two things are drawn by convention, and the page says so.** Rods are at the middle of the thickness, and strips follow the order the design lists them in, from the back edge.
- **Domain code decides which parts and rods a failed check is about.** `src/domain/involved.ts` has one entry per check, so a new check doesn't compile without one. It never decides whether a check fails. For a check on the worst rod, every rod that is over the limit on its own is marked.
- **The same scene also gives the description in words.** It is the text alternative, and it replaces the drawing when there is no WebGL.
- **Nothing moves by itself.** There is no spin, glide or animated reset, so reduced motion needs no separate mode.
- **three.js is loaded only when there is a design to draw and WebGL 2 works.**
- **Labels are HTML placed over the canvas.** They stay sharp, follow the theme and need no font file.

## Alternatives

- **Draw studs 1.5 in wide.** That is the dry size of 2x lumber, but nobody has said that the user's studs are that.
- **Read the rod's ID from the suggestion text.** Less code, but it breaks when a sentence is reworded, and it names only one rod.
- **`@react-three/drei`.** It has ready-made controls and labels. three.js includes the same controls, and the labels are a few lines, so it wasn't worth another dependency.

## Consequences

- One design is drawn at a time. Record 10 covers how it is chosen.
- Labels can overlap from some angles. The description has the same facts.
- The wheel zooms only after a click on the drawing, so that scrolling past it doesn't.
