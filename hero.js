/*
 * Animates the header artwork by gently warping the still image in a shader.
 * The <img> stays underneath and is what people see if WebGL is unavailable
 * or their device asks for reduced motion.
 *
 * All positions are pixels in the 1600 x 738 artwork, measured from top left.
 * If the artwork changes, the positions in the shader need re-measuring.
 */
(function () {
  // Tweak these to make things calmer or livelier.
  const SETTINGS = {
    breathPixels: 6.5, // shoulders; the head moves less
    breathSeconds: 4.6,
    earDegrees: 8,
    lightStrength: 1, // 0 = off
    lightSeconds: 11,
    dustStrength: 1, // 0 = off
    blinkEvery: [4, 7], // seconds, picked at random in this range
    rabbitBlinkEvery: [8, 12],
    earEvery: [8, 12],
  };

  const WIDTH = 1600;
  const HEIGHT = 738;
  const SPECKS = 38;

  const VERTEX = `
    attribute vec2 pos;
    void main() { gl_Position = vec4(pos, 0.0, 1.0); }
  `;

  const FRAGMENT = `
    precision highp float;
    uniform sampler2D art;
    uniform vec4 speck[${SPECKS}];
    uniform float breath, blink, rabbitBlink, light, dust;
    uniform float earLeft, earRight; // radians
    const vec2 SIZE = vec2(1600.0, 738.0);

    vec3 pick(vec2 p) { return texture2D(art, p / SIZE).rgb; }

    // 1 inside the ellipse, easing to 0 at its edge
    float blob(vec2 p, vec2 c, vec2 r, float core) {
      return 1.0 - smoothstep(core, 1.0, length((p - c) / r));
    }

    // 1 close to the line a-b, easing to 0 at distance "outer"
    float limb(vec2 p, vec2 a, vec2 b, float inner, float outer) {
      vec2 ab = b - a;
      float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
      return 1.0 - smoothstep(inner, outer, distance(p, a + ab * t));
    }

    // How far a point moves when turned by a small angle around a pivot
    vec2 turn(vec2 p, vec2 pivot, float angle) {
      vec2 d = p - pivot;
      return vec2(-d.y, d.x) * angle;
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x, SIZE.y - gl_FragCoord.y);
      vec2 move = vec2(0.0);

      // Breathing: shoulders lift and the chest fills, the head follows a little
      float head = blob(p, vec2(1010.0, 225.0), vec2(210.0, 230.0), 0.55);
      float chest = blob(p, vec2(1240.0, 440.0), vec2(300.0, 270.0), 0.35)
                    * (1.0 - smoothstep(430.0, 725.0, p.y));
      move.y -= breath * max(chest, head * 0.4);
      move.x += breath * 0.45 * chest * clamp((p.x - 1200.0) / 170.0, -1.0, 1.0);

      // Rabbit ears
      move += limb(p, vec2(858.0, 428.0), vec2(844.0, 372.0), 11.0, 27.0)
              * turn(p, vec2(860.0, 434.0), earLeft)
              * (1.0 - smoothstep(420.0, 436.0, p.y));
      move += limb(p, vec2(888.0, 430.0), vec2(903.0, 378.0), 11.0, 27.0)
              * turn(p, vec2(887.0, 438.0), earRight)
              * (1.0 - smoothstep(424.0, 440.0, p.y));

      vec2 q = p - move;
      vec3 col = pick(q);

      // Josh's blink: skin follows the upper lid down to the lower one
      if (blink > 0.0 && q.x > 934.0 && q.x < 969.0 && q.y > 208.0 && q.y < 248.0) {
        float open = 229.0 - (q.x - 936.0) * 0.43;
        float dx = q.x - 954.0;
        float shut = 239.5 - dx * dx * (dx < 0.0 ? 0.022 : 0.035);
        float lid = mix(open, max(shut, open), blink);
        float sides = smoothstep(934.0, 936.0, q.x) * (1.0 - smoothstep(967.0, 969.0, q.x));
        float skin = smoothstep(open - 7.0, open - 5.0, q.y)
                     * (1.0 - smoothstep(lid, lid + 1.0, q.y));
        // Nearly shut: also hide what is left of the eye below the lid
        skin = max(skin, smoothstep(0.65, 0.95, blink)
                         * smoothstep(open - 7.0, open - 5.0, q.y)
                         * (1.0 - smoothstep(244.0, 246.0, q.y)));
        float on = smoothstep(0.0, 0.15, blink);
        col = mix(col, pick(q + vec2(34.0, 0.0)), skin * sides * on);
        float lash = 1.0 - smoothstep(0.6, 1.7, abs(q.y - lid));
        float ends = smoothstep(936.0, 939.0, q.x) * (1.0 - smoothstep(963.0, 967.0, q.x));
        col = mix(col, vec3(0.07, 0.04, 0.03), lash * ends * on);
      }

      // Rabbit's blink
      if (rabbitBlink > 0.0) {
        vec2 e = (q - vec2(868.3, 455.0)) / vec2(9.0, 10.5);
        float inside = 1.0 - smoothstep(0.88, 1.0, length(e));
        float lid = mix(-1.1, 0.45 - 0.35 * e.x * e.x, rabbitBlink);
        float cover = max(1.0 - smoothstep(lid, lid + 0.1, e.y),
                          smoothstep(0.8, 1.0, rabbitBlink));
        vec3 fur = pick(vec2(866.0, 473.0) + (q - vec2(868.3, 455.0)) * 0.3);
        col = mix(col, fur, inside * cover);
        float line = 1.0 - smoothstep(0.06, 0.17, abs(e.y - lid));
        col = mix(col, vec3(0.16, 0.08, 0.05), line * inside);
      }

      // Window light: brightens the room a touch, mostly along the sunbeam
      float along = dot(p - vec2(660.0, 20.0), normalize(vec2(-0.82, 0.57)));
      float across = dot(p - vec2(660.0, 20.0), normalize(vec2(0.57, 0.82)));
      float beam = exp(-across * across / 16000.0)
                   * smoothstep(-80.0, 80.0, along) * (1.0 - smoothstep(250.0, 800.0, along));
      col *= 1.0 + light * vec3(0.035, 0.028, 0.015);
      col += beam * light * vec3(0.060, 0.040, 0.018);

      // Dust: x, y, radius and brightness of each speck come from dustSpecks()
      float specks = 0.0;
      for (int i = 0; i < ${SPECKS}; i++) {
        vec4 s = speck[i];
        vec2 d = p - s.xy;
        specks += (1.0 - smoothstep(s.z * 0.35, s.z, length(d))) * s.w;
      }
      col += specks * dust * vec3(1.0, 0.88, 0.62) * (1.0 - col);

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const between = ([low, high]) => low + Math.random() * (high - low);
  const ease = (x) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };

  // Something that happens for a moment, then waits a random time
  function occasional(every, duration, shape) {
    let start = between(every) * 0.6;
    return (now) => {
      if (now > start + duration) start = now + between(every);
      return now < start ? 0 : shape((now - start) / duration);
    };
  }

  // Close quickly, hold briefly, open a little slower
  const blinkShape = (x) => ease(x / 0.3) * (1 - ease((x - 0.5) / 0.5));
  // Two quick flicks that settle
  const flickShape = (x) => Math.sin(x * Math.PI * 4) * (1 - x) * ease(x * 8);

  // Each speck fades in, drifts, fades out, then reappears elsewhere
  const speckData = new Float32Array(SPECKS * 4);
  function dustSpecks(time) {
    const hash = (n) => {
      const x = Math.sin(n * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < SPECKS; i++) {
      const n = i + 1;
      const life = time / (10 + 9 * hash(n)) + hash(n + 50);
      const age = life % 1;
      const seed = n + (Math.floor(life) % 97) * 31;
      const drift = (age - 0.5) * (0.6 + hash(n + 9));
      speckData[i * 4] = hash(seed + 0.3) * 1150 - 85 * drift + Math.sin(time * 0.45 + n * 2) * 13;
      speckData[i * 4 + 1] = 40 + hash(seed + 0.7) * 620 + 65 * drift;
      speckData[i * 4 + 2] = 3 + 7 * hash(n + 20) * hash(n + 21);
      speckData[i * 4 + 3] = Math.sin(age * Math.PI) * (0.35 + 0.4 * hash(n + 30));
    }
    return speckData;
  }

  function createRenderer(canvas, image) {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return null;

    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, 'pos');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);

    const locations = {};
    const speckLocation = gl.getUniformLocation(program, 'speck');
    return (time, values) => {
      gl.uniform4fv(speckLocation, dustSpecks(time));
      Object.keys(values).forEach((name) => {
        if (!(name in locations)) locations[name] = gl.getUniformLocation(program, name);
        gl.uniform1f(locations[name], values[name]);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  function start(image) {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    canvas.className = 'hero-animation';
    canvas.setAttribute('aria-hidden', 'true');

    let draw;
    try {
      draw = createRenderer(canvas, image);
    } catch (error) {
      return; // e.g. page opened straight from disk: keep the still image
    }
    if (!draw) return;

    const blink = occasional(SETTINGS.blinkEvery, 0.32, blinkShape);
    const rabbitBlink = occasional(SETTINGS.rabbitBlinkEvery, 0.36, blinkShape);
    const earLeft = occasional(SETTINGS.earEvery, 0.6, flickShape);
    const earRight = occasional(SETTINGS.earEvery, 0.7, flickShape);
    const radians = Math.PI / 180;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let onScreen = true;
    let lost = false;
    let frame = 0;
    let last = 0;
    let clock = 0;

    function tick(stamp) {
      frame = requestAnimationFrame(tick);
      // Skipping long gaps means nothing jumps after switching tabs
      clock += Math.min(0.1, Math.max(0, (stamp - last) / 1000));
      last = stamp;
      draw(clock, {
        breath: SETTINGS.breathPixels * (0.5 - 0.5 * Math.cos((clock * 2 * Math.PI) / SETTINGS.breathSeconds)),
        blink: blink(clock),
        rabbitBlink: rabbitBlink(clock),
        earLeft: earLeft(clock) * SETTINGS.earDegrees * 0.6 * radians,
        earRight: earRight(clock) * SETTINGS.earDegrees * radians,
        light: SETTINGS.lightStrength * Math.sin((clock * 2 * Math.PI) / SETTINGS.lightSeconds),
        dust: SETTINGS.dustStrength,
      });
    }

    function update() {
      canvas.hidden = calm.matches || lost;
      const run = !canvas.hidden && onScreen;
      if (run && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else if (!run && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }

    canvas.addEventListener('webglcontextlost', () => {
      lost = true;
      update();
    });
    if (calm.addEventListener) calm.addEventListener('change', update);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
        update();
      }).observe(image);
    }

    draw(0, { dust: 0 });
    image.after(canvas);
    update();
  }

  const image = document.querySelector('.hero img');
  if (!image) return;
  if (image.complete && image.naturalWidth) start(image);
  else image.addEventListener('load', () => start(image), { once: true });
})();
