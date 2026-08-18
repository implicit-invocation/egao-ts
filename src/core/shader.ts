export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
precision highp usampler2D;

uniform usampler2D uFrame;
uniform ivec2 uLogicalSize;
uniform vec4 uForeground;
uniform vec4 uBackground;
uniform vec4 uViewport;
uniform float uBrightness;
uniform float uScanlines;
uniform float uVignette;
uniform float uGlow;
uniform vec2 uCanvasSize;

in vec2 vUv;
out vec4 outColor;

float bitAt(ivec2 p) {
  if (p.x < 0 || p.y < 0 || p.x >= uLogicalSize.x || p.y >= uLogicalSize.y) {
    return 0.0;
  }
  int byteX = p.x / 8;
  int bitIndex = 7 - (p.x % 8);
  uint packed = texelFetch(uFrame, ivec2(byteX, p.y), 0).r;
  return (packed & (1u << uint(bitIndex))) != 0u ? 1.0 : 0.0;
}

void main() {
  vec2 canvasPx = vUv * uCanvasSize;
  vec2 local = (canvasPx - uViewport.xy) / max(uViewport.zw, vec2(1.0));

  if (local.x < 0.0 || local.y < 0.0 || local.x > 1.0 || local.y > 1.0) {
    outColor = uBackground;
    return;
  }

  // Flip Y so generated frames are not vertically inverted relative to GIF origin.
  vec2 logicalUv = vec2(local.x, 1.0 - local.y);
  vec2 logicalPx = logicalUv * vec2(uLogicalSize);
  ivec2 p = ivec2(floor(logicalPx));
  p = clamp(p, ivec2(0), uLogicalSize - ivec2(1));

  float center = bitAt(p);
  float lit = center;
  if (uGlow > 0.0) {
    float glow = clamp(uGlow, 0.0, 3.0);
    float coreR = 0.50 + 0.08 * min(glow, 1.5);
    float haloR = 0.72 + 0.18 * min(glow, 1.5);
    float core = 0.0;
    float halo = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        ivec2 q = p + ivec2(i, j);
        float bit = bitAt(q);
        if (bit <= 0.0) continue;
        float dist = length(logicalPx - (vec2(q) + 0.5));
        core = max(core, 1.0 - smoothstep(coreR * 0.62, coreR, dist));
        halo += bit * exp(-(dist * dist) / (haloR * haloR));
      }
    }
    lit = clamp(core + halo * (0.10 + 0.08 * min(glow, 1.5)), 0.0, 1.0);
  }

  vec4 color = mix(uBackground, uForeground, lit);
  color.rgb *= uBrightness;

  if (uScanlines > 0.0) {
    float line = step(0.5, fract(logicalUv.y * float(uLogicalSize.y) * 0.5));
    color.rgb *= mix(1.0, 1.0 - uScanlines * 0.45, line);
  }

  if (uVignette > 0.0) {
    vec2 centered = logicalUv * 2.0 - 1.0;
    float falloff = clamp(dot(centered, centered), 0.0, 1.0);
    color.rgb *= 1.0 - falloff * uVignette;
  }

  outColor = color;
}
`;

export function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("Failed to create WebGL shader.");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? "unknown shader error";
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) {
    throw new Error("Failed to create WebGL program.");
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? "unknown program error";
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}
