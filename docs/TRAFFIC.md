# The simulated street traffic

Every vehicle is made up. Near the camera each one is a model with somewhere to go; farther off the ground shader paints them on the road. In the Normal mode of the layers panel (see `layers.ts`) all are painted ones, except while a visitor walks, rides or drives.

| File | What it does |
|---|---|
| `web/src/live/streetnet.ts` | Cuts the mapped roads where they meet, joins them over the edges of the map squares, and works out the way to a destination |
| `web/src/live/trips.ts` | The vehicles: lanes, curves at corners, following, lights and signs, giving way, coming and going |
| `web/src/live/queues.ts` | Where to stop, and when a way is free. Also used by walks, bike rides and drives |
| `web/src/live/cars.ts` | Brings both together with the map, and draws |
| `web/src/engine/ground.ts` | The painted ones |

## Finding the way

A destination has a flow field: from every corner, the seconds that are left. All who go there share it. It has two layers, so that squares can load and unload one by one:

1. In each square, the seconds from every corner to every gate (a corner on the edge of the square). Worked out once per square, a few milliseconds of it in each picture.
2. Over all squares, the seconds from every gate to the destination. For a destination beyond the loaded squares, the straight distance from the gates on the outside is added.

At a corner a driver takes the road with the least time left, plus a little that differs by driver, plus a penalty for a road that is fuller than it should be at this hour. Without that last part all would crowd on the few quickest roads.

Where divided roads cross, the map has several corners a few metres apart. They count as one junction: one curve leads over all of them, and nobody drives in unless there is room to leave.

## Coming and going

Vehicles live in a circle round the camera (`uCars`), in view or not. A painted one that comes into the circle becomes a model at the same spot. One that leaves is dropped; a painted one there does not match it, so cars dwindle at the edge of the circle while the painted ones fade in. The same happens where the map breaks a road off with nothing after it. Out of view, the number is kept close to what is painted elsewhere, and all share a fixed time in each picture: on a slow machine they think less often. Where even that is not enough, the circle becomes smaller.

## Known limits

- Trips do not start or end in driveways or parking lots yet; whoever arrives sets out for another place.
- Where the map draws a ramp and a highway into each other, two vehicles can overlap for a moment, and now and then on a corner too (fewer than 1 in 100 at any time at rush hour).
- Vehicles do not stop for people on foot.
- A junction without a mapped signal is driven by giving way.

Tests: `npx vitest run tests/streetnet.test.ts tests/trips.test.ts`
