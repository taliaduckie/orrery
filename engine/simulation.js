/* simulation.js — the physics.
   For the orrery: positions on the ellipses (an orbit freezes on hover, on focus,
   and for everything while the game is on) and the eased camera.
   For the comet game: one gravity field shared by the course generator, the aim
   prediction and the live run. All three step at the same fixed SIM_H, because
   with variable frame dt a perfect launch diverges from the drawn line near the
   sun, where forces are huge. buildCourse doesn't draw a path, it replays a launch
   that survived, so the line is always followable by construction. */
import { SUN, PLANETS } from './astro.js';
import { state, view, target, game } from './state.js';
import { reduced } from './utils.js';

export function ellipsePos(a,b,angle,rot){
  const ex = a*Math.cos(angle), ey = b*Math.sin(angle);
  const c = Math.cos(rot), s = Math.sin(rot);
  return { x: ex*c - ey*s, y: ex*s + ey*c };
}

function isPlanetPaused(p){
  if(game.on) return true;   // course mode needs a static field or the line is a lie
  if(p===state.focused) return true;
  if(state.hoverObj && state.hoverObj.type==='planet' && state.hoverObj.obj===p) return true;
  return false;
}
function isMoonPaused(m){
  if(game.on) return true;
  if(m === state.openMoonObj) return true;
  return state.hoverObj && state.hoverObj.type==='moon' && state.hoverObj.obj===m;
}

export function updateOrbits(dt){
  PLANETS.forEach(p=>{
    if(!isPlanetPaused(p)) p.angle += p.angSpeed*dt;
    const pos = ellipsePos(p.a,p.b,p.angle,p.rot);
    p.wx = pos.x; p.wy = pos.y;
    p.moons.forEach(m=>{
      if(!isMoonPaused(m)) m.angle += m.angSpeed*dt;
      const mp = ellipsePos(m.dr,m.b,m.angle,m.rot);
      m.wx = p.wx + mp.x; m.wy = p.wy + mp.y;
    });
  });
}

// the camera chases its target; a focused planet drags the target along with it
export function updateCamera(dt){
  if(state.focused){ target.cx = state.focused.wx; target.cy = state.focused.wy; }
  // ease camera shit
  const k = reduced ? 1 : (1 - Math.pow(0.0009, dt));   // reduced motion: snap instead of ease
  view.scale += (target.scale - view.scale)*k;
  view.cx    += (target.cx    - view.cx)*k;
  view.cy    += (target.cy    - view.cy)*k;
}

/* ---- gravity, for the comet game — tune to taste ---- */
export const G=1, SUN_MASS=9e5, PLANET_MASS=2600, LAUNCH=0.5;
// SOFT is a softening length of ~16 units. planets are r18-31, so close passes really deflect
export const SOFT=260, SIM_H=1/120, SIM_SPEED=5;   // fixed step, run at 5x so a route is ~7-14s

// Softening keeps the gravity calculation finite even at a body's center.
function softenedDistanceCubed(dx, dy){
  const distanceSquared = dx * dx + dy * dy + SOFT;
  return distanceSquared * Math.sqrt(distanceSquared);
}

export function gravityAt(x, y){
  const sunDx = -x;
  const sunDy = -y;
  const sunFactor = G * SUN_MASS / softenedDistanceCubed(sunDx, sunDy);
  // Start with the sun, then add the planets in their existing order.
  let ax = 0;
  let ay = 0;
  ax += sunDx * sunFactor;
  ay += sunDy * sunFactor;

  for(const planet of PLANETS){
    const dx = planet.wx - x;
    const dy = planet.wy - y;
    const planetMass = planet.r * PLANET_MASS;
    const planetFactor = G * planetMass / softenedDistanceCubed(dx, dy);
    ax += dx * planetFactor;
    ay += dy * planetFactor;
  }
  return { ax, ay };
}
// Advance velocity before position (semi-implicit Euler). Mutate the supplied
// body so hot loops can reuse it; trails and end conditions are caller policy.
export function stepBody(body, dt = SIM_H){
  const acceleration = gravityAt(body.x, body.y);
  body.vx += acceleration.ax * dt;
  body.vy += acceleration.ay * dt;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
}

