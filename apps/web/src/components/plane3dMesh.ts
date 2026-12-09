/**
 * Your aircraft as a real 3D model on the map (3D view only, loaded on demand).
 *
 * An A320-sized airliner built from smooth geometry: a round fuselage with a nose and tail
 * cone, swept wings with thickness, dihedral and sharklets, two engine nacelles on pylons,
 * tailplanes and a fin in Glidepath blue, the windscreen and the passenger window lines.
 * Lit like daylight, and it banks and pitches with the real aircraft.
 *
 * Drawn by a MapLibre custom layer with three.js sharing the map's WebGL context and depth,
 * so terrain and buildings hide it correctly. Model units are metres, nose toward -Z, Y up.
 */
import {
  AmbientLight, BufferGeometry, Camera, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Group,
  HemisphereLight, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Scene, Shape, SphereGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import type { CustomLayerInterface, Map as MlMap } from "maplibre-gl";

export interface PlaneState { lon: number; lat: number; hdg: number; pitch: number; bank: number; k: number; lift: number }

const mat = (color: string, rough = 0.42, metal = 0.08, side = DoubleSide) => new MeshStandardMaterial({ color: new Color(color), roughness: rough, metalness: metal, side });

/** Planform → a slab with rounded edges, lying flat (shape x → model x, shape y → model z). */
function slab(pts: Array<[number, number]>, thick: number, bevel: number): BufferGeometry {
  const s = new Shape(pts.map(([x, z]) => new Vector2(x, z)));
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  g.rotateX(Math.PI / 2); // extrusion now points down; centre it on y = 0
  g.translate(0, thick / 2, 0);
  return g;
}
/** Side profile → a thin vertical fin (shape x → model z, shape y → model y). */
function fin(pts: Array<[number, number]>, thick: number, bevel: number): BufferGeometry {
  const s = new Shape(pts.map(([z, y]) => new Vector2(z, y)));
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);
  g.translate(thick / 2, 0, 0);
  return g;
}
/** A body of revolution along Z from a [radius, position] profile (position toward +Z = aft). */
function lathe(profile: Array<[number, number]>, segs = 40): BufferGeometry {
  const g = new LatheGeometry(profile.map(([r, z]) => new Vector2(Math.max(0.001, r), z)), segs);
  g.rotateX(Math.PI / 2); // lathe axis Y → Z
  return g;
}

