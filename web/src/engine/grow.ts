/** A list of numbers that grows, kept as 32 bit floats outside the part of memory that the browser has to go through and clear: for shapes with a hundred thousand corners. Takes `push` as a list does. */
export class Grow {
  length = 0; private at: Float32Array; constructor(room = 4096) { this.at = new Float32Array(room); }
  push(...v: number[]) { const n = this.length + v.length; if (n > this.at.length) { const a = new Float32Array(Math.max(n, this.at.length * 2)); a.set(this.at.subarray(0, this.length)); this.at = a; } for (let i = 0; i < v.length; i++) this.at[this.length + i] = v[i]; return (this.length = n); }
  get(i: number) { return this.at[i]; }
  /** What is in it, in no more room than that takes. */
  done(): Float32Array<ArrayBuffer> { return this.at.slice(0, this.length) as Float32Array<ArrayBuffer>; }
}
