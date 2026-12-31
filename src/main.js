import { tracker } from './tracking.js';
import { CHARACTERS, characterOf, nextCharacter } from './characters.js';
import { createDemo } from './demo.js';
import {
  createGame, eta, fitAt, LAST_LEVEL, resume, ROUTES, START_WEIGHT, step,
} from './game.js';
import { createArmPicker } from './gestures.js';
import { createMoves, standing } from './moves.js';
import {
  createParty, current, FEWEST, finishTurn, isFinished, MOST, nextTurn, rematch, standings, taken, toBeat, upNext,
} from './party.js';
import { createPhotos } from './photos.js';
import { createPose, standIn } from './pose.js';
import { createRenderer as createFlatRenderer } from './render.js';
import { createRenderer } from './render3d.js';
import { ICONS, createSign } from './sign.js';
import { conduct, play, unlockSound } from './sound.js';

const HOLD_TO_START = 0.8;
const HANDS_SETTLE = 1.5; // after this, hands that never came down count too
const PICK_TIME = 5; // the same, but on screens where there is something to pick first
const GAP = 0.4; // seconds of nobody in view that means players have swapped over
const SWAP_TIME = 6; // or this long, in case they swap without leaving view
const RESULT_TIME = 9; // seconds a result shows before the next turn
const LEFT_FOR = 30; // seconds out of view that end a party turn
const PAUSE_AFTER = { lost: 0.3, left: 0.35, right: 0.35, close: 0.5, back: 0.5, high: 0.5, frozen: 0, away: 0 };
const SEEN_AGAIN = 0.4; // seconds in view before the countdown starts
const COUNT = 0.7; // seconds for each of 3, 2, 1
const FROZEN_AFTER = 2000; // ms without a new camera picture
const SLOW_TRACKING = 15; // updates a second
const PHOTO_SIZE = 360; // pixels
const BEST_KEY = 'duck-best-road'; // scores from before the road don't compare
const LEARNED_KEY = 'duck-learned-road';
const CHARACTER_KEY = 'duck-character';

const $ = (id) => document.getElementById(id);
const ui = {
  panel: $('panel'), heading: $('heading'), message: $('message'), button: $('button'),
  practice: $('practice'), hold: $('hold'), call: $('call'), callText: $('call-text'), callBig: $('call-big'),
  callSmall: $('call-small'), speed: $('speed'), checks: $('checks'), best: $('best'),
  caption: $('caption'), pause: $('pause'), pauseBig: $('pause-big'), pauseSmall: $('pause-small'),
  sign: $('sign'), signIcon: $('sign-icon'), signWord: $('sign-word'),
  loading: $('loading'), loadingText: $('loading-text'),
  full: $('full'), back: $('back'), party: $('party'), board: $('board'), photos: $('photos'),
  picker: $('picker'), pickName: $('pick-name'), pickHint: $('pick-hint'), pickBack: $('pick-back'), pickNext: $('pick-next'),
};
const renderer = makeRenderer();
const demo = createDemo();
const photos = createPhotos(() => tracker.snap(PHOTO_SIZE));

// Add ?view=2d to the address for the flat version. It's also the fallback when
// the browser can't do 3D.
function makeRenderer() {
  if (new URLSearchParams(location.search).get('view') !== '2d') {
    try {
      return createRenderer($('stage'), $('hud'));
    } catch (error) {
      console.warn('3D is not available, using the flat view instead.', error);
    }
  }
  return createFlatRenderer($('stage'), $('hud'));
}

const ERRORS = {
  blocked: ['Camera is blocked', 'Click the camera icon in the address bar, allow the camera, then try again.'],
  missing: ['No camera found', 'Plug in a webcam, or open its privacy shutter, then try again.'],
  busy: ['Camera is in use', 'Close other apps using the camera, such as Zoom or Teams, then try again.'],
  unsupported: ['This page can’t use a camera', 'Open it in Chrome or Edge at the localhost address.'],
  model: ['The game didn’t finish loading', 'Check your internet connection, then try again.'],
  unplugged: ['Camera disconnected', 'Reconnect it, then try again.'],
  tracking: ['Body tracking stopped', 'Reload the page to start it again.'],
  graphics: ['The 3D picture stopped', 'Reload the page to start it again.'],
  unknown: ['Camera didn’t start', 'Unplug and reconnect it, or restart the browser, then try again.'],
};

