import { ProjectColliders } from "@flyground/editor/modules/studio/colliders";
import { createWorld, type FlightWorld, waterLevel } from "@/platform/environment";
import { signalStrength, worldInfo, type PlayableMap } from "@/modules/maps/worlds";
import { Drive, Pack, Rotor, DT, G } from "./propulsion";
import { geometry, bodyOffset, diskHalfHeight, raisedCamera, cameraDrag, footHeight } from "../drones/assemblies";
import { seriesEntry } from "../drones/series";
import { frames, payload, type Parts } from "../drones/parts";
import RAPIER from "@dimforge/rapier3d-compat";
import type { Controls, DroneProfile, SensorSample, Snapshot, Vec3 } from "./contracts";
import { clamp, length, rotate, unrotate, enuToNed } from "@flyground/editor/modules/sim/math";
import { ARENA, REFERENCE_DRONE } from "./reference";
import type { Firmware } from "./firmware";
import { resolveMapGeometry } from "@flyground/editor/modules/maps/geometry";
import { airVelocity, estimatedRadius, liftGain, STILL_AIR, type FlightConditions } from "./conditions";
export const STEP_S = DT;
export const GRAVITY = G;
export const thrustCurve = (command: number, quadratic: number) =>
  quadratic * command * command + (1 - quadratic) * command;
