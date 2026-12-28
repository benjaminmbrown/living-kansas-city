import type * as THREE from 'three';

/**
 * The page and the graphics card each hold a copy of every shape. A phone has little room, so what is drawn but never read again
 * gives up the page's copy once it is uploaded. Not for a shape that is changed, measured or copied later, nor for one that is
 * disposed of and drawn again. A lost graphics context reloads the page, so nothing is needed for that.
 */
export function once<T extends THREE.BufferAttribute>(a: T): T { a.onUpload(function (this: any) { this.array = null; } as any); return a; }
/** The same for every part of a shape. Its bounds are measured first: the renderer asks for them on the first draw, just after the upload. */
export function lean<T extends THREE.BufferGeometry>(g: T): T { if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere(); for (const a of Object.values(g.attributes)) once(a as THREE.BufferAttribute); if (g.index) once(g.index); return g; }
/** The same for a picture made from numbers; its size stays known. */
export function leanPicture<T extends THREE.DataTexture>(t: T): T { t.onUpdate = () => { t.onUpdate = null; t.image = { ...t.image, data: null as any }; }; return t; }
/** The same for a picture that came as a file: unpacked it takes four bytes for every pixel, so a small file can hold on to tens of megabytes. */
export function leanFile(t: THREE.Texture): THREE.Texture { t.onUpdate = () => { t.onUpdate = null; const b = t.image as ImageBitmap; t.image = { width: b.width, height: b.height }; b.close(); }; return t; }
