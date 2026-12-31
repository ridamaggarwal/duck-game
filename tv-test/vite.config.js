import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export default {
  publicDir: path('../public'), // the game's tracking files
  build: {
    outDir: path('./build/assets/page'),
    target: 'chrome87', // TVs can have an old web engine
    modulePreload: { polyfill: false },
  },
};
