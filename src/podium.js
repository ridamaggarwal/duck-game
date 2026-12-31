import * as THREE from 'three';
import { characterOf } from './characters.js';
import { COLOR, inkMaterial, vinyl } from './models3d.js';
import { standing } from './moves.js';
import { createPose, standIn } from './pose.js';

// Where each of the top three stands: how far across, and how high.
export const STEPS = [{ x: 0, high: 0.62 }, { x: -1.3, high: 0.4 }, { x: 1.3, high: 0.22 }];
const WIDE = 1.2;
const COLORS = ['#7a4be0', '#2f7de0', '#c13fa8'];

// The winner bounces with both arms up; the others stand and watch.
export function poseOnPodium(index, now, still) {
  const beat = still ? 0 : Math.abs(Math.sin(now / 260));
  const raw = standIn(index ? { guard: false } : { guard: false, cheer: 0.75 + beat * 0.25 });
  const player = standing(createPose().update(raw, 1, 16 / 9, false).body);
  return index ? player : { ...player, air: beat * 0.1 };
}

export function buildPodium() {
  const root = new THREE.Group();
  const ink = inkMaterial(COLOR.ink, 0.014);
  const boxes = STEPS.map(({ x, high }, i) => {
    const group = new THREE.Group();
    const shape = new THREE.BoxGeometry(WIDE, high, 1.1).translate(0, high / 2, 0);
    const block = new THREE.Mesh(shape, vinyl({ color: COLORS[i], vertexColors: false }));
    block.castShadow = true;
    block.receiveShadow = true;
    const c = document.createElement('canvas').getContext('2d');
    Object.assign(c.canvas, { width: 384, height: Math.round((384 * high) / WIDE) });
    const texture = new THREE.CanvasTexture(c.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, high), new THREE.MeshBasicMaterial({ map: texture, transparent: true, fog: false }));
    front.position.set(0, high / 2, 0.556);
    group.add(block, new THREE.Mesh(shape, ink), front);
    group.position.x = x;
    root.add(group);
    let written = '';
    return {
      group,
      write(place, name) {
        const text = `${place} ${name}`;
        if (text === written) return;
        written = text;
        const tall = c.canvas.height;
        c.clearRect(0, 0, 384, tall);
        c.fillStyle = COLOR.white;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${Math.min(76, tall * 0.74)}px Bahnschrift, sans-serif`;
        c.fillText(`${place}  ${name}`, 192, tall * 0.54, 350);
        texture.needsUpdate = true;
      },
    };
  });
  root.visible = false;
  return {
    root,
    set(crowd) {
      boxes.forEach((box, i) => {
        box.group.visible = Boolean(crowd[i]);
        if (crowd[i]) box.write(crowd[i].place, characterOf(crowd[i].who).name);
      });
    },
  };
}