export class Physics {
  readonly world: RAPIER.World;
  readonly body: RAPIER.RigidBody;
  readonly motorState = [0, 0, 0, 0];
  readonly drive?: Drive;
  readonly rotors: Rotor[] = [];
  readonly pack?: Pack;
  private readonly hubDrag: number = 0;
  private readonly bodyDrag?: Vec3;
  private airborne = false;
  private idle = 0;
  private contactTicks = 0;
  time = 0;
  voltage: number;
  batteryRemaining = 1;
  private sensor: SensorSample = {
    angularVelocityFrd: { x: 0, y: 0, z: 0 },
    specificForceFrd: { x: 0, y: 0, z: -GRAVITY },
    attitudeNed: enuToNed({ x: 1, y: 0, z: 0, w: 0 }),
  };
  private readonly radius: number;
  readonly project?: ProjectColliders;
  private water?: number;
  readonly location?: FlightWorld;
  readonly limits: { min: number; max: number };
  submergedSince: number | null = null;
  get immersion() {
    return this.submergedSince === null ? 0 : Math.min(1, (this.time - this.submergedSince) / 1.5);
  }
  get signal() {
    return this.location ? signalStrength(this.location.id, this.body.translation()) : 1;
  }
  constructor(
    readonly profile: DroneProfile = REFERENCE_DRONE,
    map: PlayableMap = ARENA,
    public conditions: FlightConditions = STILL_AIR,
  ) {
    if (profile.parts) {
      const drive = (this.drive = new Drive(profile.parts));
      this.rotors = profile.motors.map((_, i) => new Rotor(drive, i));
      this.pack = new Pack(profile.parts);
      // Move 10% of mean in-plane drag to the four hubs. Match the original
      // force on both axes at 8 m/s and static hover shaft speed (rad/s).
      const { model, camera } = profile.parts;
      const [dx, dy, dz] = frames[model].drag;
      const share = (0.1 * (dx + dy)) / 2;
      const hoverSpeed = Math.sqrt((profile.massKg * G) / (4 * drive.thrust));
      this.hubDrag = (share * 8) / (4 * hoverSpeed);
      const extra = camera ? cameraDrag(model) : 0;
      this.bodyDrag = { x: dx - share + extra, y: dy - share + extra / 2, z: dz + extra / 2 };
    }
    this.radius = this.drive?.radius ?? estimatedRadius(profile);
    this.world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
    this.world.timestep = STEP_S;
    this.voltage = profile.battery.cells * (profile.battery.maxCellVoltage ?? 4.2);
    this.limits =
      map.version === 2
        ? { min: -100, max: worldInfo(map.id).ceiling }
        : map.studio
          ? { min: -1100, max: 1100 }
          : { min: -500, max: 500 };
    if (map.version === 2) this.location = createWorld(map.id, this.world, map.spawn);
    else {
      if (map.studio) {
        this.project = new ProjectColliders(this.world, map.studio, map.spawn);
        this.water = map.studio.atmosphere.water;
      }
      const geometry = resolveMapGeometry(map);
      for (const b of geometry.boxes.filter((b) => b.collision))
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z)
            .setTranslation(b.position.x, b.position.y, b.position.z)
            .setRotation(b.rotation ?? { x: 0, y: 0, z: 0, w: 1 })
            .setFriction(0.55),
        );
      if (geometry.mesh)
        this.world.createCollider(
          RAPIER.ColliderDesc.trimesh(
            new Float32Array(geometry.mesh.vertices),
            new Uint32Array(geometry.mesh.indices),
          ).setFriction(0.55),
        );
    }
    const spawn = map.spawn;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawn.x, spawn.y, spawn.z)
        .setRotation({ x: 1, y: 0, z: 0, w: 0 })
        .setCanSleep(false)
        .setCcdEnabled(true),
    );
    if (profile.parts) {
      this.colliders(profile.parts);
      return;
    }
    const h = profile.collisionHalfExtents;
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z)
        .setFriction(0.5)
        .setRestitution(0.05)
        .setMassProperties(profile.massKg, profile.centerOfMassFrd, profile.inertiaKgM2, {
          x: 0,
          y: 0,
          z: 0,
          w: 1,
        }),
      this.body,
    );
  }
  private colliders(parts: Parts) {
    const p = this.profile,
      f = frames[parts.model];
    // Exactly one mass contribution. All shapes stay in the same FRD frame.
    this.body.setAdditionalMassProperties(
      p.massKg,
      p.centerOfMassFrd,
      p.inertiaKgM2,
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    const add = (shape: RAPIER.ColliderDesc, x: number, y: number, z: number) => {
      this.world.createCollider(
        shape.setTranslation(x, y, z).setDensity(0).setFriction(0.55).setRestitution(0.04),
        this.body,
      );
    };
    const box = (size: number[], x: number, h: number) =>
      add(RAPIER.ColliderDesc.cuboid(size[0] / 2000, size[1] / 2000, size[2] / 2000), x / 1000, 0, -h / 1000);
    const series = seriesEntry(parts.model);
    const assembly = series && geometry(series, parts.model);
    box(f.base, 0, assembly ? 0 : bodyOffset(parts.model));
    const { pack, camera } = payload(parts);
    box(pack.size, pack.x, pack.h);
    if (camera) box(camera.size, camera.x, camera.h);
    if (raisedCamera(parts.model)) box([18, 14, 12], 3, f.height - 6);
    for (const { positionFrd: r } of p.motors) {
      const radius = (f.guardRadius || parts.diameter / 2) / 1000;
      const half = assembly
        ? (assembly.covered ? f.base[2] * 0.46 : 2) / 1000
        : diskHalfHeight(parts.model);
      const disk = RAPIER.ColliderDesc.cylinder(half, radius).setRotation({
        x: Math.SQRT1_2,
        y: 0,
        z: 0,
        w: Math.SQRT1_2,
      });
      add(disk, r.x, r.y, f.guardRadius ? 0 : r.z);
      if (assembly) {
        const { foot, motorWidth } = assembly;
        const leg = parts.model === "phantom";
        const length = leg ? foot : Math.max(foot * 0.22, motorWidth * 0.36);
        add(
          RAPIER.ColliderDesc.cuboid(motorWidth / 2200, length / 2000, motorWidth / 2200).setRotation({
            x: Math.SQRT1_2,
            y: 0,
            z: 0,
            w: Math.SQRT1_2,
          }),
          r.x * (leg ? 0.55 : 1),
          r.y * (leg ? 0.65 : 1),
          (foot - length / 2) / 1000,
        );
      } else if (!f.guardRadius) add(RAPIER.ColliderDesc.cuboid(0.015, 0.015, 0.015), r.x, r.y, 0.003);
      if (raisedCamera(parts.model))
        add(RAPIER.ColliderDesc.ball(0.003), r.x, r.y, footHeight(parts.model));
    }
    this.body.recomputeMassPropertiesFromColliders();
  }
  disarm(firmware: Firmware, controls: Controls) {
    firmware.step(this.sensor, controls);
    this.motorState.fill(0);
    if (this.drive) {
      this.airborne = false;
      this.idle = 0;
      this.contactTicks = 0;
      if (this.pack) this.pack.current = this.pack.remaining ? this.pack.idle : 0;
      for (const r of this.rotors) r.speed = r.thrust = r.induced = r.wake = r.current = r.reaction = 0;
    }
  }
  private groundLift(origin: Vec3, down: Vec3) {
    if (!this.conditions.groundEffect || down.z > -0.65) return 1;
    const hit = this.world.castRayAndGetNormal(
      new RAPIER.Ray(origin, down),
      this.radius * 4,
      false,
      RAPIER.QueryFilterFlags.ONLY_FIXED,
    );
    if (
      !hit ||
      hit.normal.z < 0.7 ||
      hit.normal.x * down.x + hit.normal.y * down.y + hit.normal.z * down.z > -0.7
    )
      return 1;
    return liftGain(hit.timeOfImpact, this.radius);
  }
  /** Forces only: never write attitude or velocity to make the drone follow sticks. */
  integrate(commands: number[]) {
    const q = this.body.rotation(),
      p = this.body.translation(),
      velocity = this.body.linvel(),
      omega = this.body.angvel();
    this.body.resetForces(true);
    this.body.resetTorques(true);
    const air = airVelocity(velocity, this.conditions, this.time);
    const down = rotate({ x: 0, y: 0, z: 1 }, q);
    if (this.drive && this.pack && this.bodyDrag) {
      const d = this.drive,
        pack = this.pack,
        drag = this.bodyDrag;
      const a = unrotate(air, q),
        o = unrotate(omega, q),
        c = this.profile.centerOfMassFrd;
      let current = 0,
        yaw = 0,
        momentum = 0;
      for (let i = 0; i < 4; i++) {
        const motor = this.profile.motors[i],
          r = motor.positionFrd,
          rotor = this.rotors[i];
        const x = r.x - c.x,
          y = r.y - c.y,
          z = r.z - c.z;
        // All disks lie in body FRD XY. Project the hub's airspeed (v + ω × r)
        // here, before rotating the combined drag and axial thrust back to ENU.
        const vx = a.x + o.y * z - o.z * y,
          vy = a.y + o.z * x - o.x * z;
        rotor.step(commands[i], pack.voltage, a.z + o.x * y - o.y * x, Math.hypot(vx, vy));
        this.motorState[i] = clamp(rotor.rpm / d.maxRpm, 0, 1);
        const point = rotate(r, q);
        point.x += p.x;
        point.y += p.y;
        point.z += p.z;
        const lift = rotor.thrust > 0 ? rotor.thrust * this.groundLift(point, down) : 0;
        const k = this.hubDrag * rotor.speed;
        this.body.addForceAtPoint(rotate({ x: -k * vx, y: -k * vy, z: -lift }, q), point, true);
        yaw += motor.reactionSign * rotor.reaction;
        momentum -= motor.reactionSign * rotor.speed * d.inertia;
        current += rotor.current;
      }
      const angular = this.profile.angularDrag;
      const speed = length(a);
      this.body.addForce(
        rotate(
          {
            x: -drag.x * a.x * speed,
            y: -drag.y * a.y * speed,
            z: -drag.z * a.z * speed,
          },
          q,
        ),
        true,
      );
      this.body.addTorque(
        rotate(
          {
            x: -o.y * momentum - o.x * angular,
            y: o.x * momentum - o.y * angular,
            z: yaw - o.z * angular,
          },
          q,
        ),
        true,
      );
      pack.step(current);
      this.batteryRemaining = pack.remaining;
      this.voltage = pack.voltage;
    } else {
      let totalThrust = 0;
      const response = 1 - Math.exp(-STEP_S / this.profile.motorTimeConstantS);
      const fullCellVoltage = this.profile.battery.maxCellVoltage ?? 4.2;
      const voltageScale = (this.voltage / (this.profile.battery.cells * fullCellVoltage)) ** 2;
      for (let i = 0; i < 4; i++) {
        this.motorState[i] += (clamp(commands[i], 0, 1) - this.motorState[i]) * response;
        const thrust =
          this.profile.maxThrustN *
          thrustCurve(this.motorState[i], this.profile.thrustQuadratic) *
          voltageScale;
        totalThrust += thrust;
        const motor = this.profile.motors[i],
          r = rotate(motor.positionFrd, q);
        const origin = { x: p.x + r.x, y: p.y + r.y, z: p.z + r.z };
        const lift = thrust > 0 ? thrust * this.groundLift(origin, down) : 0;
        this.body.addForceAtPoint(rotate({ x: 0, y: 0, z: -lift }, q), origin, true);
        this.body.addTorque(
          rotate({ x: 0, y: 0, z: motor.reactionSign * thrust * this.profile.reactionTorqueM }, q),
          true,
        );
      }

      const drag = this.profile.dragCoefficient * length(air);
      this.body.addForce({ x: -drag * air.x, y: -drag * air.y, z: -drag * air.z }, true);
      this.body.addTorque(
        {
          x: -omega.x * this.profile.angularDrag,
          y: -omega.y * this.profile.angularDrag,
          z: -omega.z * this.profile.angularDrag,
        },
        true,
      );
      const current =
        (this.profile.battery.idleCurrentA ?? 0.5) +
        (this.profile.battery.loadCurrentScale ?? 1.8) * totalThrust ** 1.5;
      this.batteryRemaining = Math.max(
        0,
        this.batteryRemaining - (current * STEP_S) / (this.profile.battery.capacityMah * 3.6),
      );
      this.voltage = Math.max(
        this.profile.battery.cells * 3,
        this.profile.battery.cells * (3.4 + (fullCellVoltage - 3.4) * this.batteryRemaining) -
          current * this.profile.battery.resistanceOhm,
      );
    }
    if (this.project) {
      if (Math.round(this.time * 1000) % 100 === 0) this.project.update(p);
      if (this.water !== undefined && p.z < this.water) this.submergedSince ??= this.time;
    }
    if (this.location) {
      this.location.advance(p, this.time, STEP_S);
      if (this.submergedSince !== null) {
        const scale = this.profile.massKg * 7;
        this.body.addForce({ x: -velocity.x * scale, y: -velocity.y * scale, z: -velocity.z * scale }, true);
      }
    }
    this.world.step();
    if (this.location && this.submergedSince === null) {
      const end = this.body.translation();
      const water = waterLevel(this.location.id, end.x, end.y);
      if (water !== undefined && end.z <= water + this.profile.collisionHalfExtents.z)
        this.submergedSince = this.time;
    }
    const next = this.body.linvel();
    const specificWorld: Vec3 = {
      x: (next.x - velocity.x) / STEP_S,
      y: (next.y - velocity.y) / STEP_S,
      z: (next.z - velocity.z) / STEP_S + GRAVITY,
    };
    const rotation = this.body.rotation();
    this.sensor = {
      angularVelocityFrd: unrotate(this.body.angvel(), rotation),
      specificForceFrd: unrotate(specificWorld, rotation),
      attitudeNed: enuToNed(rotation),
    };
    this.time += STEP_S;
  }
  step(firmware: Firmware, input: Controls, holdLaunch = false) {
    if (holdLaunch) {
      firmware.step(this.sensor, input);
      return;
    }
    if (this.drive) {
      if (!input.arm || !firmware.module._fg_armed()) {
        this.airborne = false;
        this.idle = 0;
      } else if (!this.airborne || input.throttle < 0.1) {
        // Check for support directly beneath the body, even on a raised platform.
        const origin = this.body.translation();
        const support = this.world.castRay(
          new RAPIER.Ray(origin, { x: 0, y: 0, z: -1 }),
          0.023,
          false,
          RAPIER.QueryFilterFlags.ONLY_FIXED,
        );
        if (!support && input.throttle > 0.05) this.airborne = true;
        if (support && Math.abs(this.body.linvel().z) < 0.15 && input.throttle < 0.1) {
          if (++this.contactTicks > 40) this.airborne = false;
        } else this.contactTicks = 0;
      }
      if (this.airborne) {
        const rpm = Math.min(...this.rotors.map((r) => r.rpm)),
          target = this.drive.motor.idle;
        const idleThrust = this.drive.thrust * ((target * Math.PI) / 30) ** 2;
        this.idle = clamp(
          this.drive.commandFor(idleThrust, this.voltage) + (0.025 * (target - rpm)) / target,
          0.015,
          0.14,
        );
      } else this.idle = 0;
      firmware.module._fg_flight(Number(this.airborne), this.idle);
    }
    this.integrate(firmware.step(this.sensor, input));
  }
  snapshot(firmware: Firmware, physicsMs = 0, lagMs = 0): Snapshot {
    return {
      version: 1,
      time: this.time,
      ...(this.location || this.project ? { signal: this.signal, immersion: this.immersion } : {}),
      position: { ...this.body.translation() },
      rotation: { ...this.body.rotation() },
      velocity: { ...this.body.linvel() },
      motors: [...this.motorState],
      ...(this.pack ? { rpm: this.rotors.map((r) => r.rpm), currentA: this.pack.current } : {}),
      armed: !!firmware.module._fg_armed(),
      armingFlags: firmware.module._fg_flags(),
      attitude: [0, 1, 2].map((i) => firmware.module._fg_attitude(i)),
      voltage: this.voltage,
      batteryRemaining: this.batteryRemaining,
      physicsMs,
      lagMs,
    };
  }
  free() {
    this.world.free();
  }
}
