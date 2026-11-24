'use client'

import { useEffect, useRef } from 'react'

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// Terraced morphing translucent glass contours shader:
// Inspired by minimalist stepped liquid-glass topography with crisp top-left
// specular bevel rims, soft ambient edge shadows, wide negative space, and
// AIHubTools' brand palette (clean alabaster/navy + restrained #FF6B00 glint).
const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;

// Smooth 2D hash + value noise for organic evolving topographic lobes
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Smooth slowly-morphing organic heightfield with broad plateaus & nested lobes
float heightField(vec2 p, float t) {
  vec2 warp = vec2(
    noise(p * 0.85 + vec2(t * 0.14, -t * 0.11)),
    noise(p * 0.85 + vec2(-t * 0.12 + 4.3, t * 0.15 + 1.9))
  );
  vec2 q = p + (warp - 0.5) * 1.15;

  float n1 = noise(q * 1.15 + vec2(t * 0.09, t * 0.07));
  float n2 = noise(q * 2.15 - vec2(t * 0.08, -t * 0.10) + 7.1);
  float h = n1 * 0.72 + n2 * 0.28;
  // Gentle contrast curve to create airy open plateaus + clustered concentric ridges
  return smoothstep(0.14, 0.88, h);
}

// Smoothly terraced glass height so each contour forms a physical beveled glass plate
float terracedHeight(float h, float levels) {
  float s = h * levels;
  float idx = floor(s);
  float frac = fract(s);
  // Crisp glass bevel transition concentrated near the step edge
  float bevel = smoothstep(0.82, 1.0, frac);
  return (idx + bevel) / levels;
}

void main() {
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((v_uv.x - 0.5) * aspect, v_uv.y - 0.5) * 2.35;

  float t = u_time * 0.65;
  float levels = 6.5;

  float h0 = heightField(p, t);
  float eps = 0.0045;
  float hx = heightField(p + vec2(eps, 0.0), t);
  float hy = heightField(p + vec2(0.0, eps), t);

  float th0 = terracedHeight(h0, levels);
  float thx = terracedHeight(hx, levels);
  float thy = terracedHeight(hy, levels);

  // Surface normal of the stepped glass plates
  vec2 grad = vec2(thx - th0, thy - th0) / eps;
  float slope = length(grad);

  // Crisp contour rim mask where the glass bevel steps up
  float rimMask = smoothstep(0.18, 1.65, slope);

  // Overhead / top-left studio lighting for physical glass bevel highlight & shadow
  vec3 normal = normalize(vec3(-grad.x * 0.58, -grad.y * 0.58, 1.0));
  vec3 keyLight = normalize(vec3(-0.55, 0.68, 0.48));
  vec3 fillLight = normalize(vec3(0.45, -0.50, 0.74));

  float diff = max(dot(normal, keyLight), 0.0);
  float shadowSide = max(dot(normal, -keyLight), 0.0);
  float spec = pow(max(dot(reflect(-keyLight, normal), vec3(0.0, 0.0, 1.0)), 0.0), 18.0);
  float warmGlint = pow(max(dot(reflect(-fillLight, normal), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);

  // Soft ambient occlusion shadow hugging the bottom edge of each glass layer
  float frac = fract(h0 * levels);
  float stepShadow = smoothstep(0.68, 0.86, frac) * (1.0 - smoothstep(0.86, 0.99, frac));

  // ---- LIGHT MODE (Minimalist White Glass + subtle AIHubTools brand-orange glint) ----
  vec3 lLow   = vec3(0.922, 0.933, 0.949); // #ebeff2 soft off-white glass
  vec3 lHigh  = vec3(0.984, 0.988, 0.992); // #fbfcfd airy pure white plateau
  vec3 lCol   = mix(lLow, lHigh, th0 * 0.85 + 0.15);
  // Subtle ambient shadow on shadow-facing bevels
  lCol -= vec3(0.085, 0.088, 0.095) * (shadowSide * rimMask * 0.85 + stepShadow * 0.36);
  // Crisp bright white specular bevel highlight (signature Vecteezy glass ridge)
  lCol += vec3(0.11, 0.112, 0.116) * (diff * rimMask * 0.65 + spec * 0.85);
  // Delicate AIHubTools brand-orange (#FF6B00) optical rim glint on sharp ridges only
  lCol = mix(lCol, vec3(1.0, 0.62, 0.34), warmGlint * rimMask * 0.14);

  // ---- DARK MODE (AIHubTools Brand Navy #0B1220 Glass + subtle #FF6B00 glint) ----
  vec3 dLow   = vec3(0.039, 0.063, 0.118); // #0a101e deep brand navy
  vec3 dHigh  = vec3(0.078, 0.114, 0.196); // #141d32 elevated frosted navy plate
  vec3 dCol   = mix(dLow, dHigh, th0 * 0.88 + 0.12);
  // Crisp shadow crease under each glass step
  dCol -= vec3(0.030, 0.040, 0.065) * (shadowSide * rimMask * 0.9 + stepShadow * 0.45);
  // Crisp cool-white frosted glass ridge highlight
  dCol += vec3(0.24, 0.28, 0.36) * (diff * rimMask * 0.55 + spec * 0.72);
  // Delicate AIHubTools brand-orange (#FF6B00) rim glint on sharp ridges
  dCol += vec3(1.0, 0.45, 0.08) * (warmGlint * rimMask * 0.22);

  vec3 col = mix(lCol, dCol, u_dark);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`

export function ChatWavyBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    })
    if (!gl) return

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
      }
      return sh
    }

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC)
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC)
    if (!vs || !fs) return

    const prog = gl.createProgram()
    if (!prog) return
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )
    const aPos = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const uTime = gl.getUniformLocation(prog, 'u_time')
    const uRes = gl.getUniformLocation(prog, 'u_res')
    const uDark = gl.getUniformLocation(prog, 'u_dark')

    let darkTarget = document.documentElement.classList.contains('dark') ? 1 : 0
    let darkCurrent = darkTarget

    const themeObserver = new MutationObserver(() => {
      darkTarget = document.documentElement.classList.contains('dark') ? 1 : 0
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    const resize = () => {
      // Crisp native resolution (capped at 1.5x DPR) so beveled glass contour lines stay razor-sharp
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = Math.max(1, Math.floor(window.innerWidth * dpr))
      const h = Math.max(1, Math.floor(window.innerHeight * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
      }
    }
    resize()
    window.addEventListener('resize', resize, { passive: true })

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let rafId = 0
    const start = performance.now()

    const render = (now: number) => {
      const elapsed = reducedMotion ? 2.4 : (now - start) / 1000
      darkCurrent += (darkTarget - darkCurrent) * 0.08
      gl.uniform1f(uTime, elapsed)
      gl.uniform2f(uRes, canvas.width, canvas.height)
      gl.uniform1f(uDark, darkCurrent)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(render)
      }
    }

    rafId = window.requestAnimationFrame(render)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      themeObserver.disconnect()
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f4f6f9] select-none dark:bg-[#0a101e]"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
      />
    </div>
  )
}
