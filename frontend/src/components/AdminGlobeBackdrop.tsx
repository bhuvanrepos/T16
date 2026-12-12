import React, { useEffect, useRef } from "react";

interface AdminGlobeBackdropProps {
  darkMode?: boolean;
  /** Optional relative sphere radius multiplier */
  sphereScale?: number;
  /** Render atmospheric corona, drifting 3D cloud wisps, and orbiting ion rings around a live Leaflet Satellite globe */
  atmosOnly?: boolean;
}

// High-detail continent & island polygons [lon, lat] for instant Web Mercator Earth fallback
const WORLD_CONTINENTS: [number, number][][] = [
  [
    [-168, 65], [-160, 71], [-135, 70], [-100, 73], [-80, 70], [-65, 62], [-55, 52],
    [-64, 45], [-75, 35], [-81, 25], [-83, 29], [-90, 29], [-97, 26], [-96, 19],
    [-87, 21], [-88, 16], [-83, 14], [-83, 9], [-78, 8], [-86, 11], [-94, 15],
    [-106, 21], [-112, 28], [-117, 32], [-124, 41], [-124, 49], [-136, 58], [-152, 60],
  ],
  [[-54, 60], [-42, 61], [-32, 68], [-20, 75], [-26, 82], [-55, 81], [-66, 76], [-56, 67]],
  [
    [-78, 10], [-70, 12], [-61, 10], [-50, 1], [-35, -6], [-38, -15], [-42, -23],
    [-49, -28], [-54, -34], [-63, -41], [-67, -54], [-73, -53], [-75, -44],
    [-71, -30], [-71, -18], [-77, -12], [-81, -5], [-79, 2],
  ],
  [
    [-17, 15], [-16, 22], [-11, 29], [-6, 36], [10, 37], [16, 33], [25, 32], [33, 31],
    [38, 22], [43, 12], [51, 12], [48, 4], [41, -2], [40, -14], [35, -24], [28, -33],
    [19, -35], [15, -24], [12, -12], [11, -3], [9, 4], [2, 6], [-8, 5], [-14, 10],
  ],
  [[49, -12], [50, -18], [47, -25], [44, -24], [45, -16]],
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 55], [10, 58], [5, 61],
    [15, 68], [28, 71], [42, 68], [58, 69], [58, 52], [44, 43], [36, 46], [29, 41],
    [23, 37], [20, 41], [15, 38], [13, 44], [6, 43], [0, 39],
  ],
  [[-6, 50], [1, 51], [-2, 58], [-6, 57]],
  [
    [27, 41], [35, 36], [44, 42], [56, 46], [60, 68], [85, 74], [115, 73], [148, 71],
    [172, 66], [162, 56], [156, 51], [142, 54], [140, 44], [131, 42], [127, 35],
    [122, 39], [121, 31], [118, 24], [109, 20], [108, 12], [103, 2], [99, 9],
    [97, 19], [91, 22], [85, 19], [80, 12], [77.5, 8.1], [73, 18], [68, 24], [59, 25],
    [54, 24], [48, 29], [57, 22], [52, 16], [44, 13], [39, 21], [34, 29],
  ],
  [[80, 9.5], [81.8, 7.6], [80.6, 6.0], [79.8, 7.2]],
  [[130, 32], [136, 35], [141, 41], [145, 44], [140, 36], [132, 31]],
  [[95, 5], [105, -6], [114, -8], [104, -3]],
  [[109, 2], [118, 6], [118, -3], [111, -3]],
  [[120, 18], [126, 14], [125, 6], [121, 10]],
  [
    [114, -22], [125, -15], [136, -12], [142, -11], [149, -20], [153, -29],
    [149, -37], [140, -38], [131, -32], [122, -34], [115, -34], [113, -27],
  ],
  [[167, -46], [174, -41], [178, -37], [173, -35], [169, -43]],
];