export function buildAirliner(): Group {
  const white = mat("#F3F6FA", 0.34, 0.06), belly = mat("#C9D3E0", 0.45, 0.1), wingM = mat("#C7D0DC", 0.38, 0.22), dark = mat("#0D1522", 0.25, 0.1);
  const blue = mat("#2F8CFF", 0.36, 0.1), nacelle = mat("#E4E9F0", 0.3, 0.2), metal = mat("#8E99A8", 0.3, 0.6);
  const g = new Group();
  const Y = 3.1; // fuselage centre line above the ground (gear height)

  // Fuselage: nose at z = -18.9, tail cone to z = +18.9.
  const body = new Mesh(lathe([[0, -18.9], [0.55, -18.6], [1.05, -18.0], [1.45, -17.1], [1.75, -16.0], [1.93, -14.6], [2.0, -13], [2.0, 9], [1.96, 11], [1.8, 13], [1.5, 15], [1.1, 16.8], [0.65, 18.2], [0.3, 18.9], [0, 19.1]], 48), white);
  body.position.y = Y; g.add(body);
  // A slightly darker lower half reads as a real belly under daylight.
  const lower = new Mesh(new CylinderGeometry(2.012, 2.012, 22, 40, 1, true, Math.PI * 0.62, Math.PI * 0.76), belly);
  lower.rotation.x = -Math.PI / 2; lower.position.set(0, Y, -2); g.add(lower);
  // Windscreen: a dark band wrapping the top of the nose.
  const ws = new Mesh(new CylinderGeometry(1.79, 1.6, 0.9, 32, 1, true, -1.05, 2.1), dark);
  ws.rotation.x = -Math.PI / 2; ws.position.set(0, Y + 0.05, -16.0); g.add(ws);
  // Passenger window lines, both sides.
  for (const side of [1, -1]) {
    const w = new Mesh(new CylinderGeometry(2.006, 2.006, 23, 24, 1, true, side > 0 ? Math.PI / 2 - 0.16 : -Math.PI / 2 - 0.0, 0.16), dark);
    w.rotation.x = -Math.PI / 2; w.position.set(0, Y + 0.02, -1.5); g.add(w);
  }

  // Wings: swept, thin, low-mounted, with dihedral and sharklets.
  const wingR: Array<[number, number]> = [[1.6, -3.6], [9, 1.4], [16.9, 5.6], [17.4, 7.3], [9, 5.7], [1.6, 4.6]];
  for (const side of [1, -1]) {
    const pts = (side > 0 ? wingR : wingR.map(([x, z]) => [-x, z] as [number, number]).reverse());
    const w = new Mesh(slab(pts, 0.26, 0.12), wingM);
    w.position.y = Y - 1.25; w.rotation.z = side * 0.09; g.add(w);
    // sharklet at the tip
    const sh = new Mesh(fin([[5.4, 0], [6.6, 2.3], [7.4, 2.4], [7.6, 0]], 0.12, 0.05), wingM);
    sh.position.set(side * 17.2, Y - 1.25 + 17.2 * 0.09, 0); sh.rotation.z = side * -0.25; g.add(sh);
    // engine: nacelle, dark intake, exhaust cone, pylon
    const ex = side * 5.7, ey = Y - 2.05, ez = -3.4;
    const n = new Mesh(lathe([[0.95, 0], [1.08, 0.35], [1.12, 1.2], [1.05, 2.8], [0.82, 3.9], [0.7, 4.4]], 32), nacelle);
    n.position.set(ex, ey, ez); g.add(n);
    const intake = new Mesh(new CircleGeometry(0.93, 28), dark); intake.position.set(ex, ey, ez + 0.02); intake.rotation.y = Math.PI; g.add(intake);
    const cone = new Mesh(lathe([[0.55, 4.4], [0.35, 5.0], [0.0, 5.5]], 20), metal); cone.position.set(ex, ey, ez); g.add(cone);
    const py = new Mesh(fin([[0.6, 0.6], [2.4, 1.35], [4.2, 1.35], [4.0, 0.6]], 0.3, 0.06), white); py.position.set(ex, ey, ez); g.add(py);
  }

  // Tailplanes
  const stabR: Array<[number, number]> = [[0.9, 12.6], [6.2, 16.4], [6.4, 17.9], [0.9, 17.9]];
  for (const side of [1, -1]) {
    const pts = side > 0 ? stabR : stabR.map(([x, z]) => [-x, z] as [number, number]).reverse();
    const s = new Mesh(slab(pts, 0.18, 0.08), wingM); s.position.y = Y + 0.65; s.rotation.z = side * 0.1; g.add(s);
  }
  // Fin in Glidepath blue, with a white tip line
  const f = new Mesh(fin([[10.8, 0], [16.2, 6.4], [18.4, 6.4], [19.0, 0]], 0.36, 0.12), blue); f.position.y = Y + 1.2; g.add(f);
  const tip = new Mesh(fin([[16.05, 6.2], [18.43, 6.2], [18.45, 6.55], [16.3, 6.55]], 0.4, 0.04), white); tip.position.y = Y + 1.2; g.add(tip);
  // Belly fairing where the wings meet the body
  const fair = new Mesh(new SphereGeometry(1, 24, 12), belly); fair.scale.set(1.9, 0.85, 5.4); fair.position.set(0, Y - 1.25, 0.8); g.add(fair);
  return g;
}

