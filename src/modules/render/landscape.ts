import * as T from "three";

export function lighting() {
  const group = new T.Group();
  const sun = new T.DirectionalLight("#fff0cf", 2.4);
  sun.position.set(6, 5, 2.2);
  group.add(sun, new T.HemisphereLight("#fffbf3", "#d4c199", 2.15));
  return group;
}