// What to do when the camera can't follow you.
const PROBLEMS = {
  lost: ['Nobody in view', 'Stand in front of the camera, about 2 metres back.'],
  left: ['Move left', 'You’re at the edge of what the camera sees.'],
  right: ['Move right', 'You’re at the edge of what the camera sees.'],
  close: ['Too close', 'Step back from the camera.'],
  back: ['Step back', 'The camera needs to see you down to your hips.'],
  high: ['Step back a little', 'Leave some room above your head, so the camera can see you jump.'],
  frozen: ['The camera has frozen', 'Check its cable. If the picture doesn’t come back, reload the page.'],
  away: ['Paused', 'Get ready to carry on.'],
};

const LESSONS = {
  junk: ['Smash the junk food', 'Hit it with your hand when it reaches you'],
  good: ['Take the healthy food', 'Step into its lane and let it come to you'],
  pit: ['Jump the pit', 'Jump when the arrows show'],
  bar: ['Duck under the bar', 'Get your head under the red board'],
  block: ['Change lane', 'Step to the lane without a roadblock'],
};
const POWER_TEXT = {
  magnet: ['Magnet!', 'Healthy food comes to you'],
  shield: ['Shield!', 'It takes your next hit'],
};
const NAMES = { pit: 'a pit', bar: 'a low bar', block: 'a roadblock', cow: 'a cow' };
const CAPTIONS = {
  pit: 'Fell in a pit', bar: 'Forgot to duck', block: 'Hit a roadblock', cow: 'Bumped a cow', jump: 'Up in the air', duck: 'Down low', smash: 'Smash!',
};

let mode = 'start'; // start, loading, error, count, ready, play, over, podium
let who = characterOf(read(CHARACTER_KEY)).id;
let party = null; // null when you play alone
let wantParty = false;
let partySize = 2;
let swapped = true; // the next person has stepped in
let emptyFor = 0;
let goneFor = 0; // how long the player has been out of view
let tookLead = false;
const armPicker = createArmPicker();
let game = null;
let pose = createPose();
let moves = null; // turns your movement into lanes, jumps and ducks
let warned = new Set(); // pits you've been beeped about
let nextMove = createSign();
let before = null; // how you were moving a moment ago
let foodRow = 0; // pieces of healthy food in a row
let held = 0;
let handsWereDown = false;
let waitedFor = 0;
let troubledFor = 0;
let clearFor = 0;
let slowFor = 0;
let paused = null; // null while playing, else what stopped you
let counting = 0;
let lastHit = null;
let wantPractice = read(LEARNED_KEY) !== 'yes';
let callTimer = 0;
let mustReload = false; // some failures can't be fixed by trying again
let lastNow = performance.now();

// Saving can fail when browser storage is turned off; the game still works.
function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Could not save', key, error);
  }
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function show({ heading = '', message = '', button = '' }) {
  setText(ui.heading, heading);
  setText(ui.message, message);
  setText(ui.button, button);
  ui.heading.hidden = !heading;
  ui.message.hidden = !message;
  ui.button.hidden = !button;
  ui.panel.hidden = !(heading || message || button);
}

function enter(next) {
  mode = next;
  document.body.dataset.mode = next;
  held = 0;
  waitedFor = 0;
  slowFor = 0;
  handsWereDown = false;
  ui.hold.style.setProperty('--held', 0);
  ui.checks.hidden = next !== 'ready';
  ui.pause.hidden = true;
  ui.sign.hidden = true;
  ui.loading.hidden = true;
  const best = Number(read(BEST_KEY)) || 0;
  setText(ui.best, best ? `Your best score is ${best}` : '');
  ui.best.hidden = !best || Boolean(party) || !(next === 'start' || next === 'ready');
  setText(ui.caption, '');
  showPracticeChoice();
  ui.party.hidden = next !== 'start';
  ui.back.hidden = next === 'start' || next === 'loading';
  showBoard();
  showPhotos();
  showPicker();
}

// The photos from the run that just ended.
function showPhotos() {
  const best = mode === 'over' ? photos.best() : [];
  ui.photos.hidden = !best.length;
  ui.photos.replaceChildren(...best.map(({ caption, picture }) => {
    const photo = document.createElement('figure');
    const words = document.createElement('figcaption');
    words.textContent = caption;
    photo.append(picture, words);
    return photo;
  }));
  if (best.length) play('photos', { count: best.length });
}

// ---- Choosing a character, or how many people play ----

