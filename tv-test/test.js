// Measures how fast this device can follow a body, using the game's own tracker.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { tracker } from '../src/tracking.js';

const WARM_UP = 2; // seconds of tracking to ignore while everything settles
const MEASURE = 15; // seconds of tracking you, for each way of doing it
const GIVE_UP = 45; // seconds to wait for someone to step into view
const WAYS = { CPU: 'Processor', GPU: 'Graphics chip' }; // the riskier one goes last

const $ = (id) => document.getElementById(id);
const wait = (seconds) => new Promise((done) => { setTimeout(done, seconds * 1000); });
const say = (text) => { $('status').textContent = text; };
const device = window.Device ? JSON.parse(window.Device.describe()) : null;

const nobody = { detectForVideo: () => ({ landmarks: [] }) };
let onUpdate = null;
let finished = false;

function deviceLines() {
  if (!device) return ['Not running on a TV'];
  const list = (items) => (items?.length ? items.join(', ') : 'none');
  return [
    `${device.model}, Android ${device.android}, ${device.chip}, WebView ${device.webview}`,
    `Memory ${device.memoryMb} MB, ${device.freeMb} MB free at the start`,
    `Cameras apps can use: ${list(device.cameras)}. Webcams on USB: ${list(device.usbCameras)}`,
  ];
}

function finish(title, advice, details = []) {
  if (finished) return;
  finished = true;
  onUpdate = null;
  tracker.stop();
  $('title').textContent = title;
  $('advice').textContent = advice;
  $('details').textContent = [...details, ...deviceLines()].join('\n');
  $('result').hidden = false;
  $('again').focus();
  console.info('RESULT', title, '|', $('details').textContent.replaceAll('\n', ' | '));
}

function cameraProblem(error) {
  const reason = error.cause ? `${error.cause.name}: ${error.cause.message}` : error.message;
  const details = [`Reason: ${reason}`];
  if (device && !device.allowed) {
    finish('Camera not allowed', 'Open the TV’s settings, find the app “Duck TV test”, allow the camera, then run it again.', details);
  } else if (error.kind === 'missing' && device?.usbCameras.length) {
    finish('This TV won’t share the webcam', 'The TV can see your webcam on the USB port, but doesn’t let apps use it. Another webcam might work.', details);
  } else if (error.kind === 'missing') {
    finish('No camera found', 'Check the webcam is plugged into the TV, try the other USB port, then run it again.', details);
  } else if (error.kind === 'busy') {
    finish('Camera is busy', 'Close any other app that uses the camera, unplug the webcam and plug it back in, then run it again.', details);
  } else {
    finish('The camera didn’t start', 'Unplug the webcam, plug it back in, then run it again.', details);
  }
}

const BONES = [
  ['shL', 'shR'], ['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'],
  ['shL', 'hipL'], ['shR', 'hipR'], ['hipL', 'hipR'],
  ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR'],
];

function drawFigure() {
  const canvas = $('figure');
  const ctx = canvas.getContext('2d');
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const { body } = tracker;
  if (!body) return;
  const size = Math.min(canvas.height, canvas.width / tracker.aspect);
  const at = (p) => [canvas.width / 2 + p.x * size, canvas.height / 2 + (p.y - 0.5) * size];
  ctx.strokeStyle = '#6fd3ff';
  ctx.lineWidth = size * 0.015;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of BONES) {
    if (body[a].v < 0.5 || body[b].v < 0.5) continue;
    ctx.moveTo(...at(body[a]));
    ctx.lineTo(...at(body[b]));
  }
  const [x, y] = at(body.head);
  ctx.moveTo(x + size * 0.05, y);
  ctx.arc(x, y, size * 0.05, 0, Math.PI * 2);
  ctx.stroke();
}

function frame(now) {
  if (finished) return;
  requestAnimationFrame(frame);
  const seen = tracker._lastFrame;
  const started = performance.now();
  try {
    tracker.update(now);
  } catch (error) {
    onUpdate?.({ error });
    return;
  }
  if (tracker._lastFrame !== seen) {
    onUpdate?.({ now, cost: performance.now() - started, body: tracker.body });
  }
  drawFigure();
}

