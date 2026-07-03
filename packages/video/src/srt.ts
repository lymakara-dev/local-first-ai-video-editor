export interface SrtSegment {
  startMs: number;
  endMs: number;
  text: string;
}

function ts(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const mm = Math.floor(ms % 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(mm, 3)}`;
}

export function segmentsToSrt(segs: SrtSegment[]): string {
  return segs
    .map((seg, i) => `${i + 1}\n${ts(seg.startMs)} --> ${ts(seg.endMs)}\n${seg.text}\n`)
    .join('\n');
}
