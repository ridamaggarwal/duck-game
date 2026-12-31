// Choosing things from across the room. Lengths are in shoulder-widths.
const OUT = 0.85; // how far past your shoulder a hand counts as held out
const LEVEL = 0.6; // and how near to shoulder height
const SETTLE = 0.3; // seconds held before it counts
const REPEAT = 0.9; // seconds between steps while you keep holding

const isOut = (body, side, way) => {
  const [hand, shoulder] = [body[`hand${side}`], body[`sh${side}`]];
  return hand.v > 0.4 && (hand.x - shoulder.x) * way > OUT * body.unit && Math.abs(hand.y - shoulder.y) < LEVEL * body.unit;
};

// Returns -1 or 1 each time an arm held out to the side should move the choice.
export function createArmPicker() {
  let way = 0;
  let wait = SETTLE;
  return function update(body, dt) {
    const left = Boolean(body) && isOut(body, 'L', -1);
    const right = Boolean(body) && isOut(body, 'R', 1);
    const now = left === right ? 0 : right ? 1 : -1; // both arms out means neither
    if (now !== way) {
      way = now;
      wait = SETTLE;
    }
    if (!way) return 0;
    wait -= dt;
    if (wait > 0) return 0;
    wait = REPEAT;
    return way;
  };
}