// past the boundary and still heading out = gone. no getting dragged back in.
// has to be directional: the slingshot anchor itself sits outside the last planet.
export function escaped(x, y, vx, vy, escapeRadius){
  const distanceSquared = x * x + y * y;
  const outwardMotion = x * vx + y * vy;
  return distanceSquared > escapeRadius * escapeRadius && outwardMotion > 0;
}

export function hitsBody(x, y){
  const sunHitRadius = SUN.r * 0.95;
  if(x * x + y * y < sunHitRadius * sunHitRadius) return true;

  for(const planet of PLANETS){
    const dx = planet.wx - x;
    const dy = planet.wy - y;
    const planetHitRadius = planet.r * 1.15;
    if(dx * dx + dy * dy < planetHitRadius * planetHitRadius) return true;
  }
  return false;
}
// fly a candidate through the frozen field, null if it dies or wanders off.
// SIM_H must match the live run exactly or the drawn line can't actually be followed.
function flyPath(start, vx, vy, steps, escapeRadius, turnTarget){
  const body = { x:start.x, y:start.y, vx, vy };
  const points = [{ x:start.x, y:start.y }];
  let totalTurn = 0;
  for(let i = 0; i < steps; i++){
    stepBody(body);
    const { x, y, vx, vy } = body;
    if(hitsBody(x, y) || escaped(x, y, vx, vy, escapeRadius)) return null;

    const previous = points[points.length - 1];
    // Angle between the two positions relative to the sun.
    const cross = previous.y * x - previous.x * y;
    const dot = previous.x * x + previous.y * y;
    totalTurn += Math.abs(Math.atan2(cross, dot));
    points.push({ x, y });
    if(totalTurn >= turnTarget) return points;
  }
  return null;
}
// the line IS a solved launch, so it can always be followed.
// aim inward: diving through the planets is where the slingshots and the danger are.
const COURSE_ATTEMPTS_PER_PASS = 2500;
const COURSE_MAX_STEPS = 12000;
const FIRST_GATE_STEP = 440;
const LAST_GATE_MARGIN = 80;
const MIN_GATES = 5;

export function buildCourse(level){
  let outerOrbit = 0;
  for(const planet of PLANETS) outerOrbit = Math.max(outerOrbit, planet.a);
  const anchorRadius = outerOrbit * 1.15;
  const start = { x:0, y:anchorRadius };
  const outR = anchorRadius * 1.12;
  const circularSpeed = Math.sqrt(G * SUN_MASS / anchorRadius);
  const inward = Math.atan2(-start.y, -start.x);

  // Second pass drops the turn target: better an easier route than none at all.
  for(const turnTarget of [level.turn, level.turn * 0.78]){
    for(let attempt = 0; attempt < COURSE_ATTEMPTS_PER_PASS; attempt++){
      const speed = circularSpeed * (0.45 + Math.random() * 1.05);
      const angle = inward + (Math.random() - 0.5) * 1.5;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      const points = flyPath(start, vx, vy, COURSE_MAX_STEPS, outR, turnTarget);
      if(!points) continue;

      const gates = [];
      for(let i = FIRST_GATE_STEP; i < points.length - LAST_GATE_MARGIN; i += level.spacing){
        const { x, y } = points[i];
        gates.push({ x, y, hit:false });
      }
      if(gates.length < MIN_GATES) continue;

      let viewR = 0;
      for(const point of points) viewR = Math.max(viewR, Math.hypot(point.x, point.y));
      return { start, pts:points, gates, outR, viewR, gateR:level.gate, preview:level.preview };
    }
  }
  return null;   // never found one, fall back to the free sandbox
}
// angry-birds dots: the live prediction for the current pull, same physics as the real run
export function predictPath(course,vx,vy,steps){
  const body = { x:course.start.x, y:course.start.y, vx, vy };
  const dots = [];
  for(let i = 0; i < steps; i++){
    stepBody(body);
    const { x, y, vx, vy } = body;
    if(hitsBody(x, y) || escaped(x, y, vx, vy, course.outR)) break;
    if(i % 22 === 0) dots.push({ x, y });
  }
  return dots;
}
