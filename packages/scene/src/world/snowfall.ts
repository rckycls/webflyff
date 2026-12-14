// Custom (owner 2026-12-14): the snow that falls on Christmas Madrigal. One Points draw: a box of flakes that goes with
// the camera, each flake moved in the vertex shader, so a frame costs two uniforms.

import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three';
import type { Scene } from 'three';
import type { StageExtra } from './winter';

/** The box's side and height, in metres. */
const SIDE = 60;
const HEIGHT = 40;

export function createSnowfall(scene: Scene, flakes: number): StageExtra {
  let seed = 20261214;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const positions = new Float32Array(flakes * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = random();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCamera: { value: new Vector3() } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCamera;
      varying float vAlpha;
      void main() {
        vec3 box = vec3(${SIDE}.0, ${HEIGHT}.0, ${SIDE}.0);
        float fall = 1.6 + fract(position.x * 37.0) * 1.4;
        vec3 sway = vec3(sin(uTime * 0.7 + position.y * 40.0), 0.0, cos(uTime * 0.5 + position.x * 40.0)) * 0.7;
        vec3 at = position * box + sway - vec3(0.0, uTime * fall, 0.0);
        // the box wraps around the camera, so the flakes stay put in the world as it moves
        vec3 world = uCamera + mod(at - uCamera, box) - box * 0.5;
        vec4 view = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((80.0 + fract(position.z * 53.0) * 90.0) / max(-view.z, 0.1), 2.0, 11.0);
        vAlpha = 0.9 * (1.0 - smoothstep(20.0, ${SIDE / 2}.0, -view.z));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float round = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(0.97, 0.98, 1.0, vAlpha * round);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.name = 'snowfall';
  points.frustumCulled = false;
  points.renderOrder = 10;
  scene.add(points);
  return {
    update(camera, seconds) {
      material.uniforms.uTime!.value = seconds % 3600;
      (material.uniforms.uCamera!.value as Vector3).set(camera.x, camera.y, camera.z);
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
