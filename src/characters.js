// Who you can play as. They only look different: every rule is the same for all.
//
// `build` widens or narrows parts of the body. `clothes` says what is cut from
// which part of it. No outfit uses the plain yellow, green or red that carry the rules.

export const CHARACTERS = [
  {
    id: 'champ', name: 'Vikram', skin: '#b97a58', hair: '#1c1a38', brow: '#1c1a38',
    build: { shoulder: 1.06, waist: 1, hip: 0.96, limb: 1.08 },
    hairstyle: 'short', band: '#ff4fb0', top: 'tank', bottom: 'shorts', socks: 'ankle', emblem: 'star',
    sock: '#ffffff', shoe: '#ffffff', sole: '#ff4fb0',
    outfit: { top: '#2f7de0', bottom: '#ff4fb0', trim: '#ffffff', emblem: '#ffffff' },
  },
  {
    id: 'rosa', name: 'Meera', skin: '#d99a76', hair: '#5d2a2c', brow: '#4a2023',
    build: { shoulder: 0.88, waist: 0.88, hip: 1.12, limb: 0.92 },
    hairstyle: 'curly', band: '#8be4ff', top: 'racer', bottom: 'leggings', socks: null, emblem: 'heart',
    sock: '#ffffff', shoe: '#ff8fce', sole: '#ffffff',
    outfit: { top: '#c13fa8', bottom: '#2b2f6b', trim: '#8be4ff', emblem: '#ffffff' },
  },
  {
    id: 'gus', name: 'Dadaji', skin: '#efc0a0', hair: '#f3f1fb', brow: '#e4e1f0',
    build: { shoulder: 0.98, waist: 1.08, hip: 1, limb: 0.9 },
    hairstyle: 'bald', band: '#ffffff', top: 'tee', bottom: 'shorts', socks: 'long', emblem: null,
    sock: '#ffffff', shoe: '#4a4a66', sole: '#ffffff', stripe: '#2f7de0',
    outfit: { top: '#8d93b5', bottom: '#27407c', trim: '#ffffff' },
  },
  {
    id: 'zuri', name: 'Kavya', skin: '#7b4a33', hair: '#221a30', brow: '#1c1526',
    build: { shoulder: 0.94, waist: 0.9, hip: 1.04, limb: 0.96 },
    hairstyle: 'braids', band: '#ff8a2a', top: 'jacket', bottom: 'trackpants', socks: null, emblem: 'bolt',
    sock: '#ffffff', shoe: '#ffffff', sole: '#8be4ff',
    outfit: { top: '#17a2ad', bottom: '#17a2ad', trim: '#ffffff', emblem: '#ffffff' },
  },
  {
    id: 'kit', name: 'Chintu', skin: '#c98d63', hair: '#a8562a', brow: '#7d3d1c',
    build: { shoulder: 0.84, waist: 0.92, hip: 0.9, limb: 0.84, head: 1.14 },
    hairstyle: 'cap', band: '#2f7de0', top: 'hoodie', bottom: 'shorts', socks: 'ankle', emblem: 'ring',
    sock: '#ffffff', shoe: '#2f7de0', sole: '#ffffff',
    outfit: { top: '#ff8a2a', bottom: '#33507d', trim: '#ffffff', emblem: '#ffffff' },
  },
  {
    id: 'quack', name: 'Batuk', skin: '#d9a37c', hair: '#ffffff', brow: '#5a3a28',
    build: { shoulder: 0.94, waist: 1.12, hip: 1.14, limb: 1 },
    hairstyle: 'duck', band: '#ff9a2e', top: 'suit', bottom: 'suitlegs', socks: 'legs', emblem: null,
    sock: '#ff9a2e', shoe: '#ff9a2e', sole: '#e07c14',
    outfit: { top: '#fbfaff', bottom: '#fbfaff', trim: '#2f7de0', hood: '#fbfaff' },
  },
];

export const characterOf = (id) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];

// The next character along, skipping any that are taken.
export function nextCharacter(id, step, taken = []) {
  const at = CHARACTERS.findIndex((c) => c.id === id);
  for (let i = 1; i <= CHARACTERS.length; i += 1) {
    const next = CHARACTERS[(at + step * i + CHARACTERS.length * i) % CHARACTERS.length];
    if (!taken.includes(next.id)) return next.id;
  }
  return id;
}
