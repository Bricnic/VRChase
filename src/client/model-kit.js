import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function block(x, y, z) { return new THREE.BoxGeometry(x, y, z); }
export function facet(x, y, z, detail = 0) {
  return new THREE.DodecahedronGeometry(1, detail).scale(x, y, z);
}
export function tube(start, end, top, bottom, sides = 7) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const direction = b.clone().sub(a);
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  return new THREE.CylinderGeometry(top, bottom, direction.length(), sides)
    .applyQuaternion(rotation).translate(...a.lerp(b, 0.5).toArray());
}

// Each articulating part occupies one draw call for its matte surfaces and one for its glow.
export function sculpt(parent, name, origin = [0, 0, 0], { flatShading = true } = {}) {
  const joint = new THREE.Group();
  joint.name = name;
  joint.position.set(...origin);
  parent.add(joint);
  const opaque = [];
  const luminous = [];

  function add(source, color, position = [0, 0, 0], rotation = [0, 0, 0], glow = false) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    geometry.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...position);
    const count = geometry.getAttribute('position').count;
    const rgb = new Float32Array(count * 3);
    const tint = new THREE.Color(color);
    for (let index = 0; index < count; index++) tint.toArray(rgb, index * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    (glow ? luminous : opaque).push(geometry);
  }

  function finish() {
    if (opaque.length) {
      const geometry = mergeGeometries(opaque);
      joint.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        vertexColors: true, flatShading, roughness: 0.83,
      })));
    }
    if (luminous.length) {
      joint.add(new THREE.Mesh(mergeGeometries(luminous), new THREE.MeshBasicMaterial({ vertexColors: true })));
    }
    for (const geometry of [...opaque, ...luminous]) geometry.dispose();
    return joint;
  }

  return { joint, add, finish };
}

export function disposeModel(root) {
  root.traverse(item => {
    item.geometry?.dispose();
    item.material?.dispose();
  });
  root.removeFromParent();
}
