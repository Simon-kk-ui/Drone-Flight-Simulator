import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Fingerprints of the original Coastal Explorer input and flight integration.
// Wind is the sole additive position term; it must still precede collision recovery.
const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const hash = text => createHash('sha256').update(text).digest('hex');
const section = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
assert.equal(hash(section('const supported=', 'const forward=')), '2e7c601a54406a69c7388171f1c7222f169695733f3da6871a17a547178bfc1c', 'original keyboard, V, pointer lock and Esc handlers must remain unchanged');
assert.equal(hash(section('  forward.set(', '  if(now>noticeUntil)').replace('\n      position.addScaledVector(wind, step);', '')), '5d8ff8a4cc3f06fd75026d47068fa6766e315e9644e528e51cec180b8417b4de', 'original damping, speed, substeps and collision recovery must remain unchanged');
assert.equal(hash(section('  look.set(', '  // Optical vibration only:')), 'cd77b7dcb6384cce32c9f72e991468413202e036d2caa83381331d88eee4da59', 'original first/third-person camera and collision avoidance must remain unchanged');
assert(source.indexOf('position.addScaledVector(wind, step);') < source.indexOf('if(collides(position))'), 'wind must pass through collision detection');
console.log('Original flight-control regression checks passed.');
