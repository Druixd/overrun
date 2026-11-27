// Resolve the browser import map's bare specifiers to a local three install.
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const threeDir = path.resolve(here, '../../node_modules/three');
const THREE_URL = pathToFileURL(path.join(threeDir, 'build/three.module.js')).href;
const ADDONS = pathToFileURL(path.join(threeDir, 'examples/jsm')).href + '/';
export async function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: THREE_URL, shortCircuit: true };
  if (spec.startsWith('three/addons/')) return { url: ADDONS + spec.slice('three/addons/'.length), shortCircuit: true };
  return next(spec, ctx);
}
