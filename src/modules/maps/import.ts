import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { Mesh } from "three";
import { MAX_COLLISION_BYTES, MAX_TRIANGLES, meshSchema } from "./schema";
import type { CollisionMesh } from "../maps/contracts";
export async function softwarePreview(mesh:CollisionMesh):Promise<CollisionMesh>{
  if(mesh.indices.length<=2400)return mesh;
  const {MeshoptSimplifier}=await import("meshoptimizer");await MeshoptSimplifier.ready;
  const positions=new Float32Array(mesh.vertices);
  const [indices]=MeshoptSimplifier.simplifySloppy(new Uint32Array(mesh.indices),positions,3,null,1800,1);
  if(indices.length<3)throw new Error("Could not build a small collision preview. Simplify the mesh in your 3D editor first.");
  const [remap,count]=MeshoptSimplifier.compactMesh(indices),vertices=new Float32Array(count*3);
  for(let i=0;i<positions.length/3;i++)if(remap[i]!==undefined&&remap[i]!==0xffffffff)for(let a=0;a<3;a++)vertices[remap[i]*3+a]=positions[i*3+a];
  return {vertices:Array.from(vertices),indices:Array.from(indices)};
}
export async function readCollisionFile(file:File):Promise<CollisionMesh> {
  if(file.size>MAX_COLLISION_BYTES)throw new Error("Collision files are limited to 2 MB and 12,000 triangles.");
  const text=await file.text();
  if(file.name.toLowerCase().endsWith(".json"))return meshSchema.parse(JSON.parse(text));
  if(!file.name.toLowerCase().endsWith(".obj"))throw new Error("Choose an OBJ or a collision JSON with vertices and indices.");
  // OBJLoader.parse never fetches MTL, textures, URLs or scripts. Keep geometry only.
  if(text.split("\n").length>MAX_TRIANGLES*12)throw new Error("This OBJ has too many records.");
  const root=new OBJLoader().parse(text),vertices:number[]=[],indices:number[]=[];
  try {
    root.updateMatrixWorld(true);
    root.traverse(object=> {
      if(!(object instanceof Mesh))return;
      const geometry=object.geometry.clone().applyMatrix4(object.matrixWorld),position=geometry.getAttribute("position"),base=vertices.length/3;
      for(let i=0;i<position.count;i++)vertices.push(position.getX(i),position.getY(i),position.getZ(i));
      if(geometry.index)for(const index of geometry.index.array)indices.push(base+index);
      else for(let i=0;i<position.count;i++)indices.push(base+i);
      geometry.dispose();
    });
  } finally {root.traverse(object=>{if(object instanceof Mesh){object.geometry.dispose();const materials=Array.isArray(object.material)?object.material:[object.material];materials.forEach(m=>m.dispose());}});}
  return meshSchema.parse({vertices,indices});
}
