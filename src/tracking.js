import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { downloadTracking, forgetDownloads, loaded } from './download.js';

// World units: y runs 0 (top of camera view) to 1 (bottom). x is centred on 0
// and mirrored, so moving to your left moves the figure to the screen's left.

const JOINTS = {
  shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16,
  hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28,
};
const VISIBLE = 0.5;
const UNSEEN = 50; // ms a camera takes to deliver a picture, when the browser can't tell

export class CameraError extends Error {
  constructor(kind, cause) {
    super(kind, { cause });
    this.kind = kind;
  }
}

// One Euro filter: steady when you stand still, quick when you move fast.
class Smoother {
  constructor(minCutoff = 2, beta = 6) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.value = null;
    this.speed = 0;
  }
  static alpha(cutoff, dt) {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }
  next(raw, dt) {
    if (this.value === null) {
      this.value = raw;
      return raw;
    }
    const speed = (raw - this.value) / dt;
    this.speed += Smoother.alpha(1.5, dt) * (speed - this.speed);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.speed);
    this.value += Smoother.alpha(cutoff, dt) * (raw - this.value);
    return this.value;
  }
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });

// Works at the top of a site or in a folder of one.
const served = (path) => new URL(path, document.baseURI).href;

let onProgress = () => {};

async function getFiles() {
  const paths = await FilesetResolver.forVisionTasks(served('wasm'));
  const urls = { engine: paths.wasmBinaryPath, model: served('models/pose_landmarker_lite.task') };
  return { paths, ...await downloadTracking(urls, () => onProgress()) };
}

async function createLandmarker({ paths, engine, model }) {
  const engineUrl = URL.createObjectURL(engine);
  const files = { ...paths, wasmBinaryPath: engineUrl };
  const options = (delegate) => ({
    baseOptions: { modelAssetBuffer: model, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  try {
    return await PoseLandmarker.createFromOptions(files, options('GPU'));
  } catch (gpuError) {
    console.warn('Graphics-card tracking unavailable, using the processor instead.', gpuError);
    return await PoseLandmarker.createFromOptions(files, options('CPU'));
  } finally {
    URL.revokeObjectURL(engineUrl);
  }
}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 640 }, height: { ideal: 360 },
        frameRate: { ideal: 30 }, facingMode: 'user',
      },
    });
  } catch (error) {
    if (error.name === 'NotAllowedError') throw new CameraError('blocked', error);
    if (error.name === 'NotFoundError') throw new CameraError('missing', error);
    if (error.name === 'NotReadableError') throw new CameraError('busy', error);
    throw new CameraError('unknown', error);
  }
}

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

async function reopenCamera() {
  for (let tries = 3; ; tries -= 1) {
    try {
      return await openCamera();
    } catch (error) {
      if (tries === 1) throw error;
      await pause(700);
    }
  }
}

