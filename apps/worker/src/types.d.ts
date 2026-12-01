declare module 'libheif-js/wasm-bundle.js' {
  type Frame = { data: Uint8Array | Buffer; width: number; height: number };
  type HeifImage = {
    get_width: () => number;
    get_height: () => number;
    display: (frame: Frame, done: (shown: Frame | null) => void) => void;
    free: () => void;
  };
  const libheif: {
    HeifDecoder: new () => { decode: (data: Uint8Array) => HeifImage[] };
  };
  export default libheif;
}
