import { defaultBuild } from "../drones/schema";
import { aircraft } from "../drones/aircraft";
import { stockParts } from "../drones/parts";
import { ARENA } from "../sim/reference";

function practice(lesson: boolean) {
  const profile = aircraft(stockParts("practice"));
  if (lesson) {
    profile.id += "-trainer";
    profile.name += " · Trainer";
  }
  const build = defaultBuild(profile);
  if (lesson) {
    build.mode = "angle";
    build.assistance = "position";
  }
  return { id: profile.id, build, lesson, primary: !lesson, cover: "/practice.svg", rank: +lesson,
    brand: "FlyGround", use: "Freestyle", aliases: "quad" };
}
const arena = { id: ARENA.id, name: ARENA.name, cover: "/practice.svg", hero: "/practice.svg", lesson: true, primary: true };
export const catalog = { drones: [practice(false), practice(true)], maps: [arena] };
export const DRONES = catalog.drones.map(d => d.build.profile);
export function defaultMap(lesson = false) { return catalog.maps.find(map => !lesson || map.lesson)!; }
export function defaultDrone(lesson = false) { return catalog.drones[+lesson]; }