export const tracker = {
  body: null,
  aspect: 16 / 9,
  rate: 0,
  cost: 0,
  delay: 80, // how many ms behind real life `body` is, on average
  onCameraLost: null,

  _video: null,
  _landmarker: null,
  _filters: new Map(),
  _marks: null, // what the model found in the latest picture
  _takenAt: 0, // when the camera took its newest picture
  _shows: 0, // and the one `body` comes from
  _fresh: false, // the camera has sent a picture we haven't looked at
  _lastFrame: -1,
  _lastTime: 0, // when we last looked at a picture
  _lastUpdate: 0,
  _waited: 0, // milliseconds spent watching without a new picture

  // `report` hears whether the camera is on and how much has loaded, from 0 to 1.
  async start(report = () => {}) {
    this.stop();
    let camera = false;
    onProgress = () => report({ camera, loaded: loaded() });
    // Download while the browser asks about the camera, to save time.
    const files = this._landmarker ? null : getFiles();
    files?.catch(() => {}); // dealt with below, once the camera is on
    onProgress();
    let track = await this._show(await openCamera());
    camera = true;
    onProgress();
    if (files) {
      try {
        this._landmarker = await this._prepare(await files);
        forgetDownloads();
      } catch (error) {
        this.stop();
        throw new CameraError('model', error);
      }
      // A camera can give up while the page is busy getting ready. Turn it back on.
      await pause(100);
      if (track.readyState === 'ended') {
        this.stop();
        track = await this._show(await reopenCamera());
      }
    }
    const video = this._video;
    track.addEventListener('ended', () => {
      if (this._video !== video) return;
      this.stop();
      this.onCameraLost?.();
    });
  },

  async _show(stream) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    this._video = video;
    try {
      await video.play();
    } catch (error) {
      this.stop();
      throw new CameraError('unknown', error);
    }
    this.aspect = video.videoWidth / video.videoHeight || 16 / 9;
    this._watch(video);
    return stream.getVideoTracks()[0];
  },

  // The first look at a picture can freeze the page for several seconds while the
  // graphics chip gets ready. Do it now, behind the loading bar.
  async _prepare(files) {
    const landmarker = await createLandmarker(files);
    const blank = document.createElement('canvas');
    blank.width = this._video.videoWidth || 640;
    blank.height = this._video.videoHeight || 360;
    blank.getContext('2d').fillRect(0, 0, blank.width, blank.height);
    await pause(60); // let the screen catch up first
    landmarker.detectForVideo(blank, 1);
    return landmarker;
  },

  stop() {
    this._video?.srcObject?.getTracks().forEach((track) => track.stop());
    this._video = null;
    this.body = null;
    this._marks = null;
    this._fresh = false;
    this._takenAt = 0;
    this._filters.clear();
    this._lastFrame = -1;
    this._lastTime = 0;
    this._lastUpdate = 0;
    this._waited = 0;
    this.rate = 0;
  },

  // Milliseconds since the camera last gave a new picture. Time spent in another
  // tab doesn't count, because no pictures arrive there.
  age() {
    return this._waited;
  },

  // Ask the browser to say when the camera sends a picture. The video's clock
  // can't be used for this: it keeps running between pictures, and even when the
  // camera has frozen.
  _watch(video) {
    if (!video.requestVideoFrameCallback) return;
    const seen = (now, { captureTime }) => {
      if (this._video !== video) return;
      this._fresh = true;
      const known = captureTime > now - 500 && captureTime <= now;
      this._takenAt = known ? captureTime : now - UNSEEN;
      video.requestVideoFrameCallback(seen);
    };
    video.requestVideoFrameCallback(seen);
  },

  _hasNewPicture(video) {
    if (video.requestVideoFrameCallback) {
      const fresh = this._fresh;
      this._fresh = false;
      return fresh;
    }
    // Older browsers: the clock is the best there is.
    const fresh = video.currentTime !== this._lastFrame;
    this._lastFrame = video.currentTime;
    return fresh;
  },

  // Call once per drawn frame. The slow part, finding your body, runs once per
  // camera picture. The smoothing runs every time, so you still move smoothly on
  // a screen that is faster than the camera.
  update(now) {
    const video = this._video;
    if (!video || !this._landmarker || video.readyState < 2) return;
    if (this._hasNewPicture(video)) this._look(video, now);
    else if (this._lastUpdate) this._waited += Math.min(200, now - this._lastUpdate);
    if (!this._lastTime) return;
    const dt = this._lastUpdate ? Math.min(0.2, Math.max(0.001, (now - this._lastUpdate) / 1000)) : 1 / 30;
    this._lastUpdate = now;
    this.body = this._toBody(this._marks, dt);
    this.delay += (Math.min(400, performance.now() - this._shows) - this.delay) * Math.min(1, dt * 2);
  },

  // A square picture of you as the camera sees you now. Unlike the game it isn't
  // mirrored, so writing on your shirt reads properly. Null when nobody is there.
  snap(size) {
    const [video, body] = [this._video, this.body];
    if (!video || !body || video.readyState < 2) return null;
    const [w, h] = [video.videoWidth, video.videoHeight];
    const unit = Math.max(Math.hypot(body.shR.x - body.shL.x, body.shR.y - body.shL.y), Math.hypot(body.chest.x - body.head.x, body.chest.y - body.head.y) / 0.7);
    const side = Math.min(w, h, h * Math.max(0.4, unit * 5.6));
    const within = (at, most) => Math.min(most - side, Math.max(0, at - side / 2));
    const left = within((0.5 - body.chest.x / this.aspect) * w, w);
    const top = within((body.head.y + unit * 1.6) * h, h);
    const c = document.createElement('canvas').getContext('2d');
    c.canvas.width = size;
    c.canvas.height = size;
    c.drawImage(video, left, top, side, side, 0, 0, size, size);
    return c.canvas;
  },

  _look(video, now) {
    if (this._lastTime) this.rate += 0.1 * (1000 / Math.max(1, now - this._lastTime) - this.rate);
    this._lastTime = now;
    this._waited = 0;
    this._shows = this._takenAt || now - UNSEEN;
    const before = performance.now();
    [this._marks] = this._landmarker.detectForVideo(video, now).landmarks;
    this.cost += 0.1 * (performance.now() - before - this.cost);
  },

  _toBody(marks, dt) {
    const tracked = marks && [0, 11, 12].every((i) => marks[i].visibility > VISIBLE);
    if (!tracked) {
      this._filters.clear();
      return null;
    }
    const smooth = (key, x, y, v) => {
      if (!this._filters.has(key)) this._filters.set(key, [new Smoother(), new Smoother()]);
      const [fx, fy] = this._filters.get(key);
      return { x: fx.next((0.5 - x) * this.aspect, dt), y: fy.next(y, dt), v };
    };
    const body = {};
    for (const [name, i] of Object.entries(JOINTS)) {
      body[name] = smooth(name, marks[i].x, marks[i].y, marks[i].visibility);
    }
    // Nose plus both ears sits closer to the middle of the head than the nose alone.
    body.head = smooth(
      'head',
      (marks[0].x + marks[7].x + marks[8].x) / 3,
      (marks[0].y + marks[7].y + marks[8].y) / 3,
      marks[0].visibility,
    );
    body.chest = mid(body.shL, body.shR);
    body.hips = mid(body.hipL, body.hipR);
    // The fist is a little past the wrist, in line with the forearm.
    for (const side of ['L', 'R']) {
      const el = body[`el${side}`];
      const wr = body[`wr${side}`];
      body[`hand${side}`] = { x: wr.x + (wr.x - el.x) * 0.3, y: wr.y + (wr.y - el.y) * 0.3, v: wr.v };
    }
    return body;
  },
};
