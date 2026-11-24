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

// Adobe Stock #2067138902 inspired seamless grainy liquid-mesh gradient shader
// tuned to AIHubTools' color palette (light warm alabaster + brand-orange plumes;
// dark brand-navy #0B1220 + warm sunset-orange plumes) with fine analog film grain.
const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = v_uv;
  float t = u_time * 0.42;

  // Seamless fluid domain warp creating broad undulating color tongues
  vec2 warp = vec2(
    sin(uv.y * 2.4 + t * 0.9) * 0.16 + cos(uv.x * 1.8 - t * 0.65) * 0.12,
    cos(uv.x * 2.2 + t * 0.8) * 0.14 + sin(uv.y * 1.9 + t * 0.7) * 0.10
  );
  vec2 p = uv + warp;

  // Broad left-to-right diagonal plume sweep (matches Adobe Stock reference layout)
  float n1 = valueNoise(p * 1.65 + vec2(t * 0.28, -t * 0.18));
  float n2 = valueNoise(p * 2.4 - vec2(t * 0.22, t * 0.25) + 4.7);
  float plume = clamp((1.0 - p.x * 0.88) * 0.62 + n1 * 0.48 + (n2 - 0.5) * 0.22, 0.0, 1.0);
  float midBand = smoothstep(0.18, 0.72, plume);
  float corePlume = smoothstep(0.52, 0.96, plume);
  float glowPocket = smoothstep(0.35, 0.85, n2 * (1.0 - uv.y * 0.35));

  // ---- LIGHT MODE (AIHubTools airy warm white + soft sunset orange plumes, 100% readable) ----
  vec3 lIvory  = vec3(0.988, 0.984, 0.978); // #fcfbf9 clean alabaster ivory
  vec3 lCream  = vec3(0.996, 0.942, 0.878); // #fef0e0 warm sunlit cream
  vec3 lPeach  = vec3(0.996, 0.835, 0.695); // #fed5b1 soft apricot-orange sweep
  vec3 lOrange = vec3(0.992, 0.682, 0.462); // #fdae76 AIHubTools brand-orange heart (readable)

  vec3 lightCol = mix(lIvory, lCream, smoothstep(0.08, 0.65, midBand));
  lightCol = mix(lightCol, lPeach, smoothstep(0.28, 0.86, plume));
  lightCol = mix(lightCol, lOrange, corePlume * 0.72);
  lightCol = mix(lightCol, lCream, glowPocket * 0.26);

  // ---- DARK MODE (AIHubTools Brand Navy #0B1220 + warm glowing brand-orange plumes) ----
  vec3 dNavy   = vec3(0.043, 0.071, 0.125); // #0b1220 brand navy
  vec3 dSlate  = vec3(0.082, 0.106, 0.178); // #151b2d midnight slate
  vec3 dAmber  = vec3(0.285, 0.138, 0.072); // deep warm ember midtone
  vec3 dOrange = vec3(0.560, 0.235, 0.068); // warm AIHubTools orange plume

  vec3 darkCol = mix(dNavy, dSlate, smoothstep(0.08, 0.65, midBand));
  darkCol = mix(darkCol, dAmber, smoothstep(0.30, 0.86, plume));
  darkCol = mix(darkCol, dOrange, corePlume * 0.62);
  darkCol = mix(darkCol, dSlate, glowPocket * 0.24);

  vec3 col = mix(lightCol, darkCol, u_dark);

  // Fine tactile analog film-grain noise texture (softly animated, zero banding)
  float grainSeed = floor(u_time * 18.0) * 0.17;
  float g1 = hash21(gl_FragCoord.xy + vec2(grainSeed * 19.3, grainSeed * 37.1));
  float g2 = hash21(gl_FragCoord.xy * 0.5 + vec2(grainSeed * 11.7, grainSeed * 29.4));
  float grain = (g1 * 0.7 + g2 * 0.3) - 0.5;
  float grainStrength = mix(0.048, 0.055, u_dark);
  col += grain * grainStrength;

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
      antialias: false,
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
      const elapsed = reducedMotion ? 1.5 : (now - start) / 1000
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
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#fcfbf9] select-none dark:bg-[#0b1220]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  )
}