const picking = () => (mode === 'count' ? 'count' : (mode === 'start' || mode === 'ready' || (mode === 'over' && !party)) ? 'character' : null);

function showPicker() {
  const what = picking();
  ui.picker.hidden = !what || !swapped;
  if (!what) return;
  setText(ui.pickName, what === 'count' ? `${partySize} players` : characterOf(who).name);
  ui.pickBack.setAttribute('aria-label', what === 'count' ? 'Fewer players' : 'Previous character');
  ui.pickNext.setAttribute('aria-label', what === 'count' ? 'More players' : 'Next character');
  setText(ui.pickHint, mode === 'start' ? '' : 'Hold one arm out to the side to change');
}

function pick(way) {
  const what = picking();
  if (!what || !swapped) return;
  if (what === 'count') {
    const count = Math.min(MOST, Math.max(FEWEST, partySize + way));
    if (count === partySize) return;
    partySize = count;
  } else {
    who = nextCharacter(who, way, party ? taken(party) : []);
    if (party) current(party).who = who;
    else save(CHARACTER_KEY, who);
  }
  play('lane');
  showPicker();
}

// Make the characters one at a time while the camera starts, so changing is instant.
function prepareCharacters() {
  const waiting = CHARACTERS.map((c) => c.id);
  const next = () => {
    if (mode === 'play') return; // never while someone is running
    renderer.prepare(waiting.shift());
    if (waiting.length) setTimeout(next, 60);
  };
  setTimeout(next, 60);
}

// ---- Party ----

function leaveParty() {
  party = null;
  wantParty = false;
  swapped = true;
  who = characterOf(read(CHARACTER_KEY)).id;
}

// Get ready for whoever is next: a new body to measure and a character of their own.
function startTurn(first = false) {
  const player = current(party);
  player.who ??= taken(party).includes(who) ? nextCharacter(who, 1, taken(party)) : who;
  who = player.who;
  swapped = first; // player one is already standing there
  emptyFor = 0;
  pose = createPose();
  enter('ready');
}

function nextInParty() {
  if (isFinished(party)) {
    play('cheer');
    enter('podium');
  } else {
    nextTurn(party);
    startTurn();
  }
}

const nameOf = (player) => (player.who ? characterOf(player.who).name : `Player ${player.number}`);

