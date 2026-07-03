import { describe, expect, it } from 'vitest';
import { segmentsToSubtitleClips } from './segments.js';
import { parseWavToFloat32 } from './wav.js';

describe('segmentsToSubtitleClips', () => {
  it('maps segments to subtitle clips on the given track', () => {
    const clips = segmentsToSubtitleClips(
      [
        { startMs: 0, endMs: 1200, text: ' Hello there. ' },
        { startMs: 1500, endMs: 2400, text: 'Second.' },
      ],
      'track-sub',
    );
    expect(clips).toHaveLength(2);
    expect(clips[0]).toMatchObject({
      trackId: 'track-sub',
      assetId: null,
      startMs: 0,
      durationMs: 1200,
      inMs: 0,
      text: 'Hello there.',
    });
    expect(clips[1]!.startMs).toBe(1500);
  });

  it('drops empty-text segments', () => {
    const clips = segmentsToSubtitleClips(
      [{ startMs: 0, endMs: 500, text: '   ' }],
      't',
    );
    expect(clips).toEqual([]);
  });

  it('enforces a minimum duration of 200ms', () => {
    const clips = segmentsToSubtitleClips([{ startMs: 0, endMs: 80, text: 'Hi' }], 't');
    expect(clips[0]!.durationMs).toBe(200);
  });

  it('clamps overlapping segments so they never overlap', () => {
    const clips = segmentsToSubtitleClips(
      [
        { startMs: 0, endMs: 2000, text: 'A' },
        { startMs: 1000, endMs: 3000, text: 'B' },
      ],
      't',
    );
    expect(clips[0]!.startMs + clips[0]!.durationMs).toBeLessThanOrEqual(1000);
    expect(clips[1]!.startMs).toBe(1000);
  });
});

describe('parseWavToFloat32', () => {
  it('parses 16-bit mono PCM into normalized floats', () => {
    // Minimal WAV: RIFF header + fmt chunk (16kHz mono s16le) + data chunk with 2 samples
    const samples = new Int16Array([16384, -32768]);
    const dataSize = samples.byteLength;
    const buf = Buffer.alloc(44 + dataSize);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); // fmt chunk size
    buf.writeUInt16LE(1, 20); // PCM
    buf.writeUInt16LE(1, 22); // mono
    buf.writeUInt32LE(16000, 24); // sample rate
    buf.writeUInt32LE(32000, 28); // byte rate
    buf.writeUInt16LE(2, 32); // block align
    buf.writeUInt16LE(16, 34); // bits per sample
    buf.write('data', 36);
    buf.writeUInt32LE(dataSize, 40);
    Buffer.from(samples.buffer).copy(buf, 44);

    const { audio, sampleRate } = parseWavToFloat32(buf);
    expect(sampleRate).toBe(16000);
    expect(audio).toHaveLength(2);
    expect(audio[0]).toBeCloseTo(0.5, 2);
    expect(audio[1]).toBeCloseTo(-1, 2);
  });
});
