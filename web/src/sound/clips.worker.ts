import { clip } from './clips.ts';
onmessage = (e: MessageEvent<string>) => { const s = clip(e.data); (postMessage as (m: unknown, t: Transferable[]) => void)({ name: e.data, s }, [s.buffer]); };
