import * as T from "three";
import { imageSettings, luminance, progress, smooth, type Goggles } from "../osd/video";
import { makeGoggles } from "./goggle-model";

const vertexShader = `
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

// The captured framebuffer already contains the display transform. Work in display values
// for the video controls, avoiding a second tone mapping pass on the scenery and scans.
const fragmentShader = `
varying vec2 vUv;
uniform sampler2D feed;
uniform float time, tear, grain, loss, sharpness, brightness, contrast, saturation, lines;
uniform vec2 size;
uniform bool analog;
uniform float approach, blend;
float rand(vec2 p){
  return fract(52.982 * fract(dot(p, vec2(.06711056,.00583715))));
}
vec3 video(vec2 uv) {
  vec2 stepSize = max(1./size,vec2(size.y/size.x,1.)/lines);
  if(analog){
    float band = rand(vec2(floor(uv.y*68.),time));
    uv.x += tear*(band-.5)*(.006+.16*step(1.-tear*.19,band));
    uv.y = (floor(uv.y/stepSize.y)+.5)*stepSize.y;
    stepSize.x *= 1.65;
  } else {
    vec2 grid = vec2(size.x/size.y,1.)*mix(104.,21.,loss);
    vec2 cell = floor(uv*grid);
    float hit = step(1.-loss*loss*.82,rand(cell+time));
    uv=mix(uv,(cell+.5)/grid,hit);
    if(loss>.18)uv=mix(uv,(floor(uv/stepSize)+.5)*stepSize,loss);
  }
  vec2 dx=vec2(stepSize.x,0.);
  vec3 c=texture2D(feed,uv).rgb;
  vec3 left=texture2D(feed,uv-dx).rgb;
  vec3 right=texture2D(feed,uv+dx).rgb;
  c+=(c-(left+right)*.5)*(sharpness*.72-(analog?.42:loss*.36));
  if(analog){
    c.rb=mix(c.rb,vec2(left.r,right.b),.38);
    c*=.93+.07*sin(uv.y*lines*3.14159);
    c+=grain*(rand(uv*size+time*29.)-.5);
  }
  float luma=dot(c,vec3(.213,.715,.072));
  c=mix(vec3(luma),c,saturation);
  return clamp((c*brightness-.5)*contrast+.5,0.,1.);
}
void main(){
  #ifdef EYEPIECE
    vec2 d=vUv*2.-1.;
    float r=dot(d,d);
    vec2 lens=.5-d*(.39+.12*r);
    vec3 col=video(lens)*(.98-.63*r*r)+vec3(.03,.04,.08);
    vec2 glint=d-vec2(-.3+approach*.48,.6);
    col+=vec3(.43,.58,.84)*exp(-dot(glint*vec2(4.,12.),glint*vec2(4.,12.)));
    col+=vec3(.08,.14,.24)*smoothstep(.72,1.,r);
    gl_FragColor=vec4(col,1.);
  #else
    if(approach>0.){
      // Head motion and shallow focus affect the surroundings, never the onboard camera.
      vec2 uv=(vUv-.5)*(1.-.15*approach)+.5+vec2(.014,-.06)*approach;
      vec2 delta=vec2(.005*approach,.0);
      vec3 bg=texture2D(feed,uv).rgb+texture2D(feed,uv+delta).rgb+texture2D(feed,uv-delta).rgb;
      bg+=texture2D(feed,uv+delta.yx).rgb+texture2D(feed,uv-delta.yx).rgb;
      gl_FragColor=vec4(bg*.2*(1.-approach*.86),1.);
    }else{
      gl_FragColor=vec4(video(vUv),blend);
    }
  #endif
}`;

function makeFeed(width: number, height: number) {
  const texture = new T.FramebufferTexture(width, height);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  return texture;
}

export function goggleVideo(gl: T.WebGLRenderer) {
  const size = new T.Vector2();
  const uniforms = {
    feed: { value: makeFeed(1, 1) },
    size: { value: size },
    time: { value: 0 },
    approach: { value: 0 },
    blend: { value: 1 },
    brightness: { value: 1 },
    contrast: { value: 1 },
    saturation: { value: 1 },
    sharpness: { value: 0 },
    loss: { value: 0 },
    grain: { value: 0 },
    tear: { value: 0 },
    lines: { value: 0 },
    analog: { value: false },
  };
  const shader = { uniforms, vertexShader, fragmentShader, toneMapped: false };
  const glasses = makeGoggles(new T.ShaderMaterial({ ...shader, defines: { EYEPIECE: 1 } }));
  const screen = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const surface = new T.PlaneGeometry(2, 2);
  const material = new T.ShaderMaterial({
    ...shader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const plain = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: "varying vec2 vUv;uniform sampler2D feed;void main(){gl_FragColor=texture2D(feed,vUv);}",
  });
  const quad = new T.Mesh(surface, material);
  screen.add(quad);
  const meter = new T.WebGLRenderTarget(8, 5, { depthBuffer: false });
  let pending = false,
    measured = -Infinity,
    light = 0.5;
  function sample(now: number) {
    if (pending || now - measured < 250) return;
    pending = true;
    measured = now;
    gl.setRenderTarget(meter);
    quad.material = plain;
    gl.render(screen, camera);
    gl.setRenderTarget(null);
    quad.material = material;
    const pixels = new Uint8Array(8 * 5 * 4);
    void gl
      .readRenderTargetPixelsAsync(meter, 0, 0, 8, 5, pixels)
      .then(() => {
        light += (luminance(pixels) - light) * 0.32;
      })
      .catch(() => {})
      .finally(() => {
        pending = false;
      });
  }
  return {
    prepare() {
      // Drivers can defer shader compilation and buffer uploads until the first draw.
      // Exercise the real display path in a tiny viewport before the first scene frame.
      const viewport = gl.getViewport(new T.Vector4());
      const clear = gl.autoClear;
      try {
        gl.autoClear = false;
        size.set(16, 12);
        gl.setViewport(0, 0, 16, 12);
        gl.copyFramebufferToTexture(uniforms.feed.value);
        glasses.position(0.5, 4 / 3);
        uniforms.approach.value = 0.5;
        gl.render(glasses.scene, glasses.camera);
        gl.render(screen, camera);
        uniforms.approach.value = 0;
        gl.render(screen, camera);
        quad.material = plain;
        gl.render(screen, camera);
      } finally {
        quad.material = material;
        gl.autoClear = clear;
        gl.setViewport(viewport);
      }
    },
    draw(g: Goggles, signal: number, now: number) {
      gl.getDrawingBufferSize(size);
      const { x: w, y: h } = size;
      if (!w || !h) return;
      const previous = uniforms.feed.value;
      if (previous.image.width !== w || previous.image.height !== h) {
        previous.dispose();
        uniforms.feed.value = makeFeed(w, h);
      }
      gl.copyFramebufferToTexture(uniforms.feed.value);
      if (g.profile.type === "digital" && g.profile.auto) sample(now);
      const settings = imageSettings(g.profile, signal, light);
      for (const key of [
        "analog",
        "brightness",
        "contrast",
        "saturation",
        "sharpness",
        "tear",
        "grain",
        "lines",
      ] as const) {
        uniforms[key].value = settings[key];
      }
      uniforms.loss.value = settings.damage;
      uniforms.time.value = g.reduced ? 0 : Math.floor(now / 55);
      const p = progress(g.motion, now);
      const clear = gl.autoClear;
      gl.autoClear = false;
      try {
        if (p < 1) {
          uniforms.approach.value = smooth(0, 0.82, p);
          uniforms.blend.value = 1;
          gl.render(screen, camera);
          gl.clearDepth();
          glasses.position(p, w / h);
          gl.render(glasses.scene, glasses.camera);
        }
        if (p > 0.78) {
          uniforms.approach.value = 0;
          uniforms.blend.value = smooth(0.78, 1, p);
          gl.render(screen, camera);
        }
      } finally {
        gl.autoClear = clear;
      }
    },
    dispose() {
      glasses.dispose();
      surface.dispose();
      material.dispose();
      plain.dispose();
      meter.dispose();
      uniforms.feed.value.dispose();
    },
  };
}
