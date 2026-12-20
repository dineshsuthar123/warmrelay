import {
  Group,
  Vector3,
  Vector2,
  Color,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  Plane,
  MathUtils,
  Mesh,
  Object3D,
  Texture,
  Material,
  SphereGeometry,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  LineSegments,
  InstancedMesh,
} from "three";
import { Cord, accents, makeTwill, flyaways } from "./weave";
import type { SceneProps, Slot } from "../model";

const positions: Record<Slot, [number, number, number]> = {
  Site0: [-3.85, 0.02, -1.52],
  Site1: [0.42, 0.02, -2.18],
  Site2: [4.08, 0.02, -0.81],
  Depot0: [-2.92, 0.02, 1.69],
  Depot1: [2.71, 0.02, 1.9],
  Bundle: [-0.09, 1.08, 0.12],
  Knot: [1.66, 0.95, 0.44],
};
const places = ["Site0", "Site1", "Site2", "Depot0", "Depot1"] as const;
const { lerp, clamp, damp } = MathUtils;
const ease = (a: number, b: number, t: number) => MathUtils.smoothstep(t, a, b);
// sin(PI) is slightly positive. A resting pulse must be exactly zero,
// especially for historical receipts that must never kindle a new spark.
const wave = (a: number, b: number, t: number) =>
  t <= a || t >= b ? 0 : Math.sin(Math.PI * ease(a, b, t));
const base = (slot: Slot, out = new Vector3()) =>
  out.fromArray(positions[slot]);
const stitch = new Color("#ff8b3c"),
  gold = new Color("#ffd893"),
  mist = new Color("#aacee1");
const TAU = Math.PI * 2;
const macroYarn = [
  [-0.236, 0.088, 1.12],
  [-0.236, 0.215, 0.936],
  [-0.236, 0.36, 0.811],
  [-0.236, 0.439, 0.55],
  [-0.221, 0.636, 0.33],
  [-0.08, 1.035, 0.19],
  [0.28, 1.24, 0.08],
  [0.87, 1.37, 0.04],
  [1.35, 1.65, -0.27],
  [1.89, 2.42, -0.7],
];

// Match the two short waves under the streets in scripts/atlas-assets/loom.py.
function riseAt(x: number, z: number) {
  const { sin } = Math;
  return (
    0.073 * sin(2.1 * x + 0.91 * z) * sin(z * 2.51 + sin(0.51 * x)) +
    0.019 * sin(4 * x + 4 * z + sin(2 * x + z))
  );
}
function embroidery() {
  const courses = [
    [
      [-4.85, 0.14],
      [-4.12, 0.42],
      [-3.39, 0.24],
      [-2.29, -0.49],
      [-1.71, -0.58],
      [-0.94, 0.21],
      [-0.13, 0.64],
      [0.65, 0.58],
      [1.48, 0.91],
      [2.6, 0.91],
      [3.67, 0.51],
      [4.57, 0.82],
    ],
    [
      [-2.62, -2.42],
      [-2.39, -1.45],
      [-1.71, -0.58],
      [-1.11, 0.02],
      [-0.62, 0.96],
      [-0.71, 2.48],
    ],
    [
      [1.89, -2.34],
      [1.03, -1.1],
      [1.26, -0.75],
      [2.22, -0.86],
      [3.21, -0.27],
      [3.67, 0.51],
      [3.72, 1.68],
      [4.29, 2.52],
    ],
  ];
  return courses.map((course) => {
    const needle = new Cord("Ground embroidery", course.length);
    course.forEach(([x, z], i) =>
      needle.points[i].set(x, riseAt(x, z) + 0.048, z),
    );
    needle.update(0.022);
    needle.uniforms.color.value.set(0xc7a077);
    needle.uniforms.dash.value = needle.uniforms.stride.value * 4.28;
    needle.uniforms.gain.value = 0.75;
    needle.uniforms.bright.value = -1;
    return needle;
  });
}

// These glTF children are fixed after construction. Each bundle instance
// owns its own weights, even where the underlying geometry is shared.
const morphs = new WeakMap<Object3D, number[][]>();
function setMorph(object: Object3D, amount: number, crest?: number) {
  let targets = morphs.get(object);
  if (!targets) {
    const list: number[][] = [];
    object.traverse((child) => {
      const weights = (child as Mesh).morphTargetInfluences;
      if (weights) list.push(weights);
    });
    morphs.set(object, list);
    targets = list;
  }
  for (const weights of targets) {
    weights[0] = amount;
    if (weights.length > 1 && crest !== undefined) weights[1] = crest;
  }
}

// Distant repetitions have no individual motion or picking. Batch each
// primitive while preserving the original authored glTF node transforms.
function instanceScenery(group: Group) {
  const sets = new Map<Mesh["geometry"], Mesh[]>();
  group.updateMatrixWorld();
  group.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const same = sets.get(child.geometry) ?? [];
    same.push(child);
    sets.set(child.geometry, same);
  });
  for (const [geometry, nodes] of sets) {
    const first = nodes[0];
    if (nodes.length < 2 || nodes.some((n) => n.material !== first.material))
      continue;
    const batch = new InstancedMesh(geometry, first.material, nodes.length);
    batch.name = first.name;
    batch.renderOrder = first.renderOrder;
    nodes.forEach((node, i) => {
      batch.setMatrixAt(i, node.matrixWorld);
      node.removeFromParent();
    });
    group.add(batch);
  }
}

