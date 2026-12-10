Interactive orrery as a personal site. vanilla JS (ES modules), single `<canvas>`, no framework, no build step.

live @ https://taliaduckie.github.io/orrery/

Concept

The sun sits @ center w name + about card. Interests/relevant topics are planets. Radius and orbit distance roughly encode emphasis but not super agro about it. Each planet has relevant moons: projects, essays, work etc etc. Click a planet to zoom into its moons, click a moon for its card, click the sun for the about card. esc, the pull-back button, or tapping empty space all back out one level. same ladder, so touch isn't stuck hunting for the button.

Currently orbiting: pragmatics stuff, AI thoughts, bad food science, photography, writing, violin. May change w time!

Files

index.html    shell: canvas elements, panel markup, meta/og tags, font links
styles.css    all visual styling
content.js    all words/numbers. edit this, not orrery.js
orrery.js     engine entry point: the frame loop (update → render), resize, boot. imports engine/
engine/       the engine, one concern per module:
  utils.js        colour helpers, seeded rng, slugify, the reduced-motion flag
  astro.js        astronomical data: sun + planets normalized from SITE, constellation catalogue + star names
  state.js        shared mutable state: screen size, camera (view/target), mode/focus/hover, the comet game's state
  dom.js          the elements index.html provides, looked up once
  sky.js          baked star background + constellation placement (ringed around the orrery)
  simulation.js   orbital motion, camera easing, gravity physics for the comet game (field, course generator, prediction)
  ui.js           tooltip + hover, moon/about cards, photo peeks, hint, social bar, a11y outline, hash router
  game.js         the comet game's state machine: enter/exit, levels, launch, win/fail, hint line
  effects.js      depth + ambience: parallax, cursor comet trail, shooting stars, the ufo
  input.js        pointer/touch/keyboard, hit-testing, click ladder, secret entrances
  render.js       draws a frame (drawBody is the planet look)
a11y.js       builds the hidden text outline. shared by orrery.js at runtime and prerender.js at build so the two can't drift
prerender.js  deploy-time only: bakes that outline into index.html so non-JS crawlers get it
test/         node --test suites for the engine. env.mjs is the stub browser they boot in; physics.test.mjs pins the comet game's physics
package.json  no dependencies; exists so `npm test` works
favicon.svg   lil ringed planet
preview.png   social share image
photos/       hover-peek + portrait images
Honikman-Talia-CV-2026.pdf   content.js links this by exact filename, so renaming it 404s the cv link

content.js is a plain SITE object, three sections:

sun: label, description, color, size, about-card copy (name, paragraphs, links)
social: corner link bar (label/href pairs)
planets: array. Each: name, desc, color, r (size = weight), a (orbit radius), e (eccentricity 0-~0.2), period (secs/orbit), rot (orbit tilt, radians). Optional pattern: 'glass'. Optional ring: { inner, outer, tilt, angle, color, alpha }.

  moons: [{ name, body, ... }]. a moon can also carry:
    href: '...'                              single "open →" link, OR
    links: [{ label, href }, ...]            several labeled links
    photos: { 'phrase in body': 'photos/x.jpg' }   that phrase becomes a hover-to-peek image
  body supports *italics* and \n line breaks. leave href '#' (or drop links) for a text-only node.

New planet, retitled moon, new color: all content.js, never orrery.js.

Running locally

python3 -m http.server 8000, open localhost:8000. a server is required now: the engine is ES modules and browsers refuse to load those over file://. deploys straight to GitHub Pages from main, no build step.

npm test (or node --test 'test/**/*.test.mjs') runs the engine tests in plain node, no install. the deploy action runs them first and won't publish a red build. the physics suite builds every route from seeded randomness, reads the launch velocity back off the first two points of the line, and replays it through the aim prediction and the live run: both must trace the line to within 1e-6 and clear every ring, which is what keeps the drawn route honest.

how it works!

