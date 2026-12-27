import { describe, expect, it, vi } from "vitest";
import mainRenderer from "@/app/webGL/renderers/mainRenderer";
import { createHeatmapLayerRenderer } from "@/app/webGL/renderers/layers/heatmapLayerRenderer";
import generateHeatmapFragmentShader from "@/app/webGL/shaders/heatmapFragmentShader";

vi.mock("@/app/webGL/renderers/layers/imageLayerRenderer", () => ({
  createBackgroundLayerRenderer: () => ({ draw: vi.fn() }),
}));

const createMockGL = () => ({
  createProgram: vi.fn(() => ({})),
  createShader: vi.fn(() => ({})),
  shaderSource: vi.fn(),
  compileShader: vi.fn(),
  getShaderParameter: vi.fn(() => true),
  attachShader: vi.fn(),
  linkProgram: vi.fn(),
  getProgramParameter: vi.fn(() => true),
  createBuffer: vi.fn(() => ({})),
  bindBuffer: vi.fn(),
  bufferData: vi.fn(),
  getAttribLocation: vi.fn(() => 0),
  getUniformLocation: vi.fn((_program: unknown, name: string) => name),
  useProgram: vi.fn(),
  enableVertexAttribArray: vi.fn(),
  vertexAttribPointer: vi.fn(),
  uniform1f: vi.fn(),
  uniform2f: vi.fn(),
  uniform1i: vi.fn(),
  uniform3fv: vi.fn(),
  uniform1fv: vi.fn(),
  activeTexture: vi.fn(),
  createTexture: vi.fn(() => ({})),
  bindTexture: vi.fn(),
  pixelStorei: vi.fn(),
  texImage2D: vi.fn(),
  texParameteri: vi.fn(),
  drawArrays: vi.fn(),
  viewport: vi.fn(),
  enable: vi.fn(),
  blendFunc: vi.fn(),
});

const options = {
  width: 5,
  height: 3,
  influenceRadius: 100,
  minOpacity: 1,
  maxOpacity: 1,
  ticks: [20, 36, 52, 68, 84, 100],
};
const gradient = { 0: "rgb(0, 0, 0)", 1: "rgb(255, 255, 255)" };
const makePoints = (values: number[]) =>
  values.map((value, i) => ({ x: i * 4 + 0.5, y: 0.5, value }));
type MockGL = ReturnType<typeof createMockGL>;
const context = (gl: MockGL) => gl as unknown as WebGLRenderingContext;
const samples = (gl: MockGL): number[] => {
  const data = gl.uniform3fv.mock.calls[0][1] as Float32Array;
  return Array.from(data).filter((_, i) => i % 3 === 2);
};
const draw = (values: number[], ticks = options.ticks) => {
  const gl = createMockGL();
  createHeatmapLayerRenderer(context(gl), makePoints(values), gradient).draw({
    ...options,
    ticks,
  });
  return gl;
};

describe("heatmap renderer", () => {
  it("scales values to the range passed through mainRenderer", async () => {
    const gl = createMockGL();
    const canvas = {
      getContext: () => context(gl),
    } as unknown as HTMLCanvasElement;
    const points = makePoints([20, 60, 100]);
    await mainRenderer(canvas, points, gradient).render({ ...options, points });
    expect(samples(gl)).toEqual([0, 0.5, 1]);
  });

  it("keeps values outside the range unclamped for interpolation", () => {
    expect(samples(draw([-60, 180]))).toEqual([-1, 2]);
  });

  it("subtracts large offsets before the float32 upload", () => {
    const gl = draw(
      [1e9, 1e9 + 1, 1e9 + 2],
      [0, 0.4, 0.8, 1.2, 1.6, 2].map((n) => 1e9 + n),
    );
    expect(samples(gl)).toEqual([0, 0.5, 1]);
  });

  it("turns a map round when low is good, and passes uneven ticks on", () => {
    const falling = draw([0, 5, 10], [20, 16, 12, 8, 4, 0]);
    expect(samples(falling)).toEqual([1, 0.75, 0.5]);
    const speed = draw([100], [0, 5, 25, 100, 300, 1000]);
    expect(speed.uniform1fv).toHaveBeenCalledWith(
      "u_ticks",
      [0, 0.005, 0.025, 0.1, 0.3, 1],
    );
  });

  it("does not draw empty datasets", () => {
    expect(draw([]).drawArrays).not.toHaveBeenCalled();
  });

  it.each([
    [[1, 1, 1, 1, 1, 1]],
    [[0, 1, 2, 2, 3, 4]],
    [[0, 5, 1, 6, 7, 8]],
    [[NaN, 1, 2, 3, 4, 5]],
    [[0, 1, 2, 3, 4, Infinity]],
    [[0, 1]],
  ])("rejects ticks %j", (ticks) => {
    expect(() => draw([1], ticks)).toThrow(RangeError);
  });

  it("clamps once, after interpolation, at the best available precision", () => {
    const shader = generateHeatmapFragmentShader(2);
    expect(shader).toContain("#ifdef GL_FRAGMENT_PRECISION_HIGH");
    expect(shader).toContain("float signal = weightedSum / weightTotal;");
    expect(shader).toContain("clamp((signal - u_ticks[i])");
    expect(shader.match(/clamp\(/g)).toHaveLength(1);
    expect(generateHeatmapFragmentShader(0)).toContain(
      "uniform vec3 u_points[1]",
    );
  });
});
