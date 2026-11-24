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

// Apple macOS / iOS Liquid Glass inspired silk-wave domain-warped shader.
// Restrained, airy pearl/slate base with clearly visible flowing silk-glass
// wave folds and delicate specular sheen — never over-saturated.
const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform float u_dark;

// Smooth flowing silk wave field via layered domain-warped sine folds
float silkField(vec2 p, float t) {
  vec2 q = p;
  q.x += 0.35 * sin(p.y * 2.2 + t * 0.45);
  q.y += 0.28 * cos(p.x * 1.9 - t * 0.38);

  float w1 = sin(q.x * 2.8 + q.y * 1.6 + t * 0.55);
  float w2 = sin(q.x * 1.7 - q.y * 2.6 - t * 0.42 + w1 * 0.85);
  float w3 = cos(q.x * 3.4 + q.y * 2.4 + t * 0.32 - w2 * 0.7);
  return (w1 * 0.42 + w2 * 0.38 + w3 * 0.20) * 0.5 + 0.5;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5) * 1.55;

  float t = u_time;
  float f1 = silkField(p, t);
  float f2 = silkField(p * 1.35 + vec2(0.8, -0.5), t * 0.82 + 2.1);

  // Compute subtle optical normal for liquid-glass specular ridge highlights
  float eps = 0.015;
  float fx = silkField(p + vec2(eps, 0.0), t) - f1;
  float fy = silkField(p + vec2(0.0, eps), t) - f1;
  vec3 normal = normalize(vec3(-fx * 5.2, -fy * 5.2, 1.0));
  vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.75));
  float spec = pow(max(dot(normal, lightDir), 0.0), 10.0);
  float rim = smoothstep(0.42, 0.92, f1 * 0.65 + f2 * 0.35);

  // Light mode: airy Apple pearl-white + soft cool mist + subtle warm whisper
  vec3 lightBase   = vec3(0.968, 0.974, 0.986); // #f7f8fb
  vec3 lightFold   = vec3(0.915, 0.935, 0.968); // soft ice-slate silk shadow
  vec3 lightWarm   = vec3(0.996, 0.935, 0.885); // delicate warm peach-orange tint
  vec3 lightCool   = vec3(0.905, 0.948, 0.992); // delicate frosted sky tint
  vec3 lightCol = mix(lightBase, lightFold, smoothstep(0.2, 0.85, f1) * 0.72);
  lightCol = mix(lightCol, lightWarm, smoothstep(0.45, 0.95, f2) * 0.42);
  lightCol = mix(lightCol, lightCool, smoothstep(0.35, 0.9, 1.0 - f2) * 0.35);
  // Crisp liquid-glass specular ridge highlight
  lightCol += vec3(1.0, 0.995, 0.99) * spec * 0.24;
  lightCol = mix(lightCol, vec3(1.0), rim * 0.14);

  // Dark mode: deep Apple midnight obsidian + soft glass ridges + subtle warm/cool glint
  vec3 darkBase    = vec3(0.039, 0.055, 0.094); // #0a0e18
  vec3 darkFold    = vec3(0.075, 0.105, 0.175); // silky slate-blue wave fold
  vec3 darkWarm    = vec3(0.220, 0.115, 0.068); // restrained warm amber-orange glint
  vec3 darkCool    = vec3(0.068, 0.135, 0.220); // frosted glass blue glint
  vec3 darkCol = mix(darkBase, darkFold, smoothstep(0.18, 0.86, f1) * 0.82);
  darkCol = mix(darkCol, darkWarm, smoothstep(0.55, 0.96, f2) * 0.34);
  darkCol = mix(darkCol, darkCool, smoothstep(0.42, 0.92, 1.0 - f2) * 0.36);
  darkCol += vec3(0.82, 0.90, 1.0) * spec * 0.14;
  darkCol += vec3(1.0, 0.65, 0.35) * pow(spec, 2.0) * 0.06;

  vec3 col = mix(lightCol, darkCol, u_dark);
  gl_FragColor = vec4(col, 1.0);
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
      // Half-res render scaled smoothly by CSS keeps GPU load tiny & waves ultra-silky
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.65
      const w = Math.max(1, Math.floor(window.innerWidth * scale))
      const h = Math.max(1, Math.floor(window.innerHeight * scale))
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
      const elapsed = reducedMotion ? 1.8 : (now - start) / 1000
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
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f7f8fb] select-none dark:bg-[#0a0e18]"
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full block"
      />
    </div>
  )
}
