declare module 'libheif-js/wasm-bundle.js' {
  type HeifImage = {
    handle: unknown;
    get_width: () => number;
    get_height: () => number;
    free: () => void;
  };
  type Channel = { data: Uint8Array; stride: number; width: number; height: number };
  /** `code` is set when decoding failed. */
  type Decoded = { code?: number; channels: Channel[]; image: unknown };
  type HeifDecoder = { decoder: unknown; decode: (data: Uint8Array) => HeifImage[] };
  const libheif: {
    HeifDecoder: new () => HeifDecoder;
    heif_colorspace: { heif_colorspace_RGB: unknown };
    heif_chroma: { heif_chroma_interleaved_RGB: unknown };
    heif_js_decode_image2: (handle: unknown, space: unknown, chroma: unknown) => Promise<Decoded>;
    heif_image_release: (image: unknown) => void;
    heif_context_free: (context: unknown) => void;
  };
  export default libheif;
}