export function disposeModels(...models: Object3D[]) {
  const materials = new Set<Material>(),
    maps = new Set<Texture>();
  const geo = new Set<Mesh["geometry"]>();
  for (const root of models)
    root.traverse((node) => {
      const m = node as Mesh;
      if (node instanceof InstancedMesh) node.dispose();
      // Sprites share one built-in quad. Leave that to Three.
      if (m.isMesh || node instanceof LineSegments) geo.add(m.geometry);
      if (m.material)
        for (const item of [m.material].flat()) materials.add(item);
    });
  for (const mat of materials) {
    for (const value of Object.values(mat))
      if (value instanceof Texture) maps.add(value);
    mat.dispose();
  }
  for (const item of geo) item.dispose();
  for (const map of maps) {
    map.dispose();
    if (typeof ImageBitmap !== "undefined" && map.image instanceof ImageBitmap)
      map.image.close();
  }
}

// Mutable scene data only. Slot keys are local graphic handles. Picking can
// request a selection through React and cannot initiate a command.
export class Studio {
  readonly world = new Group();
  private readonly actors = new Map<Slot, Group>();
  private readonly glow = new Map<
    Slot,
    ReturnType<ReturnType<typeof accents>["light"]>
  >();
  private readonly lift = new Map<Slot, Group>();
  private readonly districts = new Group();
  private readonly groves = new Group();
  private readonly fabric = makeTwill();
  private readonly ribbon = new Cord("The first thread", 10, 144, 9);
  private readonly tufts = flyaways(this.ribbon);
  private readonly hems = embroidery();
  private readonly route = new Cord("Custody stitch", 9);
  private readonly fork = new Cord("Proposed stitch", 7);
  private readonly clasp = new Cord("Bundle binding", 15, 70);
  private readonly loop = new Cord("Arrival stitch", 14, 72);
  private readonly knot = new Cord("Review knot", 24, 108);
  private readonly selection = new Cord("Selection stitch", 18, 90);
  private readonly point = new PointLight(0xff903d, 1, 3.8);
  private readonly light = accents();
  private readonly bead = this.light.light(this.world, 0.4, 1);
  private readonly tip = this.light.light(this.world, 1.1, 0.55);
  private readonly spark = new Mesh(
    new SphereGeometry(0.065, 12, 8),
    new MeshBasicMaterial({ color: 0xfff1b8, toneMapped: false }),
  );
  private readonly aim = new Vector3();
  private readonly target = new Vector3();
  private readonly projection = new Vector3();
  private readonly source = new Vector3();
  private readonly receiving = new Vector3();
  private readonly destination = new Vector3();
  private readonly center = new Vector3();
  private readonly offset = new Vector3();
  private readonly startPoint = new Vector3();
  private readonly endPoint = new Vector3();
  private readonly adaptiveMaterials = new Map<
    MeshStandardMaterial,
    MeshLambertMaterial
  >();
  private readonly originalMaterials = new Map<Mesh, MeshStandardMaterial>();
  private adaptive = false;
  private readonly terrain: Group;
  private readonly pointer = new Vector2();
  private readonly track = new Vector2();
  private readonly ray = new Raycaster();
  private readonly ground = new Plane(new Vector3(0, 1, 0), -0.4);
  private readonly field = new Vector3();
  private activePointer = false;
  private pointerLife = 0;
  private mouseInfluence = 0;
  private start = true;
  private cut = 0;
  private swing = 0;
  private size = 1;
  private inspect = 0;
  private unfurl = 0;
  private sheet = 0;
  private token = 0.55;
  private settled = 2;
  private pulse = 2;
  private lastPulse = 0;
  private effects = 0;
  private lastFocus?: Slot;
  private focusTime = 1;
  private readonly reported = new Map<Slot, [number, number, boolean]>();
  private readonly models: Group;
  constructor(art: Group, props: SceneProps) {
    this.models = art;
    this.world.name = "The Warmth Atlas";
    this.effects = props.scene.finalStitch;
    this.lastPulse = props.clock.pulse;
    const hemi = new HemisphereLight(0xc7dcff, 0x796351, 1.26);
    const sun = new DirectionalLight(0xffdbb0, 1.91);
    sun.position.set(-4, 2, -1.5);
    const rim = new DirectionalLight(0x98c6ff, 1.88);
    rim.position.set(2.5, 1, -4);
    const bounce = new DirectionalLight(0xffe0c9, 0.735);
    bounce.position.set(1, 0.35, 3);
    this.world.add(
      hemi,
      sun,
      rim,
      bounce,
      this.point,
      this.spark,
      this.fabric.mesh,
      this.districts,
      this.groves,
      this.tufts.mesh,
    );
    for (const cord of [
      this.ribbon,
      this.route,
      this.fork,
      this.loop,
      this.knot,
      this.selection,
      ...this.hems,
    ])
      this.world.add(cord.mesh);
    this.terrain = this.copy("Terrain");
    this.world.add(this.terrain);
    for (const slot of places) {
      const depot = slot.startsWith("Depot");
      const thing = this.actor(slot);
      thing.add(this.copy(depot ? "Depot" : "Hall"));
      thing.rotation.y =
        slot === "Site0"
          ? 0.45
          : slot === "Site1"
            ? 0.25
            : slot === "Depot0"
              ? 0.47
              : -0.18;
      this.light.stain(thing, 3.66, 2.72);
      const spill = this.light.stain(thing, 1.74, 2.13, 0.107);
      spill.position.set(0, 0.107, 0.8);
      spill.material = spill.material.clone();
      spill.material.color.set(0xff852f);
      spill.material.opacity = depot ? 0.29 : 0.64;
      if (depot) {
        const top = this.copy("Bundle");
        top.position.set(0, 0.36, 0.31);
        top.scale.setScalar(0.75);
        this.lift.set(slot, top);
        thing.add(top);
      }
      const light = this.light.light(thing, 1.65, depot ? 0.3 : 0.64);
      light.position.set(0.05, 0.39, 0.71);
      this.glow.set(slot, light);
    }
    const bundle = this.actor("Bundle");
    bundle.add(this.copy("Bundle"), this.clasp.mesh);
    const marker = this.actor("Knot");
    marker.add(this.knot.mesh);
    const knotGlow = this.light.light(marker, 1.18, 0.65);
    this.glow.set("Knot", knotGlow);
    for (const [x, z, yaw, scale] of [
      [-4.87, 0.03, 0.28, 0.67],
      [-2.65, -2.73, -0.13, 0.72],
      [-1.82, -1.12, 0.43, 0.57],
      [2.1, -2.52, 0.23, 0.87],
      [4.45, -2.48, -0.24, 0.69],
      [4.56, 0.92, 0.06, 0.67],
      [1.2, 0.18, 0.28, 0.48],
      [-0.98, 2.53, -0.18, 0.62],
      [-4.58, 2.27, -0.07, 0.58],
      [4.53, 2.47, 0.21, 0.42],
    ]) {
      const district = this.copy("District");
      district.position.set(x, riseAt(x, z), z);
      district.rotation.y = yaw;
      district.scale.setScalar(scale);
      this.light.stain(district, 2.6, 1.8);
      const window = this.light.light(district, 0.74, 0.49);
      window.position.set(0.24, 0.24, 0.53);
      this.districts.add(district);
    }
    for (const [x, z, yaw, scale] of [
      [-4.71, -2.66, 0.28, 0.9],
      [-4.8, 1.07, -0.83, 1.4],
      [-2.87, -0.5, 0.3, 0.95],
      [-1.55, 1.53, -0.21, 1.15],
      [-3.96, 2.86, -0.51, 0.86],
      [-1.09, -2.35, 0.3, 1.42],
      [1.74, -1.59, -0.55, 0.97],
      [0.23, 2.62, 0.27, 0.93],
      [4.21, 1.75, 0.5, 1.24],
      [3.28, -2.21, 0.74, 0.86],
      [2.49, -0.16, 0.83, 1.25],
      [1.46, 2.49, -0.32, 0.89],
    ]) {
      const grove = this.copy("Grove");
      grove.position.set(x, riseAt(x, z) - 0.018, z);
      grove.rotation.y = yaw;
      grove.scale.setScalar(scale);
      this.light.stain(grove, 1.38, 1.07);
      this.groves.add(grove);
    }
    instanceScenery(this.districts);
    instanceScenery(this.groves);
    for (let i = 0; i < this.clasp.points.length; i++) {
      const a = (TAU * i) / (this.clasp.points.length - 1);
      this.clasp.points[i].set(
        0.08 * Math.sin(a),
        0.107 + 0.139 * Math.cos(a),
        0.53 * Math.sin(a),
      );
    }
    this.clasp.update(0.028);
    for (let i = 0; i < this.knot.points.length; i++) {
      const a = (i / (this.knot.points.length - 1)) * TAU;
      this.knot.points[i].set(
        0.36 * Math.sin(a) + 0.1 * Math.cos(3 * a),
        0.224 * Math.sin(2 * a),
        0.164 * Math.cos(a),
      );
    }
    this.knot.update(0.062);
    this.knot.uniforms.gain.value = 1.4;
    this.knot.uniforms.bright.value = -1;
  }
  private actor(slot: Slot) {
    const group = new Group();
    group.name = slot;
    group.position.copy(base(slot));
    this.actors.set(slot, group);
    this.world.add(group);
    return group;
  }
  private copy(key: string) {
    const item = this.models.getObjectByName(key);
    if (!item) throw new Error("Missing textile: " + key);
    const group = new Group();
    group.name = key;
    group.add(item.clone());
    return group;
  }
  // Very rough dyed wool is predominantly diffuse. On sustained slow draws
  // omit its specular pass, retaining the same normals, dyes and point lights.
  // Never substitute the window, porch, thread or receipt materials.
  private setDetail(adaptive: boolean) {
    if (adaptive === this.adaptive) return;
    this.adaptive = adaptive;
    this.fabric.detail(adaptive);
    if (!this.originalMaterials.size) {
      this.world.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const m = node.material;
        if (!(m instanceof MeshStandardMaterial) || !m.map || !m.normalMap)
          return;
        this.originalMaterials.set(node, m);
        if (!this.adaptiveMaterials.has(m)) {
          this.adaptiveMaterials.set(
            m,
            new MeshLambertMaterial({
              side: m.side,
              color: m.color,
              vertexColors: m.vertexColors,
              map: m.map,
              normalMap: m.normalMap,
              normalScale: m.normalScale,
            }),
          );
        }
      });
    }
    for (const [node, m] of this.originalMaterials)
      node.material = adaptive ? this.adaptiveMaterials.get(m)! : m;
  }
  move(x: number, y: number, active = true) {
    this.pointer.set(x, y);
    this.activePointer = active;
    this.pointerLife = active ? 1.25 : 0;
  }
  pick(x: number, y: number, camera: PerspectiveCamera) {
    this.ray.setFromCamera(new Vector2(x, y), camera);
    let best: { slot: Slot; distance: number } | undefined;
    for (const [slot, group] of this.actors) {
      if (!group.visible) continue;
      const hit = this.ray
        .intersectObject(group, true)
        .find(
          (h) =>
            (h.object as Mesh).isMesh &&
            h.object.visible &&
            h.object.renderOrder !== -3,
        );
      if (hit && (!best || hit.distance < best.distance))
        best = { slot, distance: hit.distance };
    }
    if (best) return best.slot;
    if (this.route.mesh.visible && this.actors.get("Bundle")?.visible) {
      this.route.mesh.geometry.computeBoundingSphere();
      if (this.ray.intersectObject(this.route.mesh).length) return "Bundle";
    }
    return undefined;
  }
  // Camera has one writer. The master clock specifies the five shots.
  // Pointer and quality offsets are applied only after authored framing.
  frame(
    props: SceneProps,
    camera: PerspectiveCamera,
    w: number,
    h: number,
    delta: number,
    adaptive = false,
  ) {
    this.setDetail(adaptive);
    const { scene, clock, intro, paused, blocked } = props;
    const { focus, highlight } = scene;
    const t = intro ? clamp(clock.time, 0, 16) : 16;
    const narrow = w < 850;
    const dt = clamp(delta, 0.001, 0.075);
    const still = paused;
    if (this.lastPulse !== clock.pulse) {
      this.lastPulse = clock.pulse;
      this.pulse = 0;
    }
    if (this.effects !== scene.finalStitch) {
      const fresh = scene.finalStitch > this.effects;
      this.effects = scene.finalStitch;
      if (
        fresh &&
        scene.receiptTarget &&
        scene.state === "DELIVERED" &&
        !intro &&
        !paused
      )
        this.settled = 0;
    }
    if (intro || !scene.receiptTarget || scene.state !== "DELIVERED")
      this.settled = 2;
    if (this.lastFocus !== focus) {
      this.lastFocus = focus;
      this.focusTime = 0;
    }
    if (!still) {
      this.pulse += dt;
      this.focusTime += dt;
      this.settled += dt;
    }
    this.pointerLife = Math.max(0, this.pointerLife - dt);
    const activity =
      this.activePointer && this.pointerLife > 0 && !still && !blocked;
    const nudge = wave(0, 0.9, this.pulse);
    if (!still) {
      this.track.x = damp(this.track.x, activity ? this.pointer.x : 0, 4.1, dt);
      this.track.y = damp(this.track.y, activity ? this.pointer.y : 0, 4.1, dt);
      this.mouseInfluence = damp(this.mouseInfluence, activity ? 1 : 0, 6, dt);
      this.swing = damp(this.swing, clock.angle, 4.35, dt);
    }
    const open = ease(5.55, 8.28, t);
    const closeup = ease(2.62, 5.53, t);
    const survey = ease(7.73, 10.82, t);
    const handoff = ease(10.38, 12.73, t);
    const enter = ease(12.84, 15.42, t);
    const hero = intro && t < 13.85;
    const settle = ease(0, 1.02, this.settled);
    const flash = wave(0.12, 1.75, this.settled);
    const focusOn = focus && scene.slots.includes(focus) ? focus : undefined;
    const current = hero ? "Bundle" : focusOn;
    const from = hero ? "Depot0" : scene.from;
    const to = hero ? "Site1" : scene.accepted;
    const a = base(from ?? "Depot0", this.source),
      b = base(to ?? "Site1", this.receiving);
    const atDoor =
      scene.state === "DELIVERED" || scene.state === "DELIVERY_REPORTED";
    const targetToken = atDoor ? 0.81 : scene.state === "IN_TRANSIT" ? 0.47 : 0;
    const first = this.start || this.cut !== (clock.cut ?? 0) || paused;
    this.cut = clock.cut ?? 0;
    // Complete the damped pullback before the labels finish arriving.
    // View adjustments are continuous across the boundary.
    const home = intro && !hero ? ease(13.85, 15.42, t) : 0;
    this.token = first ? targetToken : damp(this.token, targetToken, 5.3, dt);
    const routePos = hero ? lerp(0, 0.82, handoff) : this.token;
    const raise = current === "Bundle" ? 1 : 0;
    this.inspect = first ? raise : damp(this.inspect, raise, 6, dt);
    // Only authoritative custody changes leave the stack. A suggestion can
    // open for inspection, but the leading blanket stays at the collection.
    const opening =
      !hero && scene.state === "suggestion" && current === "Bundle" ? 1 : 0;
    this.unfurl = first ? opening : damp(this.unfurl, opening, 5.4, dt);
    const loft = hero ? ease(9.88, 10.84, t) : ease(0, 0.36, routePos);
    const angle = from === "Depot1" ? -0.18 : 0.47;
    const held = loft + this.unfurl * (1 - loft);
    const center = this.center.lerpVectors(a, b, routePos);
    center.x += (1 - held) * Math.sin(angle) * 0.31;
    center.y = lerp(
      0.38,
      hero ? 0.64 + 1.08 * wave(9.91, 12.96, t) : 0.95 + 0.42 * this.inspect,
      held,
    );
    center.z +=
      lerp(Math.cos(angle) * 0.31, 0.72, held) +
      0.58 * wave(0, 0.55, held) +
      0.38 * this.unfurl;
    const landed = scene.state === "DELIVERED" && !hero ? settle : 0;
    if (!hero && scene.state === "DELIVERED") {
      center.lerp(
        this.offset.set(to === "Site2" ? -0.18 : 0.27, 0.075, 1.28).add(b),
        landed,
      );
    }
    const bundle = this.actors.get("Bundle")!;
    bundle.position.copy(center);
    const tilt = (1 - landed) * held * this.inspect;
    bundle.rotation.set(
      0.055 * tilt + 0.21 * this.unfurl,
      lerp(angle, 0.2 + tilt * 0.14, held),
      -0.1 * tilt,
    );
    setMorph(bundle, this.unfurl);
    const knot = this.actors.get("Knot")!;
    knot.position.set(0.96, 0.24, 0.3).add(center);
    const zoom =
      !!current &&
      (current === "Knot" ||
        current === "Bundle" ||
        current.startsWith("Depot"));
    const comparing = !!scene.proposed && !hero;
    const span = zoom && Math.abs(a.x - b.x) > 5;
    const focusScale = !current
      ? 1
      : comparing
        ? 0.79
        : span
          ? 0.69
          : zoom
            ? 0.53
            : 0.69;
    const goal = this.target;
    goal.set(0, 0.22, 0);
    if (current) {
      goal.lerp(this.actors.get(current)!.position, zoom ? 0.82 : 0.65);
      if (comparing) {
        base(scene.proposed!, goal)
          .add(a)
          .add(b)
          .multiplyScalar(1 / 3);
      } else if (span) goal.lerp(b, 0.39);
      goal.y = zoom ? 0.54 : 0.42;
    }
    this.aim.lerp(goal, first ? 1 : 1 - (1 - home) * Math.exp(-dt * 5));
    this.size = first
      ? focusScale
      : lerp(damp(this.size, focusScale, 4.7, dt), focusScale, home);
    // Pull out in log space so the yarn detail survives the scale change.
    const glancing = wave(7.63, 12.9, t);
    const yaw =
      -0.25 +
      0.12 * ease(0, 3, t) +
      0.66 * closeup -
      0.79 * open +
      0.56 * survey -
      0.08 * enter +
      this.track.x * 0.066 +
      this.swing * 0.23 +
      0.09 * nudge;
    const pitch =
      0.196 +
      0.04 * ease(0, 3, t) +
      0.405 * closeup +
      0.27 * open -
      0.4 * glancing -
      0.15 * enter -
      (1 - this.size) * 0.29 * enter +
      this.track.y * 0.045;
    const aspect = w / h;
    const width = Math.max(narrow ? 14.65 : 20.5, aspect * 10.35);
    const factor =
      Math.exp(
        lerp(
          Math.log((narrow ? 2.48 : 3.46) + 0.4 * ease(0, 3, t)),
          Math.log(width * 0.76),
          closeup,
        ),
      ) / width;
    const focal =
      lerp(factor, 1, open) * (1 - 0.44 * glancing) * lerp(1, this.size, enter);
    const offset = narrow ? 0.5 : 0.647;
    const sheet = narrow && blocked && !!focusOn && !intro ? 1 : 0;
    this.sheet = first ? sheet : damp(this.sheet, sheet, 7.1, dt);
    const vertical = lerp(
      narrow && aspect < 1 ? lerp(0.64, 0.55, enter) : 0.5,
      0.3,
      this.sheet,
    );
    const distance =
      (focal * width) / (aspect * 2 * Math.tan((camera.fov * Math.PI) / 360));
    const target = this.destination
      .set(0.008 + 0.21 * ease(0, 3, t), narrow ? 0.85 : 0.833, 0.145)
      .lerp(this.offset.set(0, 0.245, 0), closeup);
    target.lerp(center, glancing * 0.8);
    target.lerp(this.aim, enter);
    const yOffset = lerp(0.51, vertical, ease(2, 5, t));
    camera.position
      .set(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      )
      .multiplyScalar(distance)
      .add(target);
    camera.lookAt(target);
    const dx = (0.5 - offset) * w,
      dy = (0.5 - yOffset) * h,
      view = camera.view;
    if (
      !view?.enabled ||
      view.width !== w ||
      view.height !== h ||
      view.offsetX !== dx ||
      view.offsetY !== dy
    )
      camera.setViewOffset(w, h, dx, dy, w, h);
    camera.updateMatrixWorld();
    this.fabric.mesh.visible = t < 4.32;
    if (this.fabric.mesh.visible) {
      const u = this.fabric.uniforms;
      this.ray.setFromCamera(this.track, camera);
      this.ray.ray.intersectPlane(this.ground, this.field);
      u.field.value.copy(this.field);
      u.margin.value = narrow ? 0 : 1;
      u.lift.value = 0.2 * ease(3.43, 4.32, t);
      u.reach.value = this.mouseInfluence * 0.73 + nudge;
      u.alpha.value = 1 - ease(3.21, 4.32, t);
    }
    this.terrain.visible = t > 3.1;
    this.terrain.scale.setScalar(ease(3.1, 4.36, t));
    setMorph(this.terrain, 1 - open, Math.sin(open * Math.PI));
    this.districts.visible = t > 7.16;
    this.groves.visible = t > 7.16 && props.quality === "rich";
    this.groves.scale.y = this.districts.scale.y = ease(7.16, 9.39, t);
    for (const hem of this.hems) {
      hem.mesh.visible = t > 7.98;
      hem.uniforms.head.value = ease(7.98, 10.26, t);
    }
    const fadeActors = ease(13, 13.85, t);
    for (const [slot, obj] of this.actors) {
      const has = scene.slots.includes(slot);
      const illustrative = slot !== "Knot";
      const inner = slot === "Bundle";
      const start = inner
        ? 9.66
        : 7.55 + places.indexOf(slot as (typeof places)[number]) * 0.21;
      const rise = ease(start, start + 1.36, t);
      const amount = inner
        ? hero
          ? 1 - fadeActors
          : has
            ? ease(13.85, 14.82, t)
            : 0
        : lerp(illustrative ? 1 : 0, has ? 1 : 0, fadeActors);
      const scale = amount * rise;
      obj.visible = scale > 0.005;
      if (!obj.visible) continue;
      const emphasis = slot === highlight || slot === focusOn;
      const glow = this.glow.get(slot);
      if (glow) {
        glow.material.opacity =
          (slot.startsWith("Depot") ? 0.22 : 0.52) +
          0.24 * Number(emphasis) +
          (slot === to ? flash * 0.35 : 0);
        glow.scale.setScalar(
          (slot === to ? 1.6 + flash * 1.4 : 1.56) + Number(emphasis) * 0.56,
        );
      }
      const small = inner
        ? 0.75 + 0.16 * (1 - landed) * held + 0.18 * this.unfurl
        : 1;
      obj.scale.set(
        small * Math.pow(scale, 0.35),
        small * scale,
        small * Math.pow(scale, 0.35),
      );
      if (slot.startsWith("Depot")) {
        const blanket = this.lift.get(slot)!;
        blanket.visible =
          slot !== from ||
          !(hero ? t > 10.03 : scene.slots.includes("Bundle")) ||
          loft > 0.3;
        const unfold = !hero && current === slot ? 1 : 0;
        const lift = first
          ? unfold
          : damp(blanket.userData.lift || 0, unfold, 5, dt);
        blanket.userData.lift = lift;
        setMorph(blanket, lift);
        blanket.position.set(0, 0.36 + lift * 0.85, 0.31 + lift * 0.61);
        blanket.rotation.x = lift * 0.25;
        blanket.scale.setScalar(0.75 + lift * 0.29);
      }
    }
    this.clasp.mesh.visible =
      !hero &&
      [
        "IN_TRANSIT",
        "RESERVED",
        "DELIVERY_REPORTED",
        "DELIVERED",
        "RETURNED",
      ].includes(scene.state);
    this.clasp.uniforms.head.value = this.clasp.mesh.visible ? 1 : 0.6;
    this.clasp.uniforms.bright.value = -1;
    this.clasp.uniforms.color.value.copy(gold);
    this.drawPath(
      props,
      t,
      a,
      b,
      center,
      hero,
      open,
      handoff,
      flash,
      settle,
      nudge,
    );
    if (!hero)
      for (const [slot, obj] of this.actors) {
        const p = this.projection.copy(obj.position);
        const height = slot === "Knot" ? 0.4 : slot === "Bundle" ? 0.48 : 1.14;
        p.y += height;
        p.project(camera);
        const x = 0.5 + p.x * 0.5,
          y = 0.5 - p.y * 0.5;
        const visible = obj.visible && x > 0 && x < 1 && y > 0 && y < 1;
        const old = this.reported.get(slot);
        if (
          !old ||
          Math.abs(x - old[0]) * w > 0.2 ||
          Math.abs(y - old[1]) * h > 0.2 ||
          old[2] !== visible
        ) {
          this.reported.set(slot, [x, y, visible]);
          props.onAnchor(slot, x, y, visible);
        }
      }
    else this.reported.clear();
    this.start = false;
    return (
      !still &&
      ((intro && !blocked) ||
        this.pulse < 0.92 ||
        this.settled < 1.8 ||
        this.focusTime < 1.5 ||
        this.mouseInfluence > 0.001 ||
        this.track.lengthSq() > 0.000001 ||
        Math.abs(this.swing - clock.angle) > 0.001 ||
        this.aim.distanceToSquared(goal) > 0.00001 ||
        Math.abs(this.size - focusScale) > 0.001 ||
        Math.abs(this.sheet - sheet) > 0.001 ||
        Math.abs(this.unfurl - opening) > 0.001 ||
        Math.abs(this.token - targetToken) > 0.001 ||
        Math.abs(this.inspect - raise) > 0.001)
    );
  }
  private drawPath(
    props: SceneProps,
    t: number,
    a: Vector3,
    b: Vector3,
    token: Vector3,
    hero: boolean,
    open: number,
    handoff: number,
    flash: number,
    settle: number,
    nudge: number,
  ) {
    const s = props.scene;
    const arrival = !hero && s.state === "DELIVERED";
    const halted = !hero && (s.queued || s.pending || s.uncertain);
    const um = this.ribbon.uniforms;
    const lead = this.ribbon;
    const tilt = wave(2.44, 7.02, t);
    const lamp = this.point;
    this.ribbon.mesh.visible = t < 10.88;
    this.tufts.mesh.visible =
      t < 4.57 && props.quality === "rich" && !this.adaptive;
    this.tip.visible = this.bead.visible = this.spark.visible = false;
    lamp.intensity = 0.16;
    // Bring the eye from the rising amber fiber to the loading canopy.
    if (lead.mesh.visible) {
      const travel = ease(2.55, 6, t),
        magnitude = 1 + 2.05 * travel;
      const end = this.offset;
      for (let i = 0; i < lead.points.length; i++) {
        const x = i / (lead.points.length - 1);
        const p = lead.points[i].fromArray(macroYarn[i]);
        p.x += this.track.x * 0.107 * ease(0.45, 0.76, x);
        p.y += this.track.y * 0.18 * ease(0.45, 0.76, x);
        p.x *= magnitude;
        p.z *= magnitude;
        p.y += tilt * Math.sin(Math.PI * x) * 1.18;
        p.y += 0.12 * nudge * Math.sin(Math.PI * x);
        end.set(
          4.2 - x * 7.1,
          0.24 + 0.44 * ease(0.83, 1, x) + Math.sin(x * Math.PI) * 0.7,
          2.8 - 1.9 * x + Math.sin(x * 7.2),
        );
        p.lerp(end, open);
      }
      lead.update(0.021 + 0.012 * travel);
      if (this.tufts.mesh.visible) {
        this.tufts.update();
        this.tufts.mesh.material.opacity = 0.34 * (1 - ease(2.92, 4.57, t));
      }
      const glow = ease(0, 1.5, t);
      um.head.value = 1;
      um.color.value.set(0xff701f);
      um.fade.value = 1 - ease(9.04, 10.88, t);
      um.gain.value = 1.2 + 0.78 * glow;
      um.bright.value =
        0.47 +
        0.27 * ease(0.03, 2.8, t) -
        0.34 * wave(3, 7.92, t) +
        0.26 * ease(7.36, 9.71, t);
      lead.spine.getPoint(um.bright.value, this.spark.position);
      this.spark.scale.setScalar(0.325 * magnitude);
      this.fabric.uniforms.tip.value.copy(this.spark.position);
      this.fabric.uniforms.energy.value = 1.1 + glow;
      this.tip.visible = this.bead.visible = this.spark.visible = true;
      lamp.intensity = 1.4;
      this.tip.scale.setScalar(0.51 * magnitude);
    }
    const prospective = !hero && s.state === "suggestion";
    const cleared = ["RETURNED", "CANCELLED", "EXPIRED"].includes(s.state);
    const active = hero || (!cleared && !!(s.from && s.accepted));
    const route = this.route;
    const cursor = hero ? undefined : s.inspect;
    const cordColor = prospective ? mist : stitch;
    const start = this.startPoint.set(0, 0.51, 0.45).add(a);
    // The arrival threshold keeps a gap until a receipt exists.
    const seated = arrival ? settle : 0;
    const gap = hero ? 0.56 : lerp(0.54, 0.13, seated);
    const endpoint = this.endPoint
      .set(0, 0.22, 0.82)
      .add(b)
      .lerp(start, gap * 0.17);
    endpoint.x += 0.68 * seated;
    endpoint.z += 0.78 * seated;
    this.route.mesh.visible = active && t > 9.45;
    if (this.route.mesh.visible) {
      const r = route.points;
      const atSource = start.distanceToSquared(token) < 0.32;
      for (let i = 0; i < r.length; i++) {
        const x = i / (r.length - 1);
        const d = atSource || i < 4 ? start : token;
        const e = !atSource && i < 4 ? token : endpoint;
        const f = atSource ? x : i < 4 ? x * 2 : (x - 0.5) * 2;
        r[i].copy(d).lerp(e, f);
        r[i].z += 0.19 * Math.sin(x * TAU * 2);
        r[i].y -= 0.12 * Math.sin(x * TAU * 2);
        r[i].y += Math.sin(f * Math.PI) * (this.inspect * 0.37 + 0.08);
      }
      route.update(0.039);
      const v = route.uniforms;
      v.head.value = hero ? 0.12 + 0.88 * ease(9.45, 12.28, t) : 1;
      v.bright.value = hero
        ? v.head.value
        : (cursor ?? (flash > 0 ? settle : -1));
      // Pending commands never erase a confirmed branch. Only the open
      // arrival stitch changes to a holding outline during a queued report.
      v.dash.value = prospective ? 22 : 0;
      v.color.value.copy(cordColor);
      v.gain.value = prospective ? 0.82 : 1.65;
      v.fade.value = hero ? 1 - ease(13.18, 13.85, t) : prospective ? 0.7 : 1;
      if (cursor !== undefined || flash > 0 || hero) {
        const head = hero ? v.head.value : (cursor ?? settle);
        route.spine.getPoint(clamp(head, 0, 1), this.spark.position);
        this.tip.visible = this.bead.visible = this.spark.visible = true;
        this.spark.scale.setScalar(1.56 * v.fade.value);
        this.tip.scale.setScalar((1.24 + flash * 1.16) * v.fade.value);
        lamp.intensity = (1.5 + flash * 2.1) * v.fade.value;
      }
    }
    this.loop.mesh.visible = !hero && active && !prospective;
    if (this.loop.mesh.visible) {
      for (let i = 0; i < this.loop.points.length; i++) {
        const x = i / (this.loop.points.length - 1),
          ang = x * TAU;
        this.loop.points[i]
          .set(
            0.255 * Math.sin(ang),
            0.234 * (1 - Math.cos(ang)),
            0.095 * Math.sin(ang * 2),
          )
          .add(endpoint);
      }
      this.loop.update(0.03);
      this.loop.uniforms.head.value = 0.67 + 0.33 * seated;
      this.loop.uniforms.gain.value = 1.34 + flash * 2;
      this.loop.uniforms.dash.value = halted ? 8 : 0;
      this.loop.uniforms.bright.value = flash ? settle : -1;
    }
    this.fork.mesh.visible = !!s.proposed && !hero;
    if (this.fork.mesh.visible) {
      const alt = base(s.proposed!, this.offset);
      alt.y += 0.31;
      alt.z += 0.96;
      for (let i = 0; i < this.fork.points.length; i++) {
        const x = i / (this.fork.points.length - 1);
        this.fork.points[i].copy(token).lerp(alt, x);
        this.fork.points[i].x += 0.4 * Math.sin(Math.PI * x);
        this.fork.points[i].y += 0.58 * Math.sin(Math.PI * x);
      }
      this.fork.uniforms.dash.value = 12;
      this.fork.uniforms.bright.value = -1;
      this.fork.uniforms.color.value.copy(mist);
      this.fork.uniforms.gain.value = s.highlight === s.proposed ? 2.16 : 1.11;
      this.fork.update(0.036);
    }
    const focus = hero
      ? undefined
      : (s.highlight ?? s.focus ?? (halted ? "Bundle" : undefined));
    this.selection.mesh.visible =
      !hero && !!focus && !!this.actors.get(focus)?.visible;
    if (focus && this.selection.mesh.visible) {
      const c = this.actors.get(focus)!.position;
      const scale = focus === "Knot" ? 0.55 : focus === "Bundle" ? 0.99 : 1.36;
      for (let i = 0; i < this.selection.points.length; i++) {
        const th = (i / (this.selection.points.length - 1)) * TAU;
        this.selection.points[i]
          .set(
            Math.cos(th) * scale,
            focus === "Bundle" ? -0.06 : 0.118,
            Math.sin(th) * scale * 0.83,
          )
          .add(c);
      }
      this.selection.update(0.019);
      this.selection.uniforms.dash.value = 32;
      this.selection.uniforms.color.value.copy(
        focus === s.proposed ? mist : gold,
      );
      this.selection.uniforms.bright.value = -1;
      this.selection.uniforms.gain.value = 1.36;
    }
    if (this.tip.visible) {
      this.tip.position.copy(this.spark.position);
      this.bead.position.copy(this.tip.position);
      this.bead.scale.setScalar(0.31 * this.tip.scale.x);
      lamp.position.copy(this.bead.position);
      lamp.position.y += 0.18;
    } else if (focus) {
      lamp.position.copy(this.actors.get(focus)!.position);
      lamp.position.y += 1.22;
      lamp.intensity = 1.54;
    } else lamp.position.set(0, 3, 0);
  }
  dispose() {
    this.setDetail(false);
    for (const matte of this.adaptiveMaterials.values()) matte.dispose();
    disposeModels(this.models, this.world);
  }
}
