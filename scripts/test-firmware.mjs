// SPDX-License-Identifier: LicenseRef-FlyGround-Noncommercial-1.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { openSync, closeSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { default: createFirmware } = await import(pathToFileURL("public/firmware/controller.mjs"));

const curve=Number(process.env.FG_CURVE??0);
assert.ok([0,1,2].includes(curve));
const rows = [], ranges = [];
const neutral = [0, 0, 0, Math.SQRT1_2, 0, 0, Math.SQRT1_2, 0, 0, 0, 0, 0, 1, 1];
function sample(patch = {}) { const row = [...neutral]; for (const [index, value] of Object.entries(patch)) row[Number(index)] = value; return row; }
function segment(name, count, input) {
  ranges.push({ name, start: rows.length, end: rows.length + count });
  for (let i = 0; i < count; i++) rows.push(input(i).map(Math.fround));
}
segment("rest", 200, () => sample());
segment("arming", 200, () => sample({ 11: 1 }));
segment("throttle", 300, () => sample({ 10: 0.42, 11: 1 }));
for (let axis = 0; axis < 3; axis++) segment(["roll", "pitch", "yaw"][axis], 300, i => sample({ [axis]: Math.sin(i / 24) * 0.4, [7 + axis]: i < 150 ? 0.45 : -0.45, 10: 0.45, 11: 1, 12: 0 }));
if(curve)segment("airborne-idle",150,()=>sample({7:0.25,10:0,11:1,12:0}));
segment("saturation", 300, () => sample({ 7: 1, 8: -1, 9: 1, 10: 1, 11: 1, 12: 0 }));
segment("leveling", 300, () => sample({ 7: 0.3, 10: 0.42, 11: 1 }));
segment("failsafe", 100, () => sample({ 10: 0.4, 11: 1, 13: 0 }));
segment("recovery-needs-release", 100, () => sample({ 11: 1 }));
segment("release", 100, () => sample());
segment("rearm", 100, () => sample({ 11: 1 }));
segment("invalid-mode", 1, () => sample({ 11: 1, 12: 2 }));
await mkdir("build/reports", { recursive: true });
const params = JSON.parse(await readFile(new URL("../firmware/parameters.json", import.meta.url), "utf8"));
const custom = process.env.FG_TUNED === "1";
const values = params.map(p => Math.fround(custom ? p.min + (p.max - p.min) * 0.6 : p.default));
for (const name of ["throttle_limit_percent", "motor_output_limit"]) values[params.findIndex(p => p.name === name)] = 100;
const configFile = "build/reports/firmware-parameters.txt";
await writeFile(configFile, values.map((v, i) => `${i} ${v}`).join("\n") + "\n");
const fixture = rows.map(row => row.join(" ")).join("\n") + "\n";
await writeFile("build/reports/firmware-fixture.txt", fixture);
const fixtureFd = openSync("build/reports/firmware-fixture.txt", "r");
const native = spawnSync("build/firmware/native/controller-reference", curve?[configFile,String(curve)]:[configFile], { stdio: [fixtureFd, "pipe", "pipe"], encoding: "utf8", maxBuffer: 8e6, timeout: 20000 });
closeSync(fixtureFd);
assert.equal(native.status, 0, native.stderr);
const expected = native.stdout.trim().split("\n").map(row => row.slice(3).split(" ").map(Number));
assert.equal(expected.length, rows.length);
const fw = await createFirmware({ print: () => {} });
assert.equal(fw._fg_version(), 4); assert.equal(fw._fg_init(), 1); assert.equal(fw._fg_loop_us(), 1000);
values.forEach((value, i) => { assert.equal(fw._fg_set_param(i, value), 1); assert.equal(fw._fg_get_param(i), value); });
assert.equal(fw._fg_set_param(0, NaN), 0); assert.equal(fw._fg_set_param(params.length, 0), 0);
assert.equal(fw._fg_set_param(0, params[0].max + 1), 0); assert.equal(fw._fg_apply_config(), 1);
if(curve){
 assert.equal(fw._fg_rates(curve,150,140,110),1);
 for(const [i,n] of [curve,150,140,110].entries())assert.equal(fw._fg_rate_setting(i),n);
 for(let i=0;i<=50;i++)assert.equal(fw._fg_lift(i,(i*i+10*i)/3000),1);
}
let flying=false;
let maxMotorError = 0, maxAttitudeError = 0;
const actual = [];
const begin = performance.now();
rows.forEach((row, i) => {
  flying=Boolean(row[11]&&row[13]&&(flying||row[10]>0.1));
  if(curve)fw._fg_flight(Number(flying),0.055);
  fw._fg_step(...row);
  const result = [fw._fg_armed(), fw._fg_flags(), ...[0, 1, 2, 3].map(x => fw._fg_motor(x)), ...[0, 1, 2].map(x => fw._fg_attitude(x)), fw._fg_modes(), fw._fg_clock_us()];
  actual.push(result);
  for (const index of [0, 1, 9, 10]) assert.equal(result[index], expected[i][index], `State mismatch at ${i}/${index}`);
  assert.equal(result[10], (i + 1) * 1000);
  for (let j = 2; j < 6; j++) {
    assert.ok(Number.isFinite(result[j]) && result[j] >= 0 && result[j] <= 1);
    maxMotorError = Math.max(maxMotorError, Math.abs(result[j] - expected[i][j]));
  }
  for (let j = 6; j < 9; j++) maxAttitudeError = Math.max(maxAttitudeError, Math.abs(result[j] - expected[i][j]));
});
const elapsedMs = performance.now() - begin;
const end = name => actual[ranges.find(r => r.name === name).end - 1];
assert.equal(end("arming")[0], 1); assert.ok(end("throttle").slice(2, 6).every(x => Math.abs(x - 0.42) < 0.001));
if(curve)assert.ok(end("airborne-idle").slice(2,6).every(x=>x>=0.054));
assert.equal(end("leveling")[9], 1); assert.equal(end("roll")[9], 0);
for (const name of ["roll", "pitch", "yaw"]) {
  const r = ranges.find(r => r.name === name);
  assert.ok(actual.slice(r.start, r.end).some(x => Math.max(...x.slice(2, 6)) - Math.min(...x.slice(2, 6)) > 0.005), `${name} must change motor demand`);
}
for (const name of ["failsafe", "recovery-needs-release", "invalid-mode"]) { assert.equal(end(name)[0], 0); assert.ok(end(name).slice(2, 6).every(x => x === 0)); }
assert.equal(end("rearm")[0], 1);
assert.ok(maxMotorError < 0.0002, `Motor deviation ${maxMotorError}`); assert.ok(maxAttitudeError < 0.001);
// An invalid quaternion or sensor must stop all outputs immediately.
for (const patch of [{ 0: NaN }, { 3: 0, 6: 0 }, { 10: 2 }]) { fw._fg_step(...sample(patch)); assert.equal(fw._fg_armed(), 0); assert.equal(fw._fg_flags() & 4, 4); }
const report = { controller: "PX4", version: "1.17.0", abi: 4, curve, configuration: custom ? "modified" : "default", steps: rows.length, stepUs: 1000, scenarios: ranges.map(x => x.name), maxMotorError, motorTolerance: 0.0002, maxAttitudeErrorDegrees: maxAttitudeError, attitudeToleranceDegrees: 0.001, elapsedMs, environment: { node: process.version, platform: process.platform, arch: process.arch }, note: "Standalone control-library native/Wasm parity; not full PX4 SITL or a browser benchmark." };
await writeFile(`build/reports/firmware-parity${curve?"-curve-"+curve:""}${custom ? "-tuned" : ""}.json`, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
