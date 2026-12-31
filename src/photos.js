// Takes a few pictures of you during a run, to show with your score. They are
// only ever kept in this page's memory, and the next run replaces them.
//
// The game notices a move a moment after you make it, so a jump is already near
// its top by then. A fright takes a little longer to show on your face.
const WAIT = { jump: 0.02, duck: 0.15, hit: 0.3, smash: 0 }; // seconds
const KEEP = { jump: 1, duck: 1, hit: 2, smash: 1 };
const SHOWN = 3;

// `snap` returns a picture of you, or null when the camera can't see you.
export function createPhotos(snap) {
  let taken = [];
  let waiting = [];

  function keep(photo) {
    const same = taken.filter((p) => p.kind === photo.kind);
    if (same.length >= KEEP[photo.kind]) {
      // Your latest knocks are the best ones. For the rest, any will do.
      if (photo.kind !== 'hit' && Math.random() < 0.5) return;
      taken = taken.filter((p) => p !== same[0]);
    }
    taken.push(photo);
  }

  return {
    clear() {
      taken = [];
      waiting = [];
    },
    plan(kind, caption) {
      if (!waiting.some((w) => w.kind === kind)) waiting.push({ kind, caption, left: WAIT[kind] });
    },
    update(dt) {
      for (const w of waiting) w.left -= dt;
      const due = waiting.filter((w) => w.left <= 0);
      waiting = waiting.filter((w) => w.left > 0);
      for (const { kind, caption } of due) {
        const picture = snap();
        if (picture) keep({ kind, caption, picture });
      }
    },
    // The last knock first, then one of each move, in the order they happened.
    best() {
      const of = (kind) => taken.filter((p) => p.kind === kind).reverse();
      const [last, earlier] = of('hit');
      const chosen = [last, ...of('jump'), ...of('duck'), earlier, ...of('smash')].filter(Boolean).slice(0, SHOWN);
      return taken.filter((p) => chosen.includes(p));
    },
  };
}
