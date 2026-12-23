import { clipChase, isInterior, cameraMount } from "@/platform/renderer";
import { baseTiles, fullScene } from "@flyground/editor/modules/studio/scene";
import { geometry } from "../drones/assemblies";
import { seriesEntry, type Mount } from "../drones/series";
import { simplifyForSvg } from "./airframes/software";
import type { PlayableMap } from "@/modules/maps/worlds";
import { lighting } from "./landscape";
import { aircraft } from "./aircraft";
import * as THREE from "three";
import { ARENA, REFERENCE_DRONE } from "../sim/reference";
import { enuToView, rotate } from "@flyground/editor/modules/sim/math";
import type { DroneProfile, Snapshot } from "../sim/contracts";
import { resolveMapGeometry } from "@flyground/editor/modules/maps/geometry";
export interface FlightFrames {
  previous: Snapshot | null;
  current: Snapshot | null;
  receivedAt: number;
  interpolation?: number;
}
export function setFieldOfView(camera: THREE.PerspectiveCamera, fov: number) {
  camera.fov = fov;
  camera.updateProjectionMatrix();
}
function flatMesh(geometry: THREE.BufferGeometry, color: string) {
  // Baked face colors keep the tiny geometric scene consistent between SVG and
  // WebGL without per-pixel lighting, shadows, extra draw calls or textures.
  const normal = geometry.getAttribute("normal"),
    colors = [],
    base = new THREE.Color(color);
  for (let i = 0; i < normal.count; i++) {
    const shade = 0.77 + 0.16 * normal.getY(i) + 0.07 * normal.getX(i);
    colors.push(base.r * shade, base.g * shade, base.b * shade);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
}
export function makeScene(
  map: PlayableMap = ARENA,
  profile: DroneProfile = REFERENCE_DRONE,
  software = false,
  detail = true,
  tilt?: number,
) {
  const root = new THREE.Group(),
    terrain = new THREE.Group();
  root.add(terrain);
  let studioTiles: ReturnType<typeof baseTiles> | undefined;
  if (map.version === 1) {
    const resolved = resolveMapGeometry(
      software && map.softwareMesh ? { ...map, mesh: map.softwareMesh } : map,
    );
    if (software && map.studio) {
      const studio = fullScene(map.studio, undefined, true);
      root.add(studio);
      if (map.studio.world) studioTiles = baseTiles(map.studio, studio, true);
    }
    if (!software && !map.studio) root.add(lighting());
    for (const box of resolved.boxes) {
      const mesh = flatMesh(new THREE.BoxGeometry(box.half.x * 2, box.half.z * 2, box.half.y * 2), box.color);
      // SVG uses painter sorting rather than a depth buffer. The arena's broad
      // ground triangles otherwise paint over the small aircraft in exterior view.
      // These named ground decorations are coplanar and always below flight.
      if (software) {
        if (box.id === "floor") mesh.renderOrder = -2;
        else if (box.id === "landing-pad" || box.id.startsWith("floor-mark-")) mesh.renderOrder = -1;
      }
      mesh.position.set(...enuToView(box.position));
      if (box.rotation)
        mesh.quaternion
          .copy(worldToView)
          .multiply(new THREE.Quaternion(box.rotation.x, box.rotation.y, box.rotation.z, box.rotation.w))
          .multiply(worldToView.clone().invert());
      terrain.add(mesh);
    }
    if (resolved.mesh) {
      const vertices = [];
      for (let i = 0; i < resolved.mesh.vertices.length; i += 3)
        vertices.push(
          ...enuToView({
            x: resolved.mesh.vertices[i],
            y: resolved.mesh.vertices[i + 1],
            z: resolved.mesh.vertices[i + 2],
          }),
        );
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex(resolved.mesh.indices);
      geometry.computeVertexNormals();
      const mesh = flatMesh(geometry, "#98ad95");
      mesh.material.side = THREE.DoubleSide;
      terrain.add(mesh);
    }
  }
  const drone = software && !profile.parts ? new THREE.Group() : aircraft(profile, !software && detail, tilt);
  const h = profile.collisionHalfExtents;
  if (software && profile.parts) {
    simplifyForSvg(drone, h.y * 2000);
  } else if (software) {
    const hull = flatMesh(new THREE.BoxGeometry(h.x * 1.6, h.z * 1.6, h.y * 1.4), "#253a32");
    drone.add(hull);
    for (const motor of profile.motors) {
      const radius = profile.visual?.propRadiusM ?? 0.0635;
      const prop = flatMesh(
        new THREE.CylinderGeometry(radius, radius, Math.min(0.008, radius / 8), 6),
        "#dd714c",
      );
      prop.position.set(motor.positionFrd.x, -motor.positionFrd.z + h.z, motor.positionFrd.y);
      drone.add(prop);
    }
  }
  if (map.version === 2 && isInterior(map.id)) drone.userData.interior = map.id;
  root.add(drone);
  drone.position.set(...enuToView(map.spawn));
  drone.userData.cameraHeight = h.z * 1.3;
  if (profile.parts) {
    const model = profile.parts.model,
      source = seriesEntry(model),
      dims = source && geometry(source, model);
    const [x, y] = dims ? [dims.cameraX / 1000, dims.cameraHeight / 1000] : cameraMount(model);
    drone.userData.mount = source?.lens;
    drone.userData.cameraHeight = y;
    drone.userData.cameraX = x;
    drone.userData.follow = Math.max(0.44, h.y * 7.5);
  }
  const axes = new THREE.AxesHelper(2);
  axes.position.set(...enuToView(map.spawn));
  axes.visible = false;
  root.add(axes);
  return { root, drone, terrain, axes, studioTiles };
}
const position = new THREE.Vector3(),
  orientation = new THREE.Quaternion(),
  before = new THREE.Quaternion();
const worldToView = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const bodyVisual = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const target = new THREE.Vector3(),
  desired = new THREE.Vector3();
const optics = new THREE.Quaternion(),
  localPitch = new THREE.Quaternion(),
  inverseBody = new THREE.Quaternion();
const pitchAxis = new THREE.Vector3(0, 0, 1),
  yawAxis = new THREE.Vector3(0, 1, 0),
  rollAxis = new THREE.Vector3(1, 0, 0);
const opticHeading = new THREE.Vector3(),
  opticUp = new THREE.Vector3();
export function cameraOrientation(
  body: THREE.Quaternion,
  mount: Mount | undefined,
  degrees: number,
  out: THREE.Quaternion,
) {
  const pitch = (degrees * Math.PI) / 180;
  if (!mount?.axes) return out.copy(body).multiply(localPitch.setFromAxisAngle(pitchAxis, pitch));
  const forward = opticHeading.set(1, 0, 0).applyQuaternion(body);
  const yaw = Math.atan2(-forward.z, forward.x);
  const elevation = Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1));
  out.setFromAxisAngle(yawAxis, yaw);
  if (mount.axes === 1) {
    const roll = opticUp
      .set(0, 1, 0)
      .applyQuaternion(body)
      .applyAxisAngle(yawAxis, -yaw)
      .applyAxisAngle(pitchAxis, -elevation);
    return out
      .multiply(localPitch.setFromAxisAngle(pitchAxis, pitch))
      .multiply(localPitch.setFromAxisAngle(rollAxis, Math.atan2(roll.z, roll.y)));
  }
  return out.multiply(localPitch.setFromAxisAngle(pitchAxis, pitch));
}
export function updateView(
  camera: THREE.PerspectiveCamera,
  drone: THREE.Group,
  frames: FlightFrames,
  view: "fpv" | "chase",
  tilt: number,
) {
  const current = frames.current;
  if (!current) return;
  const previous = frames.previous ?? current;
  const interval = Math.max(1, (current.time - previous.time) * 1000);
  const alpha =
    frames.interpolation ?? Math.min(1, Math.max(0, (performance.now() - frames.receivedAt) / interval));
  const a = previous.position,
    b = current.position;
  position.set(a.x, a.z, -a.y).lerp(desired.set(b.x, b.z, -b.y), alpha);
  orientation.set(current.rotation.x, current.rotation.y, current.rotation.z, current.rotation.w);
  before
    .set(previous.rotation.x, previous.rotation.y, previous.rotation.z, previous.rotation.w)
    .slerp(orientation, alpha);
  const q = { x: before.x, y: before.y, z: before.z, w: before.w };
  drone.position.copy(position);
  drone.quaternion.copy(worldToView).multiply(before).multiply(bodyVisual);
  const angle = THREE.MathUtils.lerp(previous.gimbal ?? tilt, current.gimbal ?? tilt, alpha);
  cameraOrientation(drone.quaternion, drone.userData.mount, angle, optics);
  const pivot = drone.userData.gimbal;
  if (pivot) pivot.quaternion.copy(inverseBody.copy(drone.quaternion).invert()).multiply(optics);
  drone.visible = view === "chase";
  const props: THREE.Group[] | undefined = drone.userData.props;
  const displayTime = previous.time + (current.time - previous.time) * alpha;
  const dt = Math.max(0, Math.min(0.1, displayTime - (drone.userData.time ?? displayTime)));
  const seek = dt === 0 && displayTime !== drone.userData.time;
  drone.userData.time = displayTime;
  if (view === "fpv") {
    camera.up.set(0, 1, 0).applyQuaternion(optics);
    camera.position
      .set(drone.userData.cameraX ?? 0, drone.userData.cameraHeight ?? 0.06, 0)
      .applyQuaternion(drone.quaternion)
      .add(position);
    target.set(1, 0, 0).applyQuaternion(optics).add(camera.position);
  } else {
    props?.forEach((prop, i) => {
      if (current.rpm && prop.userData.blades) {
        const rpm = current.rpm[i];
        prop.rotation.y += ((dt * rpm * Math.PI) / 30) * prop.userData.hand;
        // Smooth out strobing once blade passages exceed the display rate.
        const mix = Math.min(1, (rpm * prop.userData.blades) / 10800);
        const [blades, disc] = prop.children as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshStandardMaterial
        >[];
        blades.material.opacity = prop.userData.opacity * (1 - 0.91 * mix);
        disc.visible = mix > 0.01;
        disc.material.opacity = 0.055 * prop.userData.blades * mix;
      } else prop.rotation.y += dt * current.motors[i] * 103 * (i % 2 ? 1 : -1);
    });
    const heading = rotate({ x: 1, y: 0, z: 0 }, q);
    desired
      .set(-heading.x, 0, heading.y)
      .normalize()
      .multiplyScalar(drone.userData.follow ?? 1.45)
      .add(position);
    desired.y += (drone.userData.follow ?? 1.45) * 0.4;
    const jump =
      seek ||
      drone.userData.view !== view ||
      camera.position.distanceToSquared(desired) > 20 ||
      current.time === 0;
    camera.position.lerp(desired, jump ? 1 : 1 - Math.exp(-dt * 12));
    camera.up.set(0, 1, 0);
    if (drone.userData.interior) clipChase(drone.userData.interior, position, camera.position, displayTime);
    target.copy(position);
  }
  drone.userData.view = view;
  camera.lookAt(target);
}
export function disposeScene(root: THREE.Group) {
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      material.map?.dispose();
      material.aoMap?.dispose();
      material.uniforms?.sky?.value.dispose();
      material.dispose();
    }
  });
}
