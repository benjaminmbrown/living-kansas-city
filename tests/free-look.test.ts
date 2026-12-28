import { beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";

/** The camera in both its ways: circling a point on the ground, and looking around from one spot. */
const heard: Record<string, (e: any) => void> = {};
beforeAll(() => { vi.stubGlobal("addEventListener", (k: string, f: any) => { heard[k] = f; }); });
const rig = async (ground = 20) => {
  const on: Record<string, (e: any) => void> = {}, el: any = { clientHeight: 800, setPointerCapture() {}, addEventListener: (k: string, f: any) => { on[k] = f; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }) };
  const { CameraRig, NEAREST } = await import("../web/src/engine/camera.ts"); const flat = (r: THREE.Ray, o = new THREE.Vector3()) => r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground), o);
  const r = new CameraRig(el, flat, () => ground); r.resize(1200, 800); r.snap({ x: 0, z: 0, dist: 600, az: 0, tilt: 40 }); const run = (n = 90) => { for (let i = 0; i < n; i++) r.update(1 / 30); }; run();
  const drag = (dx: number, dy: number) => { on.pointerdown({ pointerId: 1, clientX: 600, clientY: 400, button: 0 }); for (let i = 1; i <= 10; i++) on.pointermove({ pointerId: 1, clientX: 600 + (dx * i) / 10, clientY: 400 + (dy * i) / 10 }); on.pointerup({ pointerId: 1 }); };
  const wheel = (d: number, n = 1) => { for (let i = 0; i < n; i++) on.wheel({ deltaY: d, deltaMode: 0, clientX: 600, clientY: 400, preventDefault() {} }); }; const key = (k: string, n: number) => { heard.keydown({ key: k, target: { closest: () => null } }); run(n); heard.keyup({ key: k }); run(); };
  return { r, run, drag, wheel, key, NEAREST, dir: () => r.cam.getWorldDirection(new THREE.Vector3()) };
};
const HALF = (deg: number) => Math.tan((deg * Math.PI) / 360);

describe("zoom", () => {
  it("comes down to a house, and no nearer", async () => { const { r, run, wheel, NEAREST } = await rig(); wheel(-240, 60); run(); expect(NEAREST).toBeLessThan(40); expect(r.pose.dist).toBeCloseTo(NEAREST, 1); expect(r.cam.position.y).toBeGreaterThan(21); });
});
describe("free look", () => {
  it("keeps what is in the middle there, and its size, going in and coming out", async () => {
    const { r, run } = await rig(), size = () => r.pose.dist * HALF(r.cam.fov), at = [r.pose.x, r.pose.z], s = size(); r.look(true); run();
    expect(r.cam.fov).toBe(55); expect(r.pose.x).toBeCloseTo(at[0], 0); expect(r.pose.z).toBeCloseTo(at[1], 0); expect(size() / s).toBeCloseTo(1, 1);
    r.look(false); run(); expect(r.cam.fov).toBe(20); expect(r.pose.x).toBeCloseTo(at[0], 0); expect(size() / s).toBeCloseTo(1, 1);
  });
  it("turns the head without moving the eye, and can look at the sky", async () => {
    const { r, run, drag, dir } = await rig(); r.look(true); run(); const p = r.cam.position.clone(); drag(200, 0); run(); expect(r.cam.position.distanceTo(p)).toBeLessThan(0.01); expect(Math.abs(dir().x)).toBeGreaterThan(0.1);
    drag(0, 780); run(); expect(dir().y).toBeGreaterThan(0.2); expect(r.cam.position.distanceTo(p)).toBeLessThan(0.01); for (const v of Object.values(r.pose)) expect(Number.isFinite(v)).toBe(true);
  });
  it("walks where it looks and never under the ground", async () => {
    const { r, run, key, wheel } = await rig(); r.look(true); run(); const z = r.cam.position.z; key("w", 30); expect(r.cam.position.z).toBeLessThan(z - 20); key("c", 400); wheel(-240, 80); run(); expect(r.cam.position.y).toBeGreaterThanOrEqual(21.69);
  });
  it("comes back without a jump, even from looking up", async () => {
    const { r, run, drag, dir } = await rig(); r.look(true); run(); drag(0, 780); run(); const p = r.cam.position.clone(), d = dir(); r.look(false); r.update(1 / 120); expect(dir().dot(d)).toBeGreaterThan(0.99); expect(r.cam.position.distanceTo(p)).toBeLessThan(p.y); run(); const { lowest } = await import("../web/src/engine/camera.ts"); expect(r.pose.tilt).toBeGreaterThanOrEqual(lowest(r.pose.dist) - 0.1); expect(r.cam.position.y).toBeGreaterThan(21);
  });
  it("goes into an address and comes back out of it at the same spot", async () => {
    const { readView } = await import("../web/src/engine/camera.ts"), a = await rig(), b = await rig(); expect(a.r.address()).toMatch(/^-?\d+,-?\d+,\d+,\d+,\d+$/); a.r.look(true); a.run(); a.drag(300, 600); a.run(); const s = a.r.address(), v = readView(s)!;
    b.r.stand(v); b.run(1); expect(b.r.free).toBe(true); expect(b.r.cam.position.distanceTo(a.r.cam.position)).toBeLessThan(1.5); expect(b.dir().dot(a.dir())).toBeGreaterThan(0.999); expect(b.r.address().split(',').slice(5)).toEqual(s.split(',').slice(5)); expect(readView(a.r.address(true))!.eye).toBeNull();
    for (const bad of ["", "1,2,3", "1,2,3,4,x", "1,,3,4,5", "1,2,3,4,5,6"]) expect(readView(bad)).toBeNull();
  });
  it("ends when a flight or a ride begins", async () => { const { r, run } = await rig(); let said: boolean[] = []; r.onFree = (v) => said.push(v); r.look(true); run(5); r.flyTo({ x: 500 }, 0.1); run(); expect(r.free).toBe(false); expect(r.pose.x).toBeCloseTo(500, 0); r.look(true); r.startFollow(() => new THREE.Vector3(9, 20, 9)); expect(said).toEqual([true, false, true, false]); });
});
