/**
 * A shared material is told, before each object it draws, what is that object's own. three.js then sends every value of the material to
 * the graphics card again, its colour lists too, so it is told only what differs from the object before: with the map at rest that was
 * 70 times the same 300 numbers in every frame, and a third of the time a slow phone had.
 */
interface Told { uniforms: Record<string, { value: any }>; uniformsNeedUpdate: boolean }
export function say(m: Told, name: string, v: unknown) { const u = m.uniforms[name]; if (u && u.value !== v) { u.value = v; m.uniformsNeedUpdate = true; } }
/** The same for a list of numbers. It is copied, as lists made anew each frame are never the same one, and one that is changed in place always is. */
export function sayAll(m: Told, name: string, v: ArrayLike<number>) {
  const u = m.uniforms[name], a = u?.value as Float32Array | undefined; if (!a) return; for (let i = 0; i < a.length; i++) { const was = a[i]; a[i] = v[i]; if (a[i] !== was) m.uniformsNeedUpdate = true; }
}
