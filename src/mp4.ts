/** A minimal MP4 writer for one constant-frame-rate video track, index first. */
export type Mp4Sample = { data: Uint8Array<ArrayBuffer>; key: boolean; /** Presentation order, in frames. */ frame: number };
export type Mp4Track = {
  codec: "avc1" | "vp09";
  /** Contents of the avcC or vpcC box. */
  config: Uint8Array;
  width: number;
  height: number;
  fps: number;
  color?: { primaries: number; transfer: number; matrix: number; fullRange: boolean };
};

const TICKS = 1000;
const ascii = (value: string) => [...value].map((character) => character.charCodeAt(0));
const u16 = (value: number) => [value >>> 8 & 255, value & 255];
const u32 = (value: number) => [value >>> 24 & 255, value >>> 16 & 255, value >>> 8 & 255, value & 255];
type Part = number[] | Uint8Array<ArrayBufferLike>;

function join(parts: Part[]) {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}
const box = (type: string, ...parts: Part[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), ascii(type), body]);
};
const full = (type: string, flags: number, ...parts: Part[]) => box(type, u32(flags), ...parts);
const table = (type: string, rows: number[][]) => full(type, 0, u32(rows.length), join(rows.map((row) => row.flatMap(u32))));

/** Collapses consecutive equal values into [count, value] rows. */
function runs(values: number[]) {
  const rows: number[][] = [];
  for (const value of values) {
    const last = rows.at(-1);
    if (last && last[1] === value) last[0] += 1; else rows.push([1, value]);
  }
  return rows;
}

const IDENTITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

export function writeMp4(track: Mp4Track, samples: Mp4Sample[]): Blob {
  const { fps, width, height, color } = track;
  const timescale = fps * TICKS;
  const duration = samples.length * TICKS;
  // Encoders may reorder frames. Samples stay in decode order; the shift keeps
  // composition offsets positive and the edit list removes it on playback.
  const shift = Math.max(0, ...runs(samples.map((sample, index) => index - sample.frame)).map(([, value]) => value));
  const offsets = samples.map((sample, index) => (sample.frame - index + shift) * TICKS);
  const perChunk = fps;
  const chunkCount = Math.ceil(samples.length / perChunk);
  const remainder = samples.length % perChunk;

  const entry = box(track.codec, new Uint8Array(6), u16(1), new Uint8Array(16), u16(width), u16(height), u32(0x480000), u32(0x480000),
    u32(0), u16(1), new Uint8Array(32), u16(24), u16(0xffff),
    box(track.codec === "avc1" ? "avcC" : "vpcC", track.config),
    color ? box("colr", ascii("nclx"), u16(color.primaries), u16(color.transfer), u16(color.matrix), [color.fullRange ? 128 : 0]) : []);
  const ftyp = box("ftyp", ascii("isom"), u32(0x200), ascii(track.codec === "avc1" ? "isomiso2avc1mp41" : "isomiso2mp41"));

  const moov = (dataStart: number) => {
    const chunkOffsets: number[][] = [];
    let position = dataStart;
    samples.forEach((sample, index) => {
      if (index % perChunk === 0) chunkOffsets.push([position]);
      position += sample.data.length;
    });
    const chunks = [[1, Math.min(perChunk, samples.length), 1]];
    if (remainder && chunkCount > 1) chunks.push([chunkCount, remainder, 1]);
    return box("moov",
      full("mvhd", 0, u32(0), u32(0), u32(timescale), u32(duration), u32(0x10000), u16(0x100), new Uint8Array(10), IDENTITY, new Uint8Array(24), u32(2)),
      box("trak",
        full("tkhd", 3, u32(0), u32(0), u32(1), u32(0), u32(duration), new Uint8Array(16), IDENTITY, u16(width), u16(0), u16(height), u16(0)),
        box("edts", full("elst", 0, u32(1), u32(duration), u32(shift * TICKS), u32(0x10000))),
        box("mdia",
          full("mdhd", 0, u32(0), u32(0), u32(timescale), u32(duration), u16(0x55c4), u16(0)),
          full("hdlr", 0, u32(0), ascii("vide"), new Uint8Array(12), ascii("Video"), [0]),
          box("minf",
            full("vmhd", 1, new Uint8Array(8)),
            box("dinf", full("dref", 0, u32(1), full("url ", 1))),
            box("stbl",
              full("stsd", 0, u32(1), entry),
              table("stts", [[samples.length, TICKS]]),
              offsets.some(Boolean) ? table("ctts", runs(offsets)) : [],
              table("stss", samples.flatMap((sample, index) => sample.key ? [[index + 1]] : [])),
              table("stsc", chunks),
              full("stsz", 0, u32(0), u32(samples.length), join(samples.map((sample) => u32(sample.data.length)))),
              table("stco", chunkOffsets))))));
  };
  const size = samples.reduce((sum, sample) => sum + sample.data.length, 0);
  const start = ftyp.length + moov(0).length + 8;
  if (start + size > 0xffffffff) throw new Error("视频超过 4 GB，请分成几段导出。");
  return new Blob([ftyp, moov(start), join([u32(size + 8), ascii("mdat")]), ...samples.map((sample) => sample.data)], { type: "video/mp4" });
}
