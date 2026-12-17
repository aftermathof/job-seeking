import fragment from "./sea.frag?raw";
import { swell } from "./swell";
type Renderer = { paint: (time: number) => void; dispose: () => void };
// One triangle, two textures. No 3D engine or external assets.
export function oceanRenderer(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
): Renderer {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
  });
  if (!gl) return strips(canvas, image);
  const program = gl.createProgram()!;
  function attach(type: number, code: string) {
    const shader = gl!.createShader(type)!;
    gl!.shaderSource(shader, code);
    gl!.compileShader(shader);
    gl!.attachShader(program, shader);
    gl!.deleteShader(shader);
  }
  attach(
    gl.VERTEX_SHADER,
    "attribute vec2 position; varying vec2 uv; void main(){uv=.5+position*vec2(.5,-.5);gl_Position=vec4(position,0.,1.);}",
  );
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return strips(canvas, image);
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const pos = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  const textures = ["art", "noiseMap"].map((name, i) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, wrap, i ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (i) {
      const samples = new Uint8Array(256 * 256 * 4);
      let seed = 731;
      for (let j = 0; j < samples.length; j++) {
        seed = (seed * 16807) % 2147483647;
        samples[j] = seed % 256;
      }
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        256,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        samples,
      );
    } else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );
    gl.uniform1i(gl.getUniformLocation(program, name), i);
    return tex;
  });
  const time = gl.getUniformLocation(program, "time"),
    aspect = gl.getUniformLocation(program, "aspect"),
    cover = gl.getUniformLocation(program, "cover");
  return {
    paint(t) {
      const ratio = canvas.width / canvas.height,
        fit = (ratio * image.height) / image.width;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(cover, Math.min(1, fit), Math.min(1, 1 / fit));
      gl.uniform1f(aspect, ratio);
      gl.uniform1f(time, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      textures.forEach((tex) => gl.deleteTexture(tex));
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
// Software fallback for browsers with hardware acceleration disabled.
function strips(canvas: HTMLCanvasElement, image: HTMLImageElement): Renderer {
  const layer = document.createElement("canvas");
  canvas.after(layer);
  layer.className = "crests";
  canvas.style.opacity = "0";
  const c = layer.getContext("2d")!;
  return {
    paint(t) {
      const w = canvas.width,
        h = canvas.height;
      if (layer.width !== w || layer.height !== h) {
        layer.width = w;
        layer.height = h;
      }
      const scale = Math.max(w / image.width, h / image.height) * 1.12;
      for (let y = 0; y < h; y += 2) {
        const phase = swell(0.5, y / h, t);
        c.drawImage(
          image,
          (image.width - w / scale) * 0.5 + phase * 6.75,
          image.height * 0.5 + (y - h / 2 + h * 0.0105 * phase) / scale,
          w / scale,
          2 / scale,
          0,
          y,
          w,
          2,
        );
      }
      for (let i = 1; i <= 600; i++) {
        const x = (i * 0.618) % 1,
          y = (i * 0.3877) % 1;
        const glint =
          Math.max(0, Math.sin(3 * t + i + 2 * swell(x, y, t))) ** 10;
        c.fillStyle =
          "rgba(255,250,202," +
          glint * (0.18 + 0.7 * Math.exp(-12 * (x - 0.19) ** 2)) +
          ")";
        c.fillRect(x * w, y * h, glint * 7, 1.2);
      }
    },
    dispose() {
      layer.remove();
      canvas.style.opacity = "";
    },
  };
}
