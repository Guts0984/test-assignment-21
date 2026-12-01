import { crc32, deflateSync } from 'node:zlib';

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const frame = Buffer.alloc(body.length + 8);
  frame.writeUInt32BE(data.length, 0);
  body.copy(frame, 4);
  frame.writeUInt32BE(crc32(body), body.length + 4);
  return frame;
};

/** A small PNG encoder, so demo photos need no binary files in the repository. */
export const gradientPng = (width: number, height: number, hue: number): Buffer => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = width * 3 + 1;
  const pixels = Buffer.alloc(row * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const stripe = (Math.floor((x + y) / 90) + hue) % 3;
      const at = y * row + 1 + x * 3;
      pixels[at] = Math.floor((x / width) * 200) + (stripe === 0 ? 55 : 0);
      pixels[at + 1] = Math.floor((y / height) * 200) + (stripe === 1 ? 55 : 0);
      pixels[at + 2] = ((hue * 47) % 160) + (stripe === 2 ? 80 : 20);
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};
