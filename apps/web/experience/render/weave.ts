import {
  InstancedBufferGeometry,
  InstancedBufferAttribute,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
  CatmullRomCurve3,
  BufferGeometry,
  DynamicDrawUsage,
  Color,
  DoubleSide,
  AdditiveBlending,
  Sprite,
  SpriteMaterial,
  CanvasTexture,
  PlaneGeometry,
  MeshBasicMaterial,
  Group,
  LineSegments,
  LineBasicMaterial,
} from "three";

// A twill consists of two families of curved yarn. Moving across the warp
// shifts the over/under pattern by one, producing diagonal ribs at macro scale.
export function makeTwill() {
  const geo = new InstancedBufferGeometry();
  const verts: number[] = [],
    index: number[] = [],
    perYarn: number[] = [];
  const sides = 7;
  const count = 40;
  const segments = count * 3;
  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j <= sides; j++) {
      verts.push(i / segments - 0.5, j / sides, 0);
      if (i < segments && j < sides) {
        const a = i * (sides + 1) + j,
          b = a + sides + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  // Stray fibres share both the base thread and the displacement field.
  // A fixed seed keeps the same flyaways through scrubs and redraws.
  let seed = 45;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const a = verts.length / 3,
      u = rand() - 0.5,
      v = rand() - 0.5;
    const h = 0.012 + 0.062 * rand(),
      bend = (rand() - 0.5) * 0.015;
    verts.push(
      u,
      v,
      0.001,
      u + 0.0006,
      v + 0.005,
      0.001,
      u + bend,
      v + 0.087,
      h,
    );
    index.push(a, a + 1, a + 2);
  }
  for (let i = -count / 2; i <= count / 2; i++) {
    perYarn.push(i, 0, i, 1);
  }
  geo.setAttribute("position", new Float32BufferAttribute(verts, 3));
  geo.setAttribute(
    "yarn",
    new InstancedBufferAttribute(new Float32Array(perYarn), 2),
  );
  geo.setIndex(index);
  const uniforms = {
    field: { value: new Vector3() },
    tip: { value: new Vector3() },
    alpha: { value: 1 },
    energy: { value: 0 },
    reach: { value: 0 },
    margin: { value: 1 },
    lift: { value: 0 },
  };
  const mat = new ShaderMaterial({
    uniforms,
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    vertexShader: `
      attribute vec2 yarn;
      varying vec3 N, P;
      varying vec4 vTwist;
      varying vec2 vScreen;
      varying float vFur;
      uniform vec3 field;
      uniform float reach,lift;
      void main(){
        float row=yarn.x, warp=yarn.y;
        float u=position.x*40.;
        float a=position.y*6.283185;
        float spin=1.-2.*warp;
        float w=(u+row)*1.5707963 - .7853982;
        float ridge=cos(w)*spin;
        float d=-sin(w)*.647*spin;
        float dia=.055+.002*sin(row*131.+u*.5)+position.z;
        float r=sin(a)*dia;
        float y=cos(a)*dia*.88+ridge*.05;
        vec3 pos=mix(vec3(u*.118,y,row*.118+r),vec3(row*.118+r,y,u*.118),warp);
        vec2 off=pos.xz-field.xz;
        float strength=exp(-dot(off,off)*3.)*reach;
        pos.xz+=strength*.25*off;
        float hill=pos.z-.3+.43*pos.x;
        pos.y+=.32+.3*exp(-hill*hill*2.1)+.22*sin(pos.x*1.38-.3)+.095*sin(pos.z*2.7-pos.x*2.1)-strength*.083+lift;
        vec3 n=vec3(-d*cos(a),cos(a),sin(a));
        N=normalize(mix(n,n.zyx,warp)+vec3(-.13*cos(pos.x*2.),0.,.16*sin(pos.z*3.9)));
        P=pos;
        vTwist=vec4(u*.16+position.y,.38*ridge+.62,warp,row);
        vFur=step(.0001,position.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
        vScreen=gl_Position.xy/gl_Position.w*.5+.5;
      }`,
    fragmentShader: `
      uniform vec3 tip;
      uniform float energy, alpha, margin;
      varying vec3 N,P;
      varying vec4 vTwist;
      varying vec2 vScreen;
      varying float vFur;
      void main(){
        float t=vTwist.x;
        float d=fwidth(t);
        float wisps=cos(t*6.283185*7.)*.06*(1.-smoothstep(.03,.15,d));
        wisps+=sin(t*6.283185*19.)*.12*(1.-smoothstep(.01,.05,d));
        float fleck=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float twist=cos(t*18.8495);
        float ridge=vTwist.y;
        vec3 n=normalize(N+sin(t*18.8495)*vec3(.17,.06,-.1));
        vec3 eye=normalize(cameraPosition-P);
        vec3 key=normalize(vec3(-.78,.69,-.52));
        float diffuse=max(.0,dot(n,key));
        float fuzz=pow(1.-clamp(dot(n,eye),0.,1.),3.);
        vec3 yarn=mix(vec3(.42,.279,.21),vec3(.51,.37,.26),vTwist.z);
        if(vTwist.z>.5&&mod(round(vTwist.w)+2.,12.)<1.)yarn=vec3(.44,.082,.021);
        yarn*=.9+.1*cos(vTwist.w*32.);
        float shadow=pow(ridge,1.45);
        vec3 wool=yarn*(.138+.69*diffuse+.072*twist+wisps+.154*(fleck-.5)+.2*fuzz+.75*vFur);
        vec3 flash=tip-P;
        vec3 warm=vec3(1.,.43,.126)*energy*max(.22,dot(n,normalize(flash)))*.060/(.035+dot(flash,flash));
        float edge=length(P.xz*vec2(.88,1.));
        float vin=(1.-smoothstep(.6,2.41,edge))*(1.-margin*(1.-smoothstep(.09,.61,vScreen.x))*.95);
        vec3 col=(wool+warm)*(.18+.82*shadow)*vin + vec3(.004,.009,.014);
        gl_FragColor=vec4(col,(1.-smoothstep(1.9,2.36,edge))*(1.-.42*vFur)*alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geo, mat);
  mesh.name = "Macro twill • interlaced warp and weft";
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return {
    mesh,
    uniforms,
    // Index order keeps all of the yarn before the sub-pixel flyaways.
    detail: (adaptive: boolean) =>
      geo.setDrawRange(0, adaptive ? segments * sides * 6 : index.length),
  };
}

// Build a luminescent wool cord on an editable spine. Keep topology and
// shader fixed throughout a shot. Parallel transport prevents a twist pole
// when a lifted loop becomes vertical.
export class Cord {
  readonly spine: CatmullRomCurve3;
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly points: Vector3[];
  readonly uniforms = {
    color: { value: new Color("#ff9652") },
    dash: { value: 0 },
    gain: { value: 1 },
    bright: { value: 0 },
    head: { value: 1 },
    fade: { value: 1 },
    stride: { value: 1 },
  };
  private readonly axis = new Vector3();
  private readonly binormal = new Vector3();
  private readonly side = new Vector3();
  private readonly cur = new Vector3();
  private readonly ahead = new Vector3();
  private readonly previous: Vector3[];
  private radius = 0;
  private readonly ring: Vector3[];
  revision = 0;
  constructor(
    label: string,
    count = 7,
    readonly length = 100,
    readonly sides = 6,
  ) {
    this.points = Array.from({ length: count }, () => new Vector3());
    this.previous = this.points.map((p) => p.clone());
    this.ring = Array.from({ length: sides + 1 }, (_, j) => {
      const angle = (j / sides) * Math.PI * 2;
      return new Vector3(Math.cos(angle), Math.sin(angle), 0);
    });
    this.spine = new CatmullRomCurve3(this.points, false, "catmullrom", 0.42);
    const geo = new BufferGeometry();
    const verts: number[] = [],
      index: number[] = [],
      uv: number[] = [];
    for (let i = 0; i <= length; i++) {
      for (let j = 0; j <= sides; j++) {
        verts.push(0, 0, 0);
        uv.push(i / length, j / sides);
        if (j < sides && i < length) {
          const a = i * (sides + 1) + j,
            b = a + sides + 1;
          index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    geo.setIndex(index);
    geo.setAttribute(
      "position",
      new Float32BufferAttribute(verts, 3).setUsage(DynamicDrawUsage),
    );
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    const mat = new ShaderMaterial({
      uniforms: this.uniforms,
      side: DoubleSide,
      transparent: true,
      forceSinglePass: true,
      vertexShader: `
        varying vec2 vUv;
        void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform float head,gain,dash,bright,fade,stride;
        varying vec2 vUv;
        void main(){
          float t=vUv.x;
          if(t>head || (dash>0. && fract(t*dash)>.56)) discard;
          float spin=t*stride*4.-vUv.y*2.;
          float twine=.76+.44*cos(spin*6.28318)*(1.-smoothstep(.15,.5,fwidth(spin)));
          twine+=.12*cos(spin*6.28318*4.)*(1.-smoothstep(.05,.125,fwidth(spin)));
          float highlight=pow(max(0.,1.-abs(t-bright)*8.),2.);
          vec3 glow=color*(gain*(1.+highlight*1.6)*twine*(.79+.24*cos(vUv.y*6.28318)));
          gl_FragColor=vec4(glow+vec3(.6,.38,.19)*highlight,fade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.name = label;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  update(radius: number) {
    // Only these inputs change tube positions. Camera, head, dash, light and
    // receipt glow can animate without resubmitting the vertex buffer.
    if (
      this.radius === radius &&
      this.points.every((p, i) => p.equals(this.previous[i]))
    )
      return;
    this.radius = radius;
    this.revision++;
    for (let i = 0; i < this.points.length; i++)
      this.previous[i].copy(this.points[i]);
    const { axis, binormal, side, cur, ahead, spine, length, sides } = this;
    const pos = this.mesh.geometry.attributes.position;
    side.set(0, 1, 0);
    let total = 0;
    spine.getPoint(0, cur);
    for (let i = 0; i <= length; i++) {
      if (i < length) {
        spine.getPoint((i + 1) / length, ahead);
        total += cur.distanceTo(ahead);
        axis.subVectors(ahead, cur).normalize();
      }
      if (Math.abs(axis.dot(side)) > 0.995) side.set(0, 0, 1);
      binormal.crossVectors(axis, side).normalize();
      side.crossVectors(binormal, axis);
      for (let j = 0; j <= sides; j++) {
        const c = this.ring[j].x * radius,
          s = this.ring[j].y * radius;
        pos.setXYZ(
          i * (sides + 1) + j,
          cur.x + side.x * c + binormal.x * s,
          cur.y + side.y * c + binormal.y * s,
          cur.z + side.z * c + binormal.z * s,
        );
      }
      cur.copy(ahead);
    }
    this.uniforms.stride.value = total;
    pos.needsUpdate = true;
  }
}

// Fibres follow the transported frame of the long strand. Draw only when
// close enough to read the nap, with a single line buffer for every curl.
export function flyaways(cord: Cord) {
  const count = 490,
    parts = 5;
  const attr = new Float32BufferAttribute(
    new Float32Array(count * parts * 6),
    3,
  ).setUsage(DynamicDrawUsage);
  const geo = new BufferGeometry();
  geo.setAttribute("position", attr);
  const mesh = new LineSegments(
    geo,
    new LineBasicMaterial({
      color: 0xff9e49,
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.name = "Loose filaments";
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  let seed = 36;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hairs = Array.from({ length: count }, () => ({
    row: Math.floor(rand() * cord.length),
    col: Math.floor(rand() * cord.sides),
    radius: rand() ** 2 * 0.069 + 0.029,
    bend: rand() * 2 - 1,
  }));
  const tip = new Vector3(),
    spine = new Vector3(),
    curl = new Vector3(),
    up = new Vector3(0, 1, 0);
  let last = -1;
  function update() {
    if (last === cord.revision) return;
    last = cord.revision;
    const pos = cord.mesh.geometry.attributes.position;
    let i = 0;
    for (const { row, col, radius, bend } of hairs) {
      cord.spine.getPoint(row / cord.length, spine);
      tip
        .fromBufferAttribute(pos, row * (cord.sides + 1) + col)
        .sub(spine)
        .normalize();
      curl.crossVectors(tip, up);
      for (let j = 0; j < parts * 2; j++) {
        const t = Math.ceil(j / 2) / parts;
        const r = 0.019 + radius * Math.sin(t * (1.1 + 1.7 * Math.abs(bend)));
        const a = radius * t * bend * 1.43;
        attr.setXYZ(
          i++,
          spine.x + r * tip.x + a * curl.x,
          spine.y + r * tip.y + a * curl.y,
          spine.z + r * tip.z + a * curl.z,
        );
      }
    }
    attr.needsUpdate = true;
  }
  return { mesh, update };
}

// One generated falloff texture is shared by contact shading, pools of
// tungsten light near doorways and the luminous tip of a traveling thread.
export function accents() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [stop, alpha] of [
    [0, 1],
    [0.18, 0.83],
    [0.4, 0.42],
    [0.7, 0.1],
    [1, 0],
  ])
    grad.addColorStop(stop, "rgba(255,255,255," + alpha + ")");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const map = new CanvasTexture(canvas);
  const plane = new PlaneGeometry(1, 1);
  const shade = new MeshBasicMaterial({
    map,
    color: 0x050911,
    transparent: true,
    opacity: 0.87,
    depthWrite: false,
  });
  const stain = (group: Group, w: number, h: number, y = 0.08) => {
    const shadow = new Mesh(plane, shade);
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.set(0.09, y, 0.09);
    shadow.scale.set(w, h, 1);
    shadow.name = "Contact shadow";
    shadow.renderOrder = -3;
    group.add(shadow);
    return shadow;
  };
  const light = (
    group: Group,
    size: number,
    alpha: number,
    color = "#ff9834",
  ) => {
    const sprite = new Sprite(
      new SpriteMaterial({
        map,
        opacity: alpha,
        color,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    sprite.name = "Amber light";
    sprite.scale.setScalar(size);
    sprite.renderOrder = 3;
    group.add(sprite);
    return sprite;
  };
  return { stain, light };
}
