/** Parse a 16-bit PCM WAV buffer into normalized Float32 samples. */
export function parseWavToFloat32(buf: Buffer): { audio: Float32Array; sampleRate: number } {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file');
  }
  let offset = 12;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let channels = 0;
  let dataStart = -1;
  let dataSize = 0;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'fmt ') {
      const format = buf.readUInt16LE(offset + 8);
      if (format !== 1) throw new Error(`Unsupported WAV format ${format} (need PCM)`);
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (chunkId === 'data') {
      dataStart = offset + 8;
      dataSize = chunkSize;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (dataStart < 0) throw new Error('WAV has no data chunk');
  if (bitsPerSample !== 16 || channels !== 1) {
    throw new Error(`Expected 16-bit mono PCM, got ${bitsPerSample}-bit ${channels}ch`);
  }
  const sampleCount = Math.floor(dataSize / 2);
  const audio = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    audio[i] = buf.readInt16LE(dataStart + i * 2) / 32768;
  }
  return { audio, sampleRate };
}
