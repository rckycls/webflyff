// 2026-12-12 (lag batch 1): what the machine can draw, asked once for a first visit's graphics step. A PC started at Best
// Looking (4x anti-aliasing, a pixel ratio of 2) whatever it was; one with only the processor's graphics, or little
// memory or few cores, now starts at Balanced, and a screen of 1.5 pixels or more per point starts without anti-aliasing.
// A step the player has chosen is never changed by this.

export interface Hardware {
  /** A PC that should not start at Best Looking. */
  weak: boolean;
  /** `devicePixelRatio`: dense screens need no anti-aliasing. */
  pixelRatio: number;
  /** 2026-12-25 (diagnostics): the GPU's name as the browser tells it, '' where it does not; only reported, never judged here. */
  gpu?: string;
}

/**
 * The GPU names of processors' own graphics and of software drawing (as ANGLE names them). Apple's and Intel's Arc are
 * not among them.
 */
const PROCESSOR_GRAPHICS =
  /Intel.*\b(HD|UHD|Iris|GMA)\b|Radeon(\(TM\))?( HD| R\d)? Graphics|Vega \d+ Graphics|SwiftShader|llvmpipe|Basic Render/i;

/** Whether a PC with this GPU name, these logical cores and this much memory (GB, as Chrome rounds it) is weak. */
export function isWeakPc(renderer: string, cores: number | undefined, memoryGb: number | undefined): boolean {
  return PROCESSOR_GRAPHICS.test(renderer) || (cores !== undefined && cores <= 4) || (memoryGb !== undefined && memoryGb <= 4);
}

/** The GPU's name, or '' where the browser does not say (or has no WebGL). The context asked for it is let go. */
function rendererName(doc: Document): string {
  try {
    if (doc.defaultView === null || !('WebGL2RenderingContext' in doc.defaultView)) return '';
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (gl === null) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

let known: Hardware | undefined;

/** The page's hardware, asked once. */
export function pageHardware(doc: Document | undefined): Hardware {
  if (known !== undefined) return known;
  const view = doc?.defaultView;
  if (doc === undefined || view === null || view === undefined) return { weak: false, pixelRatio: 1 };
  const nav = view.navigator as Navigator & { deviceMemory?: number };
  const gpu = rendererName(doc);
  known = { weak: isWeakPc(gpu, nav.hardwareConcurrency, nav.deviceMemory), pixelRatio: view.devicePixelRatio || 1, gpu };
  return known;
}
