import { GIFEncoder, applyPalette, quantize } from "gifenc";
const output = GIFEncoder();
let palette: number[][];
// A single palette avoids flicker and repeated full-frame quantization.
self.onmessage = ({ data: { pixels, sample, w, h, index, last } }) => {
  if (sample) palette = quantize(sample, 256);
  output.writeFrame(applyPalette(pixels, palette), w, h, {
    palette: index === 0 ? palette : undefined,
    repeat: 0,
    // GIF stores hundredths of seconds. Alternate delays for exactly 8 fps.
    delay: index % 2 ? 130 : 120,
  });
  if (last) {
    output.finish();
    const bytes = output.bytes();
    self.postMessage(bytes, { transfer: [bytes.buffer] });
  } else self.postMessage(null);
};