const ORBIT_RINGS = [
  { tiltX: 0.42, tiltZ: -0.32, radiusScale: 1.15, speed: 0.46, color: "#38bdf8", ions: 3 },
  { tiltX: -0.32, tiltZ: 0.45, radiusScale: 1.24, speed: -0.36, color: "#a78bfa", ions: 3 },
  { tiltX: 0.78, tiltZ: 0.14, radiusScale: 1.1, speed: 0.58, color: "#22d3ee", ions: 2 },
];

// Build 1024x1024 Web Mercator fallback texture + cloud layer, then stream real Esri Satellite z=2 tiles into it
function buildWebMercatorEarthTextures(): { earthCanvas: HTMLCanvasElement; cloudCanvas: HTMLCanvasElement } {
  const SZ = 1024;
  const earthCanvas = document.createElement("canvas");
  earthCanvas.width = SZ;
  earthCanvas.height = SZ;
  const g = earthCanvas.getContext("2d");

  const cloudCanvas = document.createElement("canvas");
  cloudCanvas.width = SZ;
  cloudCanvas.height = SZ;
  const cgCtx = cloudCanvas.getContext("2d");

  const lonToX = (lon: number) => ((lon + 180) / 360) * SZ;
  const latToMercY = (lat: number) => {
    const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
    return (0.5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI)) * SZ;
  };

  if (g) {
    const ocean = g.createLinearGradient(0, 0, 0, SZ);
    ocean.addColorStop(0, "#173c5d");
    ocean.addColorStop(0.22, "#08294a");
    ocean.addColorStop(0.5, "#063b6b");
    ocean.addColorStop(0.78, "#08294a");
    ocean.addColorStop(1, "#173c5d");
    g.fillStyle = ocean;
    g.fillRect(0, 0, SZ, SZ);

    g.save();
    g.lineJoin = "round";
    g.lineWidth = 18;
    g.strokeStyle = "rgba(14, 116, 144, 0.42)";
    for (const poly of WORLD_CONTINENTS) {
      g.beginPath();
      poly.forEach(([lon, lat], i) => {
        const x = lonToX(lon);
        const y = latToMercY(lat);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.stroke();
    }
    g.restore();

    const landGrad = g.createLinearGradient(0, 0, 0, SZ);
    landGrad.addColorStop(0.08, "#cbd5e1");
    landGrad.addColorStop(0.22, "#2c684b");
    landGrad.addColorStop(0.37, "#856e40");
    landGrad.addColorStop(0.5, "#1b7a53");
    landGrad.addColorStop(0.66, "#696e40");
    landGrad.addColorStop(0.82, "#295c4a");
    landGrad.addColorStop(0.95, "#e2e8f0");

    for (const poly of WORLD_CONTINENTS) {
      g.beginPath();
      poly.forEach(([lon, lat], i) => {
        const x = lonToX(lon);
        const y = latToMercY(lat);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.fillStyle = landGrad;
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = "rgba(167, 243, 208, 0.35)";
      g.stroke();
    }
  }

  if (cgCtx) {
    cgCtx.clearRect(0, 0, SZ, SZ);
    for (let i = 0; i < 88; i++) {
      const cx = (i * 179.3) % SZ;
      const cy = 60 + ((i * 107.7) % (SZ - 120));
      const rx = 38 + (i % 5) * 24;
      const ry = 9 + (i % 4) * 5;
      const cg = cgCtx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      cg.addColorStop(0, "rgba(255, 255, 255, 0.56)");
      cg.addColorStop(0.55, "rgba(240, 249, 255, 0.22)");
      cg.addColorStop(1, "rgba(255, 255, 255, 0)");
      cgCtx.save();
      cgCtx.translate(cx, cy);
      cgCtx.rotate(((i % 7) - 3) * 0.16);
      cgCtx.scale(1, ry / rx);
      cgCtx.fillStyle = cg;
      cgCtx.beginPath();
      cgCtx.arc(0, 0, rx, 0, Math.PI * 2);
      cgCtx.fill();
      cgCtx.restore();
    }
  }

  return { earthCanvas, cloudCanvas };
}

const VERTEX_SHADER = `
  attribute vec2 a_pos;
  varying vec2 v_uv;
  void main() {
    v_uv = a_pos;
    gl_Position = vec4(a_pos, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 v_uv;
  uniform sampler2D u_earth;
  uniform sampler2D u_clouds;
  uniform vec2 u_res;
  uniform vec2 u_center;
  uniform float u_radius;
  uniform float u_rot;
  uniform float u_cloudRot;

  const float PI = 3.141592653589793;

  void main() {
    vec2 px = (v_uv * 0.5 + 0.5) * u_res;
    vec2 rel = vec2(px.x - u_center.x, (u_res.y - px.y) - u_center.y) / u_radius;
    float r2 = dot(rel, rel);
    float r = sqrt(r2);

    // Rayleigh atmospheric blue corona outside globe limb
    if (r > 1.0) {
      float halo = exp(-(r - 1.0) * 8.0) * 0.65;
      gl_FragColor = vec4(0.18, 0.72, 0.98, halo);
      return;
    }

    float nz = sqrt(max(0.0, 1.0 - r2));
    vec3 normal = vec3(rel.x, -rel.y, nz);

    // Subtle axial tilt
    float tilt = 0.20;
    float ct = cos(tilt);
    float st = sin(tilt);
    float ry = normal.y * ct + normal.z * st;
    float rz = -normal.y * st + normal.z * ct;
    float rx = normal.x;

    float phi = asin(clamp(ry, -1.0, 1.0));
    float theta = atan(rx, rz);

    float u = fract((theta - u_rot) / (2.0 * PI) + 0.5);
    // Exact Web Mercator V coordinate so Esri World Imagery z=2 satellite tiles wrap seamlessly onto the 3D sphere
    float cPhi = clamp(phi, -1.4844, 1.4844);
    float vMerc = clamp(0.5 - log(tan(PI * 0.25 + cPhi * 0.5)) / (2.0 * PI), 0.002, 0.998);
    vec3 earthCol = texture2D(u_earth, vec2(u, vMerc)).rgb;

    // Feather polar ice smoothly above +/-83 deg
    float polarBlend = smoothstep(1.42, 1.51, abs(phi));
    earthCol = mix(earthCol, vec3(0.86, 0.93, 0.99), polarBlend);

    float uc = fract((theta - u_cloudRot) / (2.0 * PI) + 0.5);
    vec4 cloud = texture2D(u_clouds, vec2(uc, vMerc));

    // Solar illumination + ocean specular reflection
    vec3 sunDir = normalize(vec3(-0.46, 0.36, 0.81));
    float diff = max(0.0, dot(normal, sunDir));
    float ambient = 0.28;

    float oceanMask = clamp((earthCol.b - earthCol.g) * 4.2, 0.0, 1.0);
    vec3 halfVec = normalize(sunDir + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(0.0, dot(normal, halfVec)), 30.0) * 0.45 * oceanMask;

    vec3 surf = mix(earthCol, vec3(0.96, 0.99, 1.0), cloud.a * 0.68);
    vec3 lit = surf * (ambient + 0.9 * diff) + vec3(0.75, 0.93, 1.0) * spec;

    // Atmospheric Rayleigh blue Fresnel limb glow
    float fresnel = pow(1.0 - nz, 2.9);
    lit += vec3(0.25, 0.78, 1.0) * fresnel * 0.88;

    float edgeAlpha = smoothstep(1.0, 0.992, r);
    gl_FragColor = vec4(lit, edgeAlpha);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export const AdminGlobeBackdrop: React.FC<AdminGlobeBackdropProps> = ({
  darkMode = true,
  sphereScale = 0.43,
  atmosOnly = false,
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const ovCanvas = overlayCanvasRef.current;
    if (!glCanvas || !ovCanvas) return;

    const ovCtx = ovCanvas.getContext("2d");
    const gl = atmosOnly
      ? null
      : glCanvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });

    const { earthCanvas, cloudCanvas } = buildWebMercatorEarthTextures();

    let glProg: WebGLProgram | null = null;
    let earthTexture: WebGLTexture | null = null;
    let uResLoc: WebGLUniformLocation | null = null;
    let uCenterLoc: WebGLUniformLocation | null = null;
    let uRadiusLoc: WebGLUniformLocation | null = null;
    let uRotLoc: WebGLUniformLocation | null = null;
    let uCloudRotLoc: WebGLUniformLocation | null = null;
    let disposed = false;

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (vs && fs) {
        glProg = gl.createProgram();
        if (glProg) {
          gl.attachShader(glProg, vs);
          gl.attachShader(glProg, fs);
          gl.linkProgram(glProg);
          if (gl.getProgramParameter(glProg, gl.LINK_STATUS)) {
            gl.useProgram(glProg);
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const posLoc = gl.getAttribLocation(glProg, "a_pos");
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            const makeTex = (unit: number, src: HTMLCanvasElement, uniformName: string) => {
              const tex = gl.createTexture();
              gl.activeTexture(gl.TEXTURE0 + unit);
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
              gl.uniform1i(gl.getUniformLocation(glProg!, uniformName), unit);
              return tex;
            };

            earthTexture = makeTex(0, earthCanvas, "u_earth");
            makeTex(1, cloudCanvas, "u_clouds");

            uResLoc = gl.getUniformLocation(glProg, "u_res");
            uCenterLoc = gl.getUniformLocation(glProg, "u_center");
            uRadiusLoc = gl.getUniformLocation(glProg, "u_radius");
            uRotLoc = gl.getUniformLocation(glProg, "u_rot");
            uCloudRotLoc = gl.getUniformLocation(glProg, "u_cloudRot");

            // Stream all 16 real Esri Satellite World_Imagery z=2 tiles (4x4 = 1024x1024) directly onto the 3D globe
            const eg = earthCanvas.getContext("2d");
            if (eg) {
              for (let ty = 0; ty < 4; ty++) {
                for (let tx = 0; tx < 4; tx++) {
                  const img = new Image();
                  img.crossOrigin = "anonymous";
                  img.onload = () => {
                    if (disposed || !gl || !earthTexture) return;
                    eg.drawImage(img, tx * 256, ty * 256, 256, 256);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, earthTexture);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, earthCanvas);
                  };
                  img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/2/${ty}/${tx}`;
                }
              }
            }
          } else {
            glProg = null;
          }
        }
      }
    }

    let rafId = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const stars = Array.from({ length: 75 }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000,
      y: ((i * 313.7) % 1000) / 1000,
      r: 0.65 + (i % 3) * 0.45,
      phase: i * 0.75,
    }));

    const resize = () => {
      const parent = ovCanvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      const pw = Math.max(1, Math.floor(width * dpr));
      const ph = Math.max(1, Math.floor(height * dpr));
      glCanvas.width = pw;
      glCanvas.height = ph;
      ovCanvas.width = pw;
      ovCanvas.height = ph;
      if (gl) {
        gl.viewport(0, 0, pw, ph);
      }
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (ro && ovCanvas.parentElement) ro.observe(ovCanvas.parentElement);

    const drawOrbits = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      R: number,
      t: number,
      backHalf: boolean
    ) => {
      for (let oi = 0; oi < ORBIT_RINGS.length; oi++) {
        const orbit = ORBIT_RINGS[oi];
        const rx = R * orbit.radiusScale;
        const cosX = Math.cos(orbit.tiltX);
        const sinX = Math.sin(orbit.tiltX);
        const cosZ = Math.cos(orbit.tiltZ);
        const sinZ = Math.sin(orbit.tiltZ);

        ctx.save();
        ctx.lineWidth = backHalf ? 0.9 : 1.45;
        ctx.strokeStyle = backHalf
          ? darkMode
            ? "rgba(148, 163, 184, 0.14)"
            : "rgba(51, 65, 85, 0.24)"
          : darkMode
          ? `${orbit.color}70`
          : `${orbit.color}aa`;

        ctx.beginPath();
        let penDown = false;
        const steps = 96;
        for (let s = 0; s <= steps; s++) {
          const a = (s / steps) * Math.PI * 2;
          const px = rx * Math.cos(a);
          const pz0 = rx * Math.sin(a);
          const py1 = -pz0 * sinX;
          const pz = pz0 * cosX;
          const x2d = cx + px * cosZ - py1 * sinZ;
          const y2d = cy + px * sinZ + py1 * cosZ;
          if ((pz < 0) === backHalf) {
            if (!penDown) {
              ctx.moveTo(x2d, y2d);
              penDown = true;
            } else {
              ctx.lineTo(x2d, y2d);
            }
          } else {
            penDown = false;
          }
        }
        ctx.stroke();

        for (let k = 0; k < orbit.ions; k++) {
          const headA = t * orbit.speed + (k * Math.PI * 2) / orbit.ions + oi * 0.7;
          const tailSteps = 14;
          for (let ts = tailSteps; ts >= 0; ts--) {
            const a = headA - ts * 0.05 * Math.sign(orbit.speed);
            const px = rx * Math.cos(a);
            const pz0 = rx * Math.sin(a);
            const py1 = -pz0 * sinX;
            const pz = pz0 * cosX;
            if ((pz < 0) !== backHalf) continue;
            const x2d = cx + px * cosZ - py1 * sinZ;
            const y2d = cy + px * sinZ + py1 * cosZ;
            const fade = 1 - ts / (tailSteps + 1);

            ctx.beginPath();
            ctx.fillStyle = orbit.color;
            ctx.globalAlpha = fade * fade * (backHalf ? 0.25 : 0.95);
            ctx.arc(x2d, y2d, ts === 0 ? (backHalf ? 2.4 : 4.0) : 1.5 * fade + 0.5, 0, Math.PI * 2);
            ctx.fill();

            if (ts === 0 && !backHalf) {
              ctx.globalAlpha = 0.34;
              ctx.beginPath();
              ctx.arc(x2d, y2d, 10, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (width < 40 || height < 40) return;

      const t = now * 0.001;
      const cx = width * 0.5;
      const cy = height * 0.5;
      const R = atmosOnly
        ? Math.max(120, Math.min(width, height) * sphereScale)
        : Math.max(130, Math.min(width, height) * sphereScale);

      if (!atmosOnly && gl && glProg) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uResLoc, width * dpr, height * dpr);
        gl.uniform2f(uCenterLoc, cx * dpr, cy * dpr);
        gl.uniform1f(uRadiusLoc, R * dpr);
        gl.uniform1f(uRotLoc, t * 0.16);
        gl.uniform1f(uCloudRotLoc, t * 0.21);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      if (ovCtx) {
        ovCtx.save();
        ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ovCtx.clearRect(0, 0, width, height);

        for (const st of stars) {
          const twinkle = 0.18 + 0.52 * (0.5 + 0.5 * Math.sin(t * 1.3 + st.phase));
          ovCtx.fillStyle = darkMode
            ? `rgba(186, 230, 253, ${twinkle})`
            : `rgba(14, 116, 144, ${twinkle * 0.35})`;
          ovCtx.beginPath();
          ovCtx.arc(st.x * width, st.y * height, st.r, 0, Math.PI * 2);
          ovCtx.fill();
        }

        if (atmosOnly) {
          // Outer Rayleigh atmospheric aura around the circular Esri Satellite 3D globe
          const outerGlow = ovCtx.createRadialGradient(cx, cy, R * 0.94, cx, cy, R * 1.15);
          outerGlow.addColorStop(0, "rgba(56, 189, 248, 0.58)");
          outerGlow.addColorStop(0.45, "rgba(14, 165, 233, 0.22)");
          outerGlow.addColorStop(1, "rgba(14, 165, 233, 0)");
          ovCtx.fillStyle = outerGlow;
          ovCtx.beginPath();
          ovCtx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
          ovCtx.fill();
        }

        drawOrbits(ovCtx, cx, cy, R, t, true);
        drawOrbits(ovCtx, cx, cy, R, t, false);
        ovCtx.restore();
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [darkMode, sphereScale, atmosOnly]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <canvas ref={glCanvasRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={overlayCanvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
};