// How many new pictures a second the camera delivers when nothing else is
// running. Zero means this web engine can't tell us.
async function cameraRate() {
  const video = tracker._video;
  if (!video.requestVideoFrameCallback) {
    await wait(1);
    return 0;
  }
  let first = null;
  let last = null;
  const count = (now, { presentedFrames }) => {
    last = { now, presentedFrames };
    first ??= last;
    if (tracker._video === video) video.requestVideoFrameCallback(count);
  };
  video.requestVideoFrameCallback(count);
  await wait(4);
  if (!last || last.now === first.now) return 0;
  return ((last.presentedFrames - first.presentedFrames) * 1000) / (last.now - first.now);
}
// Tracks you for a while. Only counts moments when you were in view, because
// looking for a missing person is a different job from following a found one.
function measure(label) {
  return new Promise((done, fail) => {
    let last = 0;
    let warm = 0;
    let time = 0;
    let count = 0;
    let cost = 0;
    let waiting = performance.now();
    const end = (result) => { onUpdate = null; done(result); };
    onUpdate = ({ error, now, cost: spent, body }) => {
      if (error) {
        onUpdate = null;
        fail(error);
        return;
      }
      if (!body) {
        last = 0;
        say('Stand about 2 metres back so the camera can see you');
        if (performance.now() - waiting > GIVE_UP * 1000) end(null);
        return;
      }
      waiting = performance.now();
      const gap = last ? (now - last) / 1000 : 0;
      last = now;
      if (!gap) return;
      if (warm < WARM_UP) {
        warm += gap;
        return;
      }
      time += gap;
      count += 1;
      cost += spent;
      $('number').textContent = Math.round(count / time);
      say(`${label}: keep moving, ${Math.max(0, Math.ceil(MEASURE - time))} seconds to go`);
      if (time >= MEASURE) end({ rate: count / time, cost: cost / count });
    };
  });
}

async function run() {
  tracker._landmarker = nobody; // open the camera on its own first
  tracker.onCameraLost = () => finish('The camera was unplugged', 'Plug it back in, then run it again.');
  try {
    await tracker.start();
  } catch (error) {
    cameraProblem(error);
    return;
  }
  $('view').append(tracker._video);
  requestAnimationFrame(frame);
  say('Checking the camera…');
  const camera = await cameraRate();

  const results = {};
  const details = [`Camera: ${tracker._video?.videoWidth} x ${tracker._video?.videoHeight}, ${camera ? camera.toFixed(0) : 'unknown'} pictures a second`];
  for (const [delegate, label] of Object.entries(WAYS)) {
    if (finished) return;
    window.Device?.remember([...details, `${label}: started`].join('\n'));
    say(`Loading the tracking (${label.toLowerCase()})…`);
    $('live').hidden = true;
    let landmarker = null;
    try {
      const files = await FilesetResolver.forVisionTasks('/wasm');
      landmarker = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      if (finished) return;
      $('number').textContent = '–';
      $('live').hidden = false;
      say('Loaded. Move around in front of the camera');
      tracker._landmarker = landmarker;
      const result = await measure(label);
      if (result) results[delegate] = result;
      details.push(result
        ? `${label}: ${result.rate.toFixed(1)} updates a second, ${result.cost.toFixed(0)} ms each`
        : `${label}: ran, but never found anyone`);
    } catch (error) {
      console.error(error);
      details.push(`${label}: failed (${String(error?.message ?? error).slice(0, 140)})`);
    } finally {
      tracker._landmarker = nobody;
      landmarker?.close();
    }
  }

  const best = Math.max(0, ...Object.values(results).map((r) => r.rate));
  // Tracking the same picture twice doesn't help, so the camera sets the limit.
  const useful = camera ? Math.min(best, camera) : best;
  const shown = `${useful.toFixed(0)} updates a second`;
  const couldDo = Math.max(0, ...Object.values(results).map((r) => 1000 / r.cost));
  if (!best) {
    finish('No speed measured', 'The tracking failed or never found you. Try more light, stand further back, and run it again.', details);
  } else if (camera && camera < 24 && best > camera * 0.85 && couldDo >= 25) {
    finish(shown, 'The camera is holding this back, not the TV. Turn on more lights and run it again.', details);
  } else if (best >= 25) {
    finish(shown, 'Fast enough. This TV should be able to run the game.', details);
  } else if (best >= 15) {
    finish(shown, 'Borderline. A version built directly for Android might be fast enough.', details);
  } else {
    finish(shown, 'Too slow for the game. Playing from the laptop by HDMI is the better way.', details);
  }
}

$('again').addEventListener('click', () => location.reload());
run().catch((error) => {
  console.error(error);
  finish('The test stopped', 'Run it again. If this keeps happening, send a photo of this screen.', [`Reason: ${error?.message ?? error}`]);
});