One requestAnimationFrame loop in orrery.js: update (orbits → game → camera → effects → constellation dwell) then render. State that more than one module touches lives on plain objects in engine/state.js (`state`, `view`, `target`, `mouse`, `par`, `game`) because ES module bindings are read-only across files; everything else is module-local. Dependencies only point down the list above (utils → astro → state → dom → sky → simulation → ui → game → effects → input → render), no cycles.
Camera is an eased target; view chases target for zoom on planet click. Two modes: system (all planets) / planet (one planet's moons). Focusing locks camera to that planet, fades in moons.
Hover freezes that orbit (isPlanetPaused / isMoonPaused, checked in update). labels only show on hover/focus; everything else lives in the tooltip.
Background: dark-blue sky, ~320 baked stars + 25 real constellation asterisms placed once (random, non-overlapping, ringed *around* the orrery so they never sit under a planet). dwell on a constellation to reveal its star names.
drawBody: radial gradient lit from the sun's direction + a darkened terminator on the far side + soft bloom + optional seeded drawGlass marbling (seeded so it's stable, not shimmering). rings in two passes (drawRingHalf front/back) so the planet occludes the far arc.
depth: mouse parallax shifts bg/sun/rings/planets by different amounts (par + PX_* constants, eased so it lags). a comet trail evaporates behind the cursor (#comet overlay). the odd shooting star drifts through, and rarer still a ufo: same spawn/move/draw shape as the meteor but ~10x slower, because unlike a shooting star you're meant to catch it (see secret below). drawn last in render so it sits above the planets, matching the hit priority handleClick gives it.
mouse: live hit-test on pointermove. touch: hold-to-hover (300ms), tap = click.
deep links: the URL hash mirrors state (#ai-thoughts, #ai-thoughts/sycophancy-mapping, #about) so back/forward + sharing a specific thing work.
respects prefers-reduced-motion: freezes orbits, kills parallax/comet/shooting-stars/ufo, snaps the camera instead of easing. the Play comet button still works by tap or keyboard when the UFO is disabled. Text index opens a readable list of the same projects and links.
hidden #a11y text layer (built from SITE) + og/meta tags so search engines & screen readers get the content the canvas otherwise hides. a deploy-time Action (prerender.js) also bakes that outline into static index.html, so non-JS crawlers get it too — you still just edit content.js.

comet game: Play comet opens the game (and becomes Exit comet). the original shortcuts still work. konami code (↑ ↑ ↓ ↓ ← → ← → b a), type "comet", or tap the ufo. catching the ufo is a coin flip: half the time you get in, half the time it bolts. one tap per sighting (pending stays truthy as 'gone' so you can't chase it down and re-roll). first ufo 20-45s in, then one every 60-100s.

the game: four routes, each harder than the last (LEVELS: more looping, smaller rings, less of the path predicted for you). a tracer draws the intended path, then the rings fade in behind it. pull back from the fixed anchor and a second trail of small circles predicts where this shot actually goes, so you match one to the other. clear the rings in order. hit a planet or the sun, or cross the boundary heading outward, and the route resets. clear all four and the sun flares, the orbit rings pulse outward in sequence, and it drops you back in the orrery. f toggles free shoot: no route, fling as many as you like, f again to pick the route back up.

currently planets freeze while game.on: the line is a solved launch through a static field, so a moving field makes it unfollowable. the generator, the prediction dots and the live route all call `stepBody` with the same fixed `SIM_H`, because with variable frame dt a perfect launch diverges from the drawn line near the sun, where forces are huge. tune velocity and position integration in `engine/simulation.js`; free shoot uses the same function with frame dt because it has no line to match. ring, collision, and escape decisions stay with the caller. buildCourse doesn't draw a path, it replays a launch that survived, so the line is always followable by construction.

Fonts and vibes

IM Fell English (headings), Libre Baskerville (body). Both via Google Fonts in index.html. Swap the <link> and CSS font-family together.