/** The custom layer, plus a setter the map calls as the aircraft moves. */
export function createPlaneLayer(id = "ac3d-mesh"): { layer: CustomLayerInterface; set: (s: PlaneState | null) => void; readonly broken: boolean; onBroken: (fn: () => void) => void } {
  let state: PlaneState | null = null;
  let broken = false;
  let onBroken: (() => void) | null = null;
  let map: MlMap | null = null;
  let renderer: WebGLRenderer | null = null;
  const scene = new Scene();
  const camera = new Camera();
  const plane = buildAirliner();
  scene.add(plane);
  scene.add(new HemisphereLight(0xE6EEFF, 0x3A4458, 1.35));
  scene.add(new AmbientLight(0xFFFFFF, 0.25));
  const sun = new DirectionalLight(0xFFFFFF, 2.4); sun.position.set(-40, 80, -30); scene.add(sun);
  const fill = new DirectionalLight(0x9CC4FF, 0.6); fill.position.set(50, 20, 40); scene.add(fill);
  const rotH = new Matrix4(), rotP = new Matrix4(), rotB = new Matrix4(), sc = new Matrix4(), mm = new Matrix4(), mp = new Matrix4();

  const layer: CustomLayerInterface = {
    id, type: "custom", renderingMode: "3d",
    onAdd(m, gl) {
      map = m;
      try {
        renderer = new WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
        renderer.autoClear = false;
      } catch (e) { broken = true; renderer = null; console.warn("Glidepath: 3D aircraft unavailable", e); }
    },
    onRemove() { renderer?.dispose(); renderer = null; map = null; },
    render(_gl, args) {
      if (!state || !map || !renderer || broken) return;
      try { draw(args); } catch (e) {
        // Never let the model take the map (or the app) down: switch it off and fall back to the extruded one.
        broken = true; console.warn("Glidepath: 3D aircraft switched off", e);
        setTimeout(() => { try { onBroken?.(); } catch { /* ignore */ } }, 0);
      }
    },
  };
  function draw(args: unknown) {
      if (!state || !map || !renderer) return;
      const ground = (map.getTerrain() && map.queryTerrainElevation([state.lon, state.lat])) || 0;
      const t = (map as unknown as { transform: { getMatrixForModel(l: [number, number], a: number): ArrayLike<number> } }).transform;
      mm.fromArray(Array.from(t.getMatrixForModel([state.lon, state.lat], ground + state.lift)));
      rotH.makeRotationY((-state.hdg * Math.PI) / 180);
      rotP.makeRotationX((state.pitch * Math.PI) / 180);
      rotB.makeRotationZ((-state.bank * Math.PI) / 180);
      sc.makeScale(state.k, state.k, state.k);
      mm.multiply(rotH).multiply(sc).multiply(rotP).multiply(rotB);
      const pd = (args as unknown as { defaultProjectionData: { mainMatrix: ArrayLike<number> } }).defaultProjectionData;
      mp.fromArray(Array.from(pd.mainMatrix));
      camera.projectionMatrix = mp.multiply(mm);
      renderer.resetState();
      renderer.render(scene, camera);
      renderer.resetState();
  }
  return {
    layer,
    set(s) { state = s; map?.triggerRepaint(); },
    get broken() { return broken; },
    onBroken(fn: () => void) { onBroken = fn; },
  };
}

// Kept for tests and debugging: the model's size in metres.
export function planeBounds(): Vector3 {
  const g = buildAirliner(); const v = new Vector3(); const b = new (class { min = new Vector3(Infinity, Infinity, Infinity); max = new Vector3(-Infinity, -Infinity, -Infinity); })();
  g.updateMatrixWorld(true);
  g.traverse((o) => { const m = o as Mesh; if (!m.geometry) return; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld); b.min.min(bb.min); b.max.max(bb.max); });
  return v.subVectors(b.max, b.min);
}