// Everyone's result so far, best first.
function showBoard() {
  const list = party && (mode === 'over' || mode === 'podium') ? standings(party) : [];
  ui.board.hidden = !list.length;
  ui.board.replaceChildren(...list.map(({ player, place }) => {
    const row = document.createElement('li');
    row.classList.toggle('now', mode === 'over' && player === current(party));
    const { score, lasted, lost } = player.result;
    for (const text of [place, nameOf(player), score, `${lasted} s`, `−${lost.toFixed(1)} kg`]) {
      const cell = document.createElement('span');
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  }));
}

function showPodium() {
  const winners = standings(party).filter((s) => s.place === 1).map((s) => s.player);
  const wins = Math.max(...winners.map((w) => w.wins));
  const heading = winners.length > 1 ? `${winners.map(nameOf).join(' and ')} tie!` : `${nameOf(winners[0])} wins!`;
  const again = wins > 1 && winners.length === 1 ? `That’s ${wins} wins. ` : '';
  show({ heading, message: `${again}Raise both hands for a rematch.` });
}

// Someone new can always ask for the practice round again.
function showPracticeChoice() {
  ui.practice.hidden = !(mode === 'ready' || (mode === 'over' && !party)) || wantPractice;
}

function callOut(big, small = '', seconds = Infinity) {
  setText(ui.callBig, big);
  setText(ui.callSmall, small);
  ui.callText.classList.remove('pop');
  void ui.callText.offsetWidth; // restart the animation
  ui.callText.classList.add('pop');
  callTimer = seconds;
}

function clearCall() {
  setText(ui.callBig, '');
  setText(ui.callSmall, '');
  callTimer = 0;
}

function fail(kind, error) {
  if (error) console.error(error);
  const [heading, message] = ERRORS[kind];
  game = null;
  // The way to unblock the camera is in the address bar, which full screen hides.
  if (kind === 'blocked' && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  enter('error');
  clearCall();
  mustReload = message.startsWith('Reload');
  show({ heading, message, button: mustReload ? 'Reload' : 'Try again' });
}

// From 2 metres away every centimetre counts. The browser only allows this
// right after a click or a key, and the game works without it.
async function fillScreen() {
  if (document.fullscreenElement || !document.fullscreenEnabled) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch (error) {
    console.info('Staying in the window:', error.message);
  }
}

function showFull() {
  ui.full.hidden = !document.fullscreenEnabled || Boolean(document.fullscreenElement);
}

function showLoading({ camera, loaded }) {
  if (mode !== 'loading') return;
  const waiting = loaded < 1;
  if (!camera) show({ message: 'Starting the camera. Allow it if your browser asks.' });
  else show({ message: waiting ? 'Loading the game. It’s only slow the first time.' : 'Almost ready. This can take a few seconds.' });
  const percent = Math.round(loaded * 100);
  ui.loading.hidden = false;
  ui.loading.style.setProperty('--loaded', loaded);
  ui.loading.classList.toggle('finishing', camera && !waiting);
  ui.loading.setAttribute('aria-valuenow', percent);
  setText(ui.loadingText, waiting ? `${percent}%` : '');
}

function goHome() {
  tracker.stop();
  leaveParty();
  game = null;
  paused = null;
  renderer.clearEffects();
  clearCall();
  enter('start');
  show({
    message: 'Your body is the controller. Smash the junk food, take what’s green and dodge everything else.',
    button: 'Start game',
  });
}

async function turnOnCamera() {
  unlockSound();
  fillScreen();
  enter('loading');
  prepareCharacters();
  try {
    await tracker.start(showLoading);
  } catch (error) {
    fail(error.kind ?? 'unknown', error);
    return;
  }
  pose = createPose();
  enter(wantParty ? 'count' : 'ready');
}

function startGame(body) {
  moves = createMoves(body);
  game = createGame({ practice: wantPractice });
  warned = new Set();
  nextMove = createSign();
  before = null;
  troubledFor = 0;
  paused = null;
  counting = 0;
  lastHit = null;
  goneFor = 0;
  tookLead = false;
  photos.clear();
  ui.call.hidden = false;
  renderer.clearEffects();
  play('start');
  enter('play');
  show({});
}

function endGame() {
  const best = Number(read(BEST_KEY)) || 0;
  const { score } = game;
  const lasted = Math.round(game.ran);
  const lost = START_WEIGHT - game.weight;
  if (score > best) {
    save(BEST_KEY, String(score));
    play('best');
  }
  if (party) finishTurn(party, { score, lasted, lost, fit: fitAt(game.weight) });
  ui.call.hidden = false;
  enter('over');
  clearCall();
  if (party) return; // the board says the rest
  let message = `You ran for ${lasted} seconds and lost ${lost.toFixed(1)} kg. You now weigh ${game.weight.toFixed(1)} kg.`;
  if (score > best) message += ' New best!';
  else if (best > 0) message += ` Your best is ${best}.`;
  if (lastHit) message += ` Last hit: ${NAMES[lastHit.kind]}. ${lastHit.tip} next time.`;
  show({ message: `${message} Raise both hands to play again.` });
}

function showChecks(seen) {
  for (const item of ui.checks.children) item.classList.toggle('ok', seen[item.dataset.part]);
}

// Has the last player gone and the next one stepped in?
function watchSwap({ body, problem }, dt) {
  if (swapped) return;
  emptyFor = tracker.body ? 0 : emptyFor + dt;
  if (emptyFor > GAP) pose = createPose();
  if (emptyFor > GAP || (waitedFor > SWAP_TIME && body && !problem)) {
    swapped = true;
    waitedFor = 0;
    showPicker();
  }
}

function askToStart({ problem, seen }, dt) {
  showChecks(seen);
  ui.checks.hidden = !swapped;
  slowFor = tracker.rate > 0 && tracker.rate < SLOW_TRACKING ? slowFor + dt : 0;
  if (party) {
    const player = current(party);
    const best = toBeat(party);
    const target = best ? ` The score to beat is ${nameOf(best)}’s ${best.result.score}.` : '';
    const heading = party.round > 1 ? `${nameOf(player)}, your turn` : `Player ${player.number}, your turn`;
    let message = `${party.round > 1 ? 'Raise' : 'Pick your character, then raise'} both hands to start.${target}`;
    if (!swapped || problem === 'lost') message = `Swap over now. Step in front of the camera.${target}`;
    else if (problem) message = PROBLEMS[problem].join('. ');
    show({ heading, message });
  } else if (problem) show({ message: PROBLEMS[problem].join('. ').replace('..', '.') });
  else if (slowFor > 3) show({ message: 'Raise both hands to start. Tracking is slow, so turn on more lights or plug in your laptop.' });
  else show({ message: 'Raise both hands above your head to start.' });
}

// The screens between runs. Raising both hands above your head is the button
// for all of them.
function waitForHands(state, dt) {
  const { body, problem } = state;
  if (mode === 'ready') {
    watchSwap(state, dt);
    askToStart(state, dt);
  } else if (mode === 'count') {
    showChecks(state.seen);
    show({ heading: 'How many people are playing?', message: 'You take turns, and everyone plays until they lose three lives. Raise both hands when the number is right.' });
  } else if (mode === 'podium') showPodium();
  else if (party) {
    const next = upNext(party);
    const seconds = Math.max(1, Math.ceil(RESULT_TIME - waitedFor));
    show({ message: next ? `${party.round > 1 ? nameOf(next) : `Player ${next.number}`} is next, in ${seconds}.` : `The results are in ${seconds}.` });
    if (waitedFor > RESULT_TIME) {
      nextInParty();
      return;
    }
  }
  const way = armPicker(problem ? null : body, dt);
  if (way) pick(way);
  const up = body && !problem && body.handL.v > 0.4 && body.handR.v > 0.4
    && Math.max(body.handL.y, body.handR.y) < body.head.y;
  waitedFor += dt;
  if (!up || waitedFor > (mode === 'over' ? HANDS_SETTLE : PICK_TIME)) handsWereDown = true;
  held = up && handsWereDown && swapped ? held + dt : Math.max(0, held - dt * 3);
  ui.hold.style.setProperty('--held', Math.min(1, held / HOLD_TO_START));
  if (held < HOLD_TO_START) return;
  if (mode === 'count') {
    party = createParty(partySize);
    startTurn(true);
  } else if (mode === 'podium') {
    rematch(party);
    startTurn();
  } else if (mode === 'over' && party) nextInParty();
  else startGame(body);
}

const REACTIONS = {
  lesson({ family }) {
    callOut(...LESSONS[family]);
  },
  learned() {
    play('learned');
    callOut('Nice!', '', 1);
  },
  retry() {
    callOut('Almost', 'Here it comes again', 1);
  },
  practiced() {
    wantPractice = false;
    save(LEARNED_KEY, 'yes');
  },
  go() {
    play('level');
    callOut('Run!', 'Smash junk food, take what’s green, dodge the rest', 2.4);
  },
  smash(event) {
    if (event.points) photos.plan('smash', CAPTIONS.smash);
    play('punch', { combo: event.streak });
  },
  gulp() {
    play('miss');
  },
  eat({ thing, heals }) {
    foodRow = thing.follows ? foodRow + 1 : 0;
    play(heals ? 'heal' : 'eat', { row: foodRow });
  },
  clear() {
    play('dodge');
  },
  break() {
    play('bell');
    callOut('Water break', 'Nothing scores here, so catch your breath');
  },
  breath({ breath }) {
    play(breath === 'in' ? 'breatheIn' : 'breatheOut');
    if (breath === 'in') callOut('Breathe in', 'Raise your arms');
    else callOut('Breathe out', 'Lower your arms');
  },
  reveal({ from, to }) {
    const lost = (from - to).toFixed(1);
    play(lost > 0 ? 'cheer' : 'count');
    if (lost > 0) callOut(`${lost} kg lost!`, `From ${from.toFixed(1)} to ${to.toFixed(1)} kg`);
    else callOut('No weight lost this time', 'Smash more junk and take more healthy food');
  },
  choose() {
    callOut('Pick your road', 'Step left or right');
  },
  chosen({ route }) {
    play('level');
    callOut(ROUTES[route].name, ROUTES[route].hint, 1.8);
  },
  touch({ thing, shield }) {
    if (!shield) play('hit', { kind: thing.kind });
  },
  hit({ thing, tip }) {
    lastHit = { kind: thing.kind, tip };
    photos.plan('hit', CAPTIONS[thing.kind]);
    callOut(tip, '', 1.4);
  },
  power({ kind }) {
    play('power');
    callOut(...POWER_TEXT[kind], 1.8);
  },
  cow() {
    play('moo');
  },
  golden() {
    play('golden');
    callOut('Golden apple!', 'Take it to win back a life', 1.8);
  },
  roll() {
    play('level');
    callOut('You’re on a roll!', 'Speeding up', 1.6);
  },
  powerDown() {
    play('powerDown');
  },
  blocked() {
    play('blocked');
    callOut('Shield used', '', 1.2);
  },
  milestone({ level, weight }) {
    play('milestone');
    if (level === LAST_LEVEL) callOut('Fully fit!', `You made it to ${weight} kg`, 2.6);
    else callOut(`${weight} kg!`, 'A power-up is coming', 2.2);
  },
  over() {
    play('over');
    endGame();
  },
};

function pauseFor(problem) {
  paused = problem;
  counting = 0;
  clearFor = 0;
  ui.call.hidden = true;
}

// While paused: say what's wrong, then count you back in once it's fixed.
// Returns true when it's time to play on.
function waitForReturn(problem, dt) {
  if (problem) {
    if (problem !== paused || counting) pauseFor(problem);
  } else {
    clearFor += dt;
    if (!counting && clearFor > SEEN_AGAIN) counting = COUNT * 3;
  }
  ui.pause.hidden = false;
  if (!counting) {
    const [big, small] = PROBLEMS[paused];
    setText(ui.pauseBig, big);
    const left = Math.ceil(LEFT_FOR - goneFor);
    setText(ui.pauseSmall, party && goneFor > LEFT_FOR / 3 ? `Come back within ${left} seconds, or your turn ends.` : small);
    return false;
  }
  const number = String(Math.ceil(counting / COUNT));
  if (ui.pauseBig.textContent !== number) play('count');
  setText(ui.pauseBig, number);
  setText(ui.pauseSmall, 'Get ready');
  counting -= dt;
  if (counting > 0) return false;
  paused = null;
  counting = 0;
  ui.pause.hidden = true;
  ui.call.hidden = false;
  resume(game);
  return true;
}

// A double beep just before it's time to jump.
function warnOfPit() {
  if (game.phase !== 'run') return;
  const pit = game.things.find((t) => t.kind === 'pit' && t.state === 'coming' && !warned.has(t) && eta(game, t) < 0.75);
  if (!pit || eta(game, pit) < 0) return;
  warned.add(pit);
  play('warn');
}

// The big sign with your next move. It's hidden with the words during a pause.
let signed = '';
function showSign(move) {
  ui.sign.hidden = !move;
  if (!move) return;
  const { icon, word, color, flip = false, now } = move;
  const looks = [icon, word, color, flip, now].join();
  if (looks === signed) return;
  signed = looks;
  ui.signIcon.innerHTML = ICONS[icon];
  ui.signIcon.classList.toggle('flip', flip);
  setText(ui.signWord, word);
  ui.sign.dataset.color = color;
  ui.sign.classList.toggle('now', now);
}

// Every move you make has its own sound, and some make a good photo.
function noteMoves(player) {
  const running = game.phase === 'run' && !game.tumble;
  if (player.started) {
    play('jump');
    if (running) photos.plan('jump', CAPTIONS.jump);
  }
  if (before) {
    if (before.airborne && !player.airborne) play('land');
    if (!before.ducked && player.ducked) {
      play('duck');
      if (running) photos.plan('duck', CAPTIONS.duck);
    }
    if (before.lane !== player.lane) play('lane');
  }
  before = player;
}

// What the music should be doing right now.
function conductMusic() {
  if (mode === 'start' || mode === 'loading' || mode === 'error') conduct({ scene: 'off' });
  else if (mode !== 'play') conduct({ scene: 'menu' });
  else {
    const resting = game.phase === 'break';
    conduct({
      scene: resting ? 'rest' : 'run', route: game.route, ran: game.heat, streak: game.streak, heart: game.pause?.heart, paused: Boolean(paused),
    });
  }
}

function playFrame(player, problem, dt) {
  troubledFor = problem ? troubledFor + dt : 0;
  if (!paused && problem && troubledFor >= PAUSE_AFTER[problem]) pauseFor(problem);
  // Nobody should have to wait for someone who has wandered off.
  goneFor = paused && ['lost', 'left', 'right'].includes(problem) ? goneFor + dt : 0;
  if (party && goneFor > LEFT_FOR) {
    play('over');
    endGame();
    return;
  }
  if (paused && !waitForReturn(problem, dt)) return;
  if (!player) return;

  noteMoves(player);
  photos.update(dt);
  const practising = game.phase === 'practice';
  // Nothing can hurt you while the camera is unsure where you are.
  for (const event of step(game, dt, player, { shielded: Boolean(problem), delay: tracker.delay / 1000 })) {
    renderer.react(event, practising, player, game);
    REACTIONS[event.type](event);
  }
  if (mode !== 'play') return;
  warnOfPit();
  showSign(nextMove(game, player));
  const best = party && toBeat(party);
  if (best && !tookLead && game.score > best.result.score) {
    tookLead = true;
    play('level');
    callOut('You’re in the lead!', `You passed ${nameOf(best)}`, 1.8);
  }
  if (callTimer > 0) {
    callTimer -= dt;
    if (callTimer <= 0) clearCall();
  }
}

// On the home screen a pretend player shows the moves.
function playDemo(dt) {
  for (const event of demo.update(dt)) renderer.react(event, true, demo.player, demo.game);
  setText(ui.caption, demo.caption);
}

function track(now) {
  try {
    tracker.update(now);
  } catch (error) {
    tracker.stop();
    fail('tracking', error);
  }
}

// Screens where the camera is on and following you.
const WATCHING = ['count', 'ready', 'play', 'over', 'podium'];

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;

  if (WATCHING.includes(mode)) track(now);
  const frozen = tracker.age() > FROZEN_AFTER;
  let state = { body: null, problem: null, seen: {}, spot: null };
  if (WATCHING.includes(mode)) {
    state = pose.update(frozen ? null : tracker.body, dt, tracker.aspect, mode === 'play', Boolean(paused));
    if (frozen) state.problem = 'frozen';
  }
  const { body } = state;
  let player = null;
  if (WATCHING.includes(mode) && mode !== 'play') {
    waitForHands(state, dt);
    if (mode === 'play') player = moves(body, 0);
    // The score screen never shows a half-seen body.
    else if (mode === 'over' && (state.problem || !body)) player = standing(resting(dt));
    else player = swapped && body && standing(body);
  } else if (mode === 'play') {
    // Back in view after a pause: measure how you stand now, not how you stood before.
    if (paused && body && !state.problem) moves = createMoves(body, moves.where());
    player = body && moves(body, paused ? 0 : dt);
    playFrame(player, state.problem, dt);
    if (mode === 'over') player = standing(resting(dt));
  } else if (mode === 'start') {
    playDemo(dt);
    player = demo.player;
  }

  conductMusic();
  setText(ui.speed, tracker.rate ? `Tracking ${Math.round(tracker.rate)}/s, ${Math.round(tracker.cost)} ms` : '');
  const best = party && mode === 'play' ? toBeat(party) : null;
  renderer.draw({
    now, dt, aspect: tracker.aspect, mode, who, player,
    rival: best && { name: nameOf(best), score: best.result.score, beaten: game.score > best.result.score },
    crowd: mode === 'podium' ? standings(party).slice(0, 3).map(({ player: p, place }) => ({ who: p.who, place, fit: p.result.fit })) : [],
    game: mode === 'start' ? demo.game : game, fit: mode === 'over' ? fitAt(game.weight) : 0,
    score: game?.score ?? 0, spot: state.spot, problem: mode === 'play' ? paused : state.problem,
  });
}

let restPose = null;
function resting(dt) {
  restPose ??= createPose();
  return restPose.update(standIn({ guard: false }), dt, tracker.aspect, false).body;
}

tracker.onCameraLost = () => fail('unplugged');
renderer.onLost?.(() => fail('graphics'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play' && !paused) pauseFor('away');
});
ui.button.addEventListener('click', () => (mustReload ? location.reload() : turnOnCamera()));
ui.party.addEventListener('click', () => {
  ui.party.blur();
  wantParty = true;
  turnOnCamera();
});
ui.pickBack.addEventListener('click', () => pick(-1));
ui.pickNext.addEventListener('click', () => pick(1));
ui.practice.addEventListener('click', () => {
  wantPractice = true;
  showPracticeChoice();
});
// After some failures only a fresh page works.
ui.back.addEventListener('click', () => {
  ui.back.blur(); // so a later key press doesn't press it again
  if (mustReload) location.reload();
  else goHome();
});
ui.full.addEventListener('click', () => {
  ui.full.blur();
  fillScreen();
});
document.addEventListener('fullscreenchange', showFull);
document.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') pick(-1);
  if (event.key === 'ArrowRight') pick(1);
});
showFull();
goHome();
renderer.relight(performance.now());
requestAnimationFrame(frame);
