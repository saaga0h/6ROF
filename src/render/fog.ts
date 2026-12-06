// Ground fog: mist lies on the streets and thins upward, gone at rooftop
// height; everything also fades out toward the edge of the drawn city.
//
// fogAmount() is the rule; the GPU uses the same rule, built from the same
// numbers, in installHeightFog(). (The GLSL repeats the formula: if you
// change one, change the other — the e2e mist tests check the real picture.)
import * as THREE from 'three';

export const MIST_HALF_DISTANCE = 60; // at street level, half of what's this far away is hidden
export const MIST_TOP = 40; // m: no mist at or above this height
export const EDGE_START = 200; // m: everything starts fading here...
export const EDGE_END = 280; // ...and is gone here
export const MIST_COLOUR = 0x6f7d9e; // pale grey-blue

const MIST_DENSITY = Math.LN2 / MIST_HALF_DISTANCE;

// How much of a point `distance` metres away at `height` metres is hidden, 0..1.
export function fogAmount(distance: number, height: number): number {
  const density = MIST_DENSITY * Math.min(1, Math.max(0, 1 - height / MIST_TOP));
  const mist = 1 - Math.exp(-distance * density);
  const edge = Math.min(1, Math.max(0, (distance - EDGE_START) / (EDGE_END - EDGE_START)));
  return 1 - (1 - mist) * (1 - edge);
}

// Replace three.js's distance fog with the rule above, for every fogged material.
// Call once before any material is first drawn.
export function installHeightFog(): void {
  const f = (n: number) => n.toFixed(8);
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  #ifdef USE_INSTANCING
    vFogWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  #else
    vFogWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  #endif
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  float fogDist = length( vFogWorld - cameraPosition );
  float fogDensity = ${f(MIST_DENSITY)} * clamp( 1.0 - vFogWorld.y / ${f(MIST_TOP)}, 0.0, 1.0 );
  float fogMist = 1.0 - exp( -fogDist * fogDensity );
  float fogEdge = clamp( ( fogDist - ${f(EDGE_START)} ) / ${f(EDGE_END - EDGE_START)}, 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - ( 1.0 - fogMist ) * ( 1.0 - fogEdge ) );
#endif`;
}
