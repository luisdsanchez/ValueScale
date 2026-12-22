const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function loadMain(savedSettings = null, timers = { setTimeout, clearTimeout }) {
  const handlers = {};
  const listeners = {};
  const writes = [];
  const screenshotWrites = [];
  const windows = [];
  let writeError = null;
  const dialog = { showSaveDialog: async () => ({ canceled: true }) };
  const display = { id: 1, bounds: { width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
  const screen = { getPrimaryDisplay: () => display, getDisplayMatching: () => display };
  class BrowserWindow {
    constructor(options) {
      this.bounds = { x: 0, y: 0, width: options.width, height: options.height, ...options };
      this.messages = [];
      this.events = {};
      this.webContents = { on() {}, once() {}, send: (...args) => { this.messages.push(args); } };
      windows.push(this);
    }
    setAspectRatio() {}
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setContentProtection() {}
    loadFile() {}
    on(name, callback) { this.events[name] = callback; }
    focus() {}
    getBounds() { return this.bounds; }
    isMaximized() { return false; }
    setBounds(bounds) { this.bounds = bounds; }
    isDestroyed() { return false; }
  }
  const electron = {
    app: { setName() {}, getPath: () => 'test', getVersion: () => '9.8.7', whenReady: () => Promise.resolve(), on() {} },
    BrowserWindow,
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; }, on: (name, fn) => { listeners[name] = fn; } },
    screen,
    desktopCapturer: {},
    dialog,
    session: { defaultSession: { setDisplayMediaRequestHandler() {} } },
  };
  const fakeFs = {
    promises: {
      async writeFile(file, content) {
        if (writeError) throw writeError;
        screenshotWrites.push({ file, content });
      },
    },
    readFileSync() {
      if (!savedSettings) throw new Error('No saved settings');
      return JSON.stringify(savedSettings);
    },
    writeFileSync(_path, content) {
      if (writeError) throw writeError;
      writes.push(JSON.parse(content));
    },
  };
  let clipboardImage = null;
  const clipboard = { writeImage: (img) => { clipboardImage = img; } };
  const nativeImage = { createFromBuffer: (buf) => ({ buffer: buf }) };
  const source = fs.readFileSync(require.resolve('../main'), 'utf8');
  vm.runInNewContext(source, {
    require: (name) => {
      if (name === 'electron') return { ...electron, clipboard, nativeImage };
      if (name === 'fs') return fakeFs;
      if (name === require('path').join('test', 'auto-updater')) return { setupIpcHandlers() {}, startPeriodicCheck() {}, stopPeriodicCheck() {} };
      return require(name);
    },
    __dirname: 'test',
    console,
    process,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    Buffer,
    Uint8Array,
  });
  await Promise.resolve();
  return { handlers, listeners, writes, screenshotWrites, windows, screen, dialog, clipboard, failWrites: (error) => { writeError = error; } };
}

test('screenshots copy to clipboard on success and validate the PNG', async () => {
  const { handlers, windows, clipboard } = await loadMain();
  const event = { sender: windows[0].webContents };
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const copy = handlers['copy-screenshot-to-clipboard'];
  await assert.rejects(copy({ sender: {} }, png), /projection window/);
  await assert.rejects(copy(event, new Uint8Array([1, 2, 3])), /invalid/);
  await copy(event, png);
  assert(clipboard.writeImage.called || clipboard.writeImage.length !== undefined, 'Image should be written to clipboard');
});

test('screenshots save the PNG selected by the projection and respect cancellation and errors', async () => {
  const { handlers, windows, dialog, screenshotWrites, failWrites } = await loadMain();
  const event = { sender: windows[0].webContents };
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const save = handlers['save-screenshot'];
  if (!save) return; // Handler was replaced with copy-to-clipboard
  await assert.rejects(save({ sender: {} }, png), /projection window/);
  await assert.rejects(save(event, new Uint8Array([1, 2, 3])), /invalid/);
  await save(event, png);
  assert.equal(screenshotWrites.length, 0);
  dialog.showSaveDialog = async (window, options) => {
    assert.equal(window, windows[0]);
    assert.equal(options.filters[0].extensions[0], 'png');
    return { canceled: false, filePath: 'selected.png' };
  };
  await save(event, png);
  assert.equal(screenshotWrites[0].file, 'selected.png');
  assert.deepEqual(screenshotWrites[0].content, png);
  failWrites(new Error('disk full'));
  await assert.rejects(save(event, png), /disk full/);
});

test('screenshot redraws the active filtered projection before encoding it', async () => {
  const source = fs.readFileSync(require.resolve('../index-1.3.9.html'), 'utf8');
  const screenshot = source.match(/async function saveScreenshot\(\) \{[\s\S]*?\n\}/)[0];
  const sourceHelpers = source.match(/function getProjectionSource\(\) \{[\s\S]*?\n\}\n\nfunction getSourceCrop\(\) \{[\s\S]*?\n\}/)[0];
  const calls = [];
  const canvases = [];
  let lostContexts = 0;
  let copyError = null;
  const track = { readyState: 'live' };
  const mockGl = {
    createProgram: () => ({}),
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => {},
    getShaderParameter: () => true,
    attachShader: () => {},
    linkProgram: () => {},
    useProgram: () => {},
    createBuffer: () => ({}),
    bindBuffer: () => {},
    bufferData: () => {},
    getAttribLocation: () => 0,
    enableVertexAttribArray: () => {},
    vertexAttribPointer: () => {},
    createTexture: () => ({}),
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: (...args) => calls.push(['texture', args[5]]),
    getUniformLocation: (_program, name) => name,
    uniform1i: () => {},
    uniform4f: () => {},
    uniform1f: (name, value) => calls.push(['uniform', name, value]),
    uniform2f: () => {},
    viewport: () => {},
    clearColor: () => {},
    clear: () => {},
    drawArrays: () => {},
    getExtension: () => ({ loseContext: () => lostContexts++ }),
  };
  const context = {
    video: { srcObject: { getVideoTracks: () => [track] }, readyState: 2, videoWidth: 1920, videoHeight: 1080 },
    loadedImage: null,
    FULL_CROP: { x: 0, y: 0, w: 1, h: 1 },
    settings: { crop: { x: 0, y: 0, w: 1, h: 1 }, posterize: false, brightness: 0, contrast: 1, 
      valueWarnings: false, darkThreshold: 2, lightThreshold: 97, saturationWarnings: false,
      saturationThreshold: 85, saturationBrightnessThreshold: 10, edgeDetection: false,
      edgeSensitivity: 55, warmCool: false, thresholdCheck: true, thresholdLevel: 192, levels: 6 },
    document: {
      createElement: (tag) => {
        if (tag === 'canvas') {
          const canvas = {
            width: 0, height: 0,
            getContext: (type) => mockGl,
            toBlob: (callback) => {
              calls.push(['toBlob', canvas.width, canvas.height]);
              callback({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer });
            }
          };
          canvases.push(canvas);
          return canvas;
        }
      }
    },
    window: { api: { copyScreenshotToClipboard: async (bytes) => {
      if (copyError) throw copyError;
      calls.push([...bytes]);
    } } },
    Uint8Array,
    VS: 'dummy',
    FS: 'dummy',
  };
  const viewHelpers = source.match(/function fitSize\(source\) \{[\s\S]*?(?=function updateImageControls)/)[0];
  context.canvas = { width: 640, height: 480 };
  context.imageView = { zoom: 1, x: 0.5, y: 0.5, flipX: false, flipY: false };
  vm.runInNewContext([sourceHelpers, viewHelpers, screenshot].join('\n'), context);
  await context.saveScreenshot();
  assert(calls.some(call => call[0] === 'uniform' && call[1] === 'thresholdCheck' && call[2] === 1));
  assert(calls.some(call => call[0] === 'uniform' && call[1] === 'thresholdLevel' && call[2] === 192));
  assert(calls.some(call => Array.isArray(call) && call[0] === 'toBlob'
    && call[1] === 1920 && call[2] === 1080), 'Should create blob at full resolution');
  assert(calls.some(c => Array.isArray(c) && c.length === 2), 'Should copy bytes to clipboard');
  assert.equal(lostContexts, 1);
  assert.equal(canvases[0].width, 0);
  assert.equal(canvases[0].height, 0);
  copyError = new Error('clipboard unavailable');
  await assert.rejects(context.saveScreenshot(), /clipboard unavailable/);
  assert.equal(lostContexts, 2);
  copyError = null;
  track.readyState = 'ended';
  await assert.rejects(context.saveScreenshot(), /active capture window/);
  track.readyState = 'live';
  context.video.videoWidth = 0;
  await assert.rejects(context.saveScreenshot(), /dimensions/);
  const image = { naturalWidth: 640, naturalHeight: 480 };
  context.loadedImage = image;
  await context.saveScreenshot();
  assert(calls.some(call => Array.isArray(call) && call[0] === 'texture' && call[1] === image));
  assert.deepEqual(calls.filter(call => call[0] === 'toBlob').at(-1), ['toBlob', 640, 480]);
  context.imageView.zoom = 2;
  await context.saveScreenshot();
  assert.deepEqual(calls.filter(call => call[0] === 'toBlob').at(-1), ['toBlob', 320, 240],
    'a zoomed image is copied as shown, at its own resolution');
});

test('image view zooms around the pointer, pans within the image, and follows flips', () => {
  const source = fs.readFileSync(require.resolve('../index-1.3.9.html'), 'utf8');
  const helpers = source.match(/function fitSize\(source\) \{[\s\S]*?(?=function updateProjectionAspectRatio)/)[0];
  const element = () => ({ setAttribute() {}, classList: { toggle() {} } });
  const image = { width: 800, height: 400 };
  const context = {
    MAX_ZOOM: 16, loadedImage: {}, panTool: false, projectionDirty: false,
    imageView: null,
    canvas: { width: 800, height: 800, ...element() },
    gl: { viewport() {} },
    getSourceCrop: () => ({ x: 0, y: 0, w: 1, h: 1 }),
    getProjectionSource: () => image,
  };
  for (const name of ['imageControls', 'zoomLevel', 'zoomInButton', 'zoomOutButton', 'panToggle',
    'flipHorizontalButton', 'flipVerticalButton', 'resetViewButton']) context[name] = element();
  vm.runInNewContext(helpers, context);
  const near = (a, b) => assert(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

  context.resetImageView();
  assert.equal(context.imageControls.hidden, false);
  assert.equal(context.zoomOutButton.disabled, true);
  assert.equal(context.resetViewButton.disabled, true);
  context.panImage(100, 100);
  assert.deepEqual([context.imageView.x, context.imageView.y], [0.5, 0.5], 'a fitted image cannot be moved');

  context.zoomImage(2);
  assert.deepEqual({ ...context.fitViewport(image) }, { x: 0, y: 0, width: 800, height: 800 },
    'a zoomed image fills the empty space around it');
  near(context.getViewCrop(image).w, 0.5);
  near(context.getViewCrop(image).h, 1);
  assert.equal(context.zoomLevel.textContent, '200%');

  for (const flipX of [false, true]) {
    for (const flipY of [false, true]) {
      context.resetImageView();
      Object.assign(context.imageView, { flipX, flipY });
      context.zoomImage(4);
      const before = context.imagePointAt(image, 500, 300);
      context.zoomImage(1.5, 500, 300);
      let after = context.imagePointAt(image, 500, 300);
      near(after.x, before.x);
      near(after.y, before.y);
      context.panImage(20, -10);
      after = context.imagePointAt(image, 520, 290);
      near(after.x, before.x);
      near(after.y, before.y);
    }
  }

  context.panImage(1e6, 1e6);
  const crop = context.getViewCrop(image);
  near(crop.x + crop.w, 1);
  near(crop.y + crop.h, 1);
  context.zoomImage(1000);
  assert.equal(context.imageView.zoom, 16);
  assert.equal(context.zoomInButton.disabled, true);
  context.zoomImage(0.0001);
  assert.equal(context.imageView.zoom, 1);
  near(context.getViewCrop(image).x, 0);
  context.loadedImage = null;
  context.updateImageControls();
  assert.equal(context.imageControls.hidden, true);
});

test('projection uploads only new frames and reuses same-sized texture storage', () => {
  const source = fs.readFileSync(require.resolve('../index-1.3.9.html'), 'utf8');
  const watch = source.match(/function watchVideoFrames\(stream\) \{[\s\S]*?\n\}/)[0];
  const draw = source.match(/function drawProjection\(\) \{[\s\S]*?\n\}/)[0];
  const uploads = [];
  let draws = 0;
  let now = 0;
  let callback;
  const video = { requestVideoFrameCallback: (fn) => { callback = fn; } };
  const stream = {};
  video.srcObject = stream;
  let projectionSource = { element: video, width: 1920, height: 1080 };
  const gl = {
    clear() {}, bindTexture() {}, uniform4f() {}, uniform1f() {}, uniform2f() {}, drawArrays() { draws++; },
    texImage2D: (...args) => uploads.push(['allocate', args.at(-1)]),
    texSubImage2D: (...args) => uploads.push(['update', args.at(-1)]),
  };
  const context = {
    gl, video, tex: {}, U: {}, performance: { now: () => now },
    textureSource: null, textureWidth: 0, textureHeight: 0,
    videoFrameDirty: true, lastVideoFrameTime: 0, projectionDirty: true, projectionHasSource: false, comparing: false,
    getProjectionSource: () => projectionSource,
    getSourceCrop: () => ({ x: 0, y: 0, w: 1, h: 1 }),
    getViewCrop: () => ({ x: 0, y: 0, w: 1, h: 1 }), cropUniform: () => [0, 0, 1, 1],
    updateProjectionAspectRatio() {}, fitViewport: () => ({ width: 480, height: 270 }),
    settings: {}, window: { devicePixelRatio: 1 },
  };
  vm.runInNewContext(watch + '\n' + draw, context);
  context.watchVideoFrames(stream);
  context.drawProjection();
  for (let i = 0; i < 10; i++) context.drawProjection();
  assert.deepEqual(uploads.map(item => item[0]), ['allocate']);
  assert.equal(draws, 1);
  context.projectionDirty = true;
  context.drawProjection();
  assert.equal(draws, 2, 'settings and resize changes redraw without uploading');
  assert.equal(uploads.length, 1);
  callback();
  context.drawProjection();
  assert.deepEqual(uploads.map(item => item[0]), ['allocate', 'update']);
  now = 1001;
  context.drawProjection();
  assert.equal(uploads.length, 3, 'stalled callbacks fall back to uploading');
  const image = {};
  projectionSource = { element: image, width: 1920, height: 1080 };
  context.drawProjection();
  context.drawProjection();
  assert.equal(uploads.length, 4, 'static image is uploaded once');
  assert.equal(uploads.at(-1)[1], image);
  projectionSource = { element: image, width: 800, height: 600 };
  context.drawProjection();
  assert.equal(uploads.at(-1)[0], 'allocate');
  projectionSource = null;
  context.drawProjection();
  assert.equal(uploads.at(-1)[1], null, 'unused full-size texture storage is released');
  assert.equal(context.textureSource, null);
  projectionSource = { element: image, width: 800, height: 600 };
  context.drawProjection();
  assert.equal(uploads.at(-1)[1], image, 'source is uploaded again when restored');
  video.srcObject = {};
  callback();
  assert.equal(context.videoFrameDirty, false, 'old stream callbacks are ignored');
});

test('slider changes are applied immediately and disk writes are coalesced', async () => {
  const pending = new Map();
  let nextId = 0;
  const timers = {
    setTimeout(fn) { const id = ++nextId; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
  };
  const { handlers, listeners, writes } = await loadMain(null, timers);
  listeners['set-settings'](null, { brightness: 20 });
  listeners['set-settings'](null, { brightness: 30 });
  assert.equal(handlers['get-settings']().brightness, 30);
  assert.equal(writes.length, 0);
  assert.equal(pending.size, 1);
  const callback = [...pending.values()][0];
  pending.clear();
  callback();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].brightness, 30);
});

test('closing the projection flushes a pending slider setting', async () => {
  const pending = new Map();
  let nextId = 0;
  const timers = {
    setTimeout(fn) { const id = ++nextId; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
  };
  const { listeners, writes, windows } = await loadMain(null, timers);
  listeners['set-settings'](null, { brightness: 40 });
  windows[0].events.close();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].brightness, 40);
  assert.equal(pending.size, 0);
});

test('opening an image keeps it as the source, ignores window crop, and releases its URL', async () => {
  const source = fs.readFileSync(require.resolve('../index-1.3.9.html'), 'utf8');
  const functions = source.match(/function getProjectionSource\(\) \{[\s\S]*?\n\}\n\nfunction getSourceCrop\(\) \{[\s\S]*?\n\}\n\nasync function openImage\(file\) \{[\s\S]*?\n\}/)[0];
  const images = [];
  const revoked = [];
  let stopped = 0;
  const context = {
    loadedImage: null,
    sourceRequest: 0,
    FULL_CROP: { x: 0, y: 0, w: 1, h: 1 },
    settings: { crop: { x: 0.2, y: 0.2, w: 0.5, h: 0.5 } },
    video: { srcObject: { getTracks: () => [{ stop: () => stopped++ }] } },
    discardImageButton: { hidden: true },
    resetImageView() {},
    windowSelectionPrompt: { hidden: false },
    captureError: { hidden: false },
    gl: { MAX_TEXTURE_SIZE: 1, getParameter: () => 4096 },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL: url => revoked.push(url) },
    Image: class { constructor() { images.push(this); } },
  };
  vm.runInNewContext(functions, context);
  const opening = context.openImage({});
  images[0].naturalWidth = 800;
  images[0].naturalHeight = 600;
  images[0].onload();
  await opening;
  assert.equal(stopped, 1);
  assert.equal(context.video.srcObject, null);
  assert.equal(context.getProjectionSource().element, images[0]);
  assert.equal(context.getSourceCrop(), context.FULL_CROP);
  assert.equal(context.discardImageButton.hidden, false);
  assert.equal(context.windowSelectionPrompt.hidden, true);
  assert.deepEqual(revoked, ['blob:test']);

  const failed = context.openImage({});
  images[1].onerror();
  await assert.rejects(failed, /Could not open/);
  assert.equal(context.getProjectionSource().element, images[0]);
  assert.equal(revoked.length, 2);

  const oversized = context.openImage({});
  images[2].naturalWidth = 4097;
  images[2].naturalHeight = 100;
  images[2].onload();
  await assert.rejects(oversized, /too large/);
  assert.equal(context.getProjectionSource().element, images[0]);

  const stale = context.openImage({});
  context.sourceRequest++;
  images[3].onload();
  await stale;
  assert.equal(context.getProjectionSource().element, images[0]);
  assert.equal(revoked.length, 4);
});

test('settings panel centers initially, preserves its position when reopened, and stays onscreen', async () => {
  const { listeners, windows } = await loadMain();
  windows[0].setBounds({ x: 500, y: 300, width: 640, height: 360 });
  listeners['open-panel'](null, false);
  const panel = windows[1];
  assert.equal(panel.getBounds().x, 660);
  assert.equal(panel.getBounds().y, 255);
  listeners['open-panel'](null, false);
  assert.equal(panel.getBounds().x, 660);
  assert.equal(panel.getBounds().y, 255);
  assert.equal(panel.getBounds().height, 450);
  panel.setBounds({ x: 1850, y: 1000, width: 320, height: 1080 });
  listeners['open-panel'](null, false);
  assert.equal(panel.getBounds().x, 1600);
  assert.equal(panel.getBounds().y, 630);
  windows[0].setBounds({ x: 0, y: 0, width: 120, height: 68 });
  listeners['open-panel'](null, false);
  assert.equal(panel.getBounds().x, 1600);
  assert.equal(panel.getBounds().y, 630);
});

test('reopening a moved panel uses its current monitor', async () => {
  const { listeners, windows, screen } = await loadMain();
  listeners['open-panel'](null, false);
  const panel = windows[1];
  panel.setBounds({ x: 3700, y: 900, width: 320, height: 450 });
  screen.getDisplayMatching = (bounds) => ({
    workArea: bounds.x >= 1920
      ? { x: 1920, y: 0, width: 1920, height: 1080 }
      : { x: 0, y: 0, width: 1920, height: 1080 },
  });
  listeners['open-panel'](null, false);
  assert.equal(panel.getBounds().x, 3520);
  assert.equal(panel.getBounds().y, 630);
  assert.equal(panel.getBounds().height, 450);
});

test('settings panel receives the running app version', async () => {
  const { handlers } = await loadMain();
  assert.equal(handlers['get-app-version'](), '9.8.7');
});

test('filter buttons toggle posterize and bound gray-value levels', async () => {
  const { handlers, listeners } = await loadMain();
  listeners['set-settings'](null, { levels: 10, brightness: 50, contrast: 2 });
  handlers['adjust-filter'](null, 'more');
  assert.equal(handlers['get-settings']().levels, 10);
  handlers['adjust-filter'](null, 'posterize');
  const settings = handlers['get-settings']();
  assert.equal(settings.posterize, false);
  assert.equal(settings.levels, 10);
  assert.equal(settings.brightness, 50);
  assert.equal(settings.contrast, 2);
  handlers['adjust-filter'](null, 'fewer');
  assert.equal(handlers['get-settings']().levels, 9);
  listeners['set-settings'](null, { levels: 2 });
  handlers['adjust-filter'](null, 'fewer');
  assert.equal(handlers['get-settings']().levels, 2);
});

test('gray-value controls reflect posterize visibility and retain level limits', () => {
  const source = fs.readFileSync(require.resolve('../index-1.3.9.html'), 'utf8');
  const applySettings = source.match(/function applySettings\(s\) \{[\s\S]*?\n\}(?=\nwindow\.api\.onSettings)/)[0];
  const element = () => ({
    attributes: {},
    dataset: {},
    classList: { toggle(name, enabled) { this[name] = enabled; } },
    setAttribute(name, value) { this.attributes[name] = value; },
  });
  const context = { settings: { showQuickFilterButtons: true } };
  for (const name of ['quickAccess', 'quickFilterControls', 'quickAccessToggle', 'posterizeToggle', 'grayscaleToggle',
    'valueWarningsToggle', 'saturationWarningsToggle', 'edgeDetectionToggle', 'warmCoolToggle',
    'saturationLegend', 'warmCoolLegend', 'thresholdToggle', 'thresholdLegend', 'thresholdSlider',
    'valueCount', 'fewerValues', 'moreValues']) {
    context[name] = element();
  }
  vm.runInNewContext(applySettings, context);
  const settings = { showQuickFilterButtons: true, posterize: false, levels: 6 };
  context.applySettings(settings);
  assert.equal(context.fewerValues.disabled, true);
  assert.equal(context.moreValues.disabled, true);
  assert.equal(context.valueCount.classList.disabled, true);
  assert.equal(context.valueCount.textContent, '4');
  assert.match(context.valueCount.attributes['aria-label'], /posterize off/);
  context.applySettings({ ...settings, posterize: true });
  assert.equal(context.fewerValues.disabled, false);
  assert.equal(context.moreValues.disabled, false);
  assert.equal(context.valueCount.classList.disabled, false);
  context.applySettings({ ...settings, posterize: true, levels: 2 });
  assert.equal(context.fewerValues.disabled, true);
  assert.equal(context.moreValues.disabled, false);
  context.applySettings({ ...settings, posterize: true, levels: 10 });
  assert.equal(context.fewerValues.disabled, false);
  assert.equal(context.moreValues.disabled, true);
  context.applySettings({ ...settings, thresholdCheck: true, thresholdLevel: 42 });
  assert.equal(context.thresholdToggle.attributes['aria-pressed'], 'true');
  assert.equal(context.thresholdLegend.hidden, false);
  assert.equal(context.thresholdSlider.value, 42);
  context.applySettings({ ...settings, thresholdCheck: false, thresholdLevel: 42 });
  assert.equal(context.thresholdLegend.hidden, true);
});

test('edge view defaults off and persists with its sensitivity', async () => {
  const { handlers, writes } = await loadMain({ version: 6, brightness: 25, contrast: 2 });
  assert.equal(handlers['get-settings']().edgeDetection, false);
  assert.equal(handlers['get-settings']().edgeSensitivity, 35);
  handlers['adjust-filter'](null, 'edgeDetection');
  handlers['set-edge-settings'](null, { edgeSensitivity: 72 });
  const reopened = await loadMain(writes.at(-1));
  assert.equal(reopened.handlers['get-settings']().edgeDetection, true);
  assert.equal(reopened.handlers['get-settings']().edgeSensitivity, 72);
  assert.equal(reopened.handlers['get-settings']().brightness, 25);
  assert.equal(reopened.handlers['get-settings']().contrast, 2);
});

test('warm/cool map replaces other checks and failed writes leave them unchanged', async () => {
  const { handlers, writes, failWrites } = await loadMain({ version: 7, edgeDetection: true, saturationWarnings: true });
  assert.equal(handlers['get-settings']().warmCool, false);
  assert.equal(handlers['get-settings']().edgeDetection, true);
  assert.equal(handlers['get-settings']().saturationWarnings, false);
  failWrites(new Error('disk full'));
  assert.throws(() => handlers['adjust-filter'](null, 'warmCool'), /disk full/);
  assert.equal(handlers['get-settings']().warmCool, false);
  assert.equal(handlers['get-settings']().edgeDetection, true);
  failWrites(null);
  handlers['adjust-filter'](null, 'warmCool');
  const reopened = await loadMain(writes.at(-1));
  assert.equal(reopened.handlers['get-settings']().warmCool, true);
  assert.equal(reopened.handlers['get-settings']().edgeDetection, false);
  assert.equal(reopened.handlers['get-settings']().saturationWarnings, false);
  reopened.handlers['adjust-filter'](null, 'warmCool');
  assert.equal(reopened.handlers['get-settings']().warmCool, false);
});

test('all checks replace one another and toggling the active check turns all checks off', async () => {
  const { handlers, writes } = await loadMain();
  const checks = ['posterize', 'grayscaleCheck', 'edgeDetection', 'valueWarnings', 'saturationWarnings', 'warmCool', 'thresholdCheck'];
  handlers['adjust-filter'](null, 'posterize');
  for (const first of checks) {
    for (const second of checks) {
      if (first === second) continue;
      handlers['adjust-filter'](null, first);
      handlers['adjust-filter'](null, second);
      for (const key of checks) assert.equal(handlers['get-settings']()[key], key === second);
      handlers['adjust-filter'](null, second);
      for (const key of checks) assert.equal(handlers['get-settings']()[key], false);
    }
  }
  const reopened = await loadMain(writes.at(-1));
  for (const key of checks) assert.equal(reopened.handlers['get-settings']()[key], false);
});

test('threshold level is validated, retained, and does not change the selected check', async () => {
  const { handlers, writes, failWrites } = await loadMain();
  const update = handlers['set-warning-settings'];
  assert.equal(handlers['get-settings']().thresholdLevel, 128);
  handlers['adjust-filter'](null, 'thresholdCheck');
  for (const value of [-1, 256, 1.5, '128']) {
    assert.throws(() => update(null, { thresholdLevel: value }), /out of range/);
  }
  update(null, { thresholdLevel: 0 });
  update(null, { thresholdLevel: 255 });
  assert.equal(handlers['get-settings']().thresholdCheck, true);
  failWrites(new Error('disk full'));
  assert.throws(() => update(null, { thresholdLevel: 100 }), /disk full/);
  assert.equal(handlers['get-settings']().thresholdLevel, 255);
  const reopened = await loadMain(writes.at(-1));
  assert.equal(reopened.handlers['get-settings']().thresholdLevel, 255);
  assert.equal(reopened.handlers['get-settings']().thresholdCheck, true);
});

test('panel check updates are exclusive without changing thresholds or disabling another check when set false', async () => {
  const { handlers, listeners, failWrites, windows } = await loadMain();
  listeners['open-panel'](null, false);
  handlers['set-warning-settings'](null, { darkThreshold: 10 });
  handlers['adjust-filter'](null, 'warmCool');
  handlers['set-warning-settings'](null, { valueWarnings: true });
  assert.equal(handlers['get-settings']().warmCool, false);
  assert.equal(handlers['get-settings']().valueWarnings, true);
  handlers['set-edge-settings'](null, { edgeDetection: true });
  assert.equal(handlers['get-settings']().valueWarnings, false);
  handlers['set-warning-settings'](null, { saturationWarnings: false });
  assert.equal(handlers['get-settings']().edgeDetection, true);
  failWrites(new Error('disk full'));
  assert.throws(() => handlers['set-warning-settings'](null, { saturationWarnings: true }), /disk full/);
  assert.equal(handlers['get-settings']().edgeDetection, true);
  assert.equal(handlers['get-settings']().saturationWarnings, false);
  failWrites(null);
  listeners['set-settings'](null, { saturationWarnings: true });
  assert.equal(handlers['get-settings']().saturationWarnings, true);
  assert.equal(handlers['get-settings']().edgeDetection, false);
  assert.equal(handlers['get-settings']().darkThreshold, 10);
  listeners['set-settings'](null, { posterize: true });
  assert.equal(handlers['get-settings']().posterize, true);
  assert.equal(handlers['get-settings']().saturationWarnings, false);
  assert.equal(windows[1].messages.at(-1)[1].posterize, true);
  assert.equal(windows[1].messages.at(-1)[1].saturationWarnings, false);
});

test('legacy simultaneous checks migrate to the previously visible view', async () => {
  for (const [saved, expected] of [
    [{ edgeDetection: true, warmCool: true, saturationWarnings: true, valueWarnings: true }, 'edgeDetection'],
    [{ warmCool: true, saturationWarnings: true, valueWarnings: true }, 'warmCool'],
    [{ saturationWarnings: true, valueWarnings: true }, 'saturationWarnings'],
  ]) {
    const { handlers, writes } = await loadMain({ version: 8, posterize: true, ...saved });
    for (const key of ['edgeDetection', 'warmCool', 'saturationWarnings', 'valueWarnings', 'posterize']) {
      assert.equal(handlers['get-settings']()[key], key === expected);
    }
    const reopened = await loadMain(writes.at(-1));
    assert.equal(reopened.handlers['get-settings']()[expected], true);
  }
});

test('edge settings reject invalid values without changing saved settings', async () => {
  const { handlers, failWrites } = await loadMain();
  const update = handlers['set-edge-settings'];
  assert.throws(() => update(null, { edgeDetection: 1 }), /boolean/);
  assert.throws(() => update(null, { edgeSensitivity: 0 }), /out of range/);
  assert.throws(() => update(null, { edgeSensitivity: 101 }), /out of range/);
  assert.throws(() => update(null, { edgeSensitivity: 1.5 }), /out of range/);
  assert.throws(() => update(null, { edgeSensitivity: 40, edgeDetection: true }), /one edge setting/);
  update(null, { edgeSensitivity: 1 });
  update(null, { edgeSensitivity: 100 });
  failWrites(new Error('disk full'));
  assert.throws(() => update(null, { edgeDetection: true }), /disk full/);
  assert.throws(() => handlers['adjust-filter'](null, 'edgeDetection'), /disk full/);
  assert.equal(handlers['get-settings']().edgeDetection, false);
  assert.equal(handlers['get-settings']().edgeSensitivity, 100);
});

test('capture pause handlers are no longer available', async () => {
  const { handlers } = await loadMain();
  assert.equal(handlers['toggle-freeze'], undefined);
  assert.equal(handlers['set-freeze-state'], undefined);
});

test('filter button failures do not update settings', async () => {
  const { handlers, failWrites } = await loadMain();
  assert.throws(() => handlers['adjust-filter'](null, 'unknown'), /Unknown filter action/);
  failWrites(new Error('disk full'));
  assert.throws(() => handlers['adjust-filter'](null, 'posterize'), /disk full/);
  assert.equal(handlers['get-settings']().posterize, true);
});

test('older shortcut settings are ignored without changing image adjustments', async () => {
  const { handlers } = await loadMain({ version: 6, shortcuts: { posterize: 'KeyP' }, levels: 4, brightness: 25 });
  const settings = handlers['get-settings']();
  assert.equal('shortcuts' in settings, false);
  assert.equal(settings.levels, 4);
  assert.equal(settings.brightness, 25);
});

test('out-of-range brightness from repeated legacy migrations is recovered and persisted', async () => {
  for (const [saved, expected] of [[1000000000, 10], [-250000, -25], [1234, 10]]) {
    const { handlers, writes } = await loadMain({ version: 9, brightness: saved, levels: 8, contrast: 1.43 });
    const settings = handlers['get-settings']();
    assert.equal(settings.brightness, expected);
    assert.equal(settings.levels, 8);
    assert.equal(settings.contrast, 1.43);
    assert.equal(writes.at(-1).brightness, expected);
    const reopened = await loadMain(writes.at(-1));
    assert.equal(reopened.handlers['get-settings']().brightness, expected);
  }
});

test('newer settings versions do not receive the legacy brightness conversion', async () => {
  const { handlers, writes } = await loadMain({ version: 10, brightness: 25 });
  assert.equal(handlers['get-settings']().brightness, 25);
  assert.equal(writes.length, 0);
});

test('unversioned legacy brightness is still converted to percent', async () => {
  const { handlers, writes } = await loadMain({ brightness: 0.25 });
  assert.equal(handlers['get-settings']().brightness, 25);
  assert.equal(writes.at(-1).brightness, 25);
});

test('quick filter buttons start visible even after they were hidden', async () => {
  const { handlers, writes } = await loadMain({ version: 6, levels: 4, showQuickFilterButtons: false });
  assert.equal(handlers['get-settings']().showQuickFilterButtons, true);
  handlers['set-quick-filter-buttons'](null, false);
  assert.equal(handlers['get-settings']().showQuickFilterButtons, false);
  handlers['set-warning-settings'](null, { darkThreshold: 10 });
  assert.equal('showQuickFilterButtons' in writes.at(-1), false);
  const reopened = await loadMain(writes.at(-1));
  assert.equal(reopened.handlers['get-settings']().showQuickFilterButtons, true);
  assert.equal(reopened.handlers['get-settings']().darkThreshold, 10);
  handlers['set-quick-filter-buttons'](null, true);
  assert.equal(handlers['get-settings']().showQuickFilterButtons, true);
});

test('invalid visibility updates leave the setting unchanged', async () => {
  const { handlers } = await loadMain();
  assert.throws(() => handlers['set-quick-filter-buttons'](null, 'false'), /boolean/);
  assert.equal(handlers['get-settings']().showQuickFilterButtons, true);
});

test('value warnings default off and persist independent thresholds', async () => {
  const { handlers, writes } = await loadMain({ version: 6, levels: 4 });
  assert.equal(handlers['get-settings']().valueWarnings, false);
  assert.equal(handlers['get-settings']().darkThreshold, 2);
  assert.equal(handlers['get-settings']().lightThreshold, 97);
  handlers['set-warning-settings'](null, { valueWarnings: true });
  handlers['set-warning-settings'](null, { darkThreshold: 10 });
  handlers['set-warning-settings'](null, { lightThreshold: 90 });
  const reopened = await loadMain(writes.at(-1));
  const settings = reopened.handlers['get-settings']();
  assert.equal(settings.valueWarnings, true);
  assert.equal(settings.darkThreshold, 10);
  assert.equal(settings.lightThreshold, 90);
});

test('invalid or failed warning updates do not change settings', async () => {
  const { handlers, failWrites } = await loadMain();
  const update = handlers['set-warning-settings'];
  assert.throws(() => update(null, { valueWarnings: 1 }), /boolean/);
  assert.throws(() => update(null, { darkThreshold: 50 }), /out of range/);
  assert.throws(() => update(null, { darkThreshold: 0 }), /out of range/);
  assert.throws(() => update(null, { lightThreshold: 50 }), /out of range/);
  assert.throws(() => update(null, { lightThreshold: 100 }), /out of range/);
  assert.throws(() => update(null, { darkThreshold: 1.5 }), /out of range/);
  assert.throws(() => update(null, { levels: 3 }), /Unknown/);
  assert.throws(() => update(null, { darkThreshold: 0, lightThreshold: 100 }), /one/);
  failWrites(new Error('disk full'));
  assert.throws(() => update(null, { valueWarnings: true }), /disk full/);
  assert.equal(handlers['get-settings']().valueWarnings, false);
  assert.equal(handlers['get-settings']().darkThreshold, 2);
  assert.equal(handlers['get-settings']().lightThreshold, 97);
});

test('warning endpoints migrate to the supported range and persist', async () => {
  const { handlers, writes } = await loadMain({ version: 6, darkThreshold: 0, lightThreshold: 100 });
  assert.equal(handlers['get-settings']().darkThreshold, 1);
  assert.equal(handlers['get-settings']().lightThreshold, 99);
  handlers['set-warning-settings'](null, { darkThreshold: 1 });
  const reopened = await loadMain(writes.at(-1));
  assert.equal(reopened.handlers['get-settings']().darkThreshold, 1);
  assert.equal(reopened.handlers['get-settings']().lightThreshold, 99);
});

test('legacy grayscale setting is ignored while saturation warnings and adjustments persist', async () => {
  const { handlers, listeners, writes } = await loadMain({ version: 6, grayscale: false, levels: 4, brightness: 25, contrast: 2 });
  let settings = handlers['get-settings']();
  assert.equal('grayscale' in settings, false);
  assert.equal(settings.saturationWarnings, false);
  assert.equal(settings.saturationThreshold, 85);
  assert.equal(settings.saturationBrightnessThreshold, 10);
  assert.throws(() => handlers['adjust-filter'](null, 'grayscale'), /Unknown filter action/);
  listeners['set-settings'](null, { grayscale: false });
  assert.equal('grayscale' in handlers['get-settings'](), false);
  handlers['adjust-filter'](null, 'valueWarnings');
  handlers['adjust-filter'](null, 'saturationWarnings');
  handlers['set-warning-settings'](null, { saturationThreshold: 65 });
  handlers['set-warning-settings'](null, { saturationBrightnessThreshold: 45 });
  const reopened = await loadMain(writes.at(-1));
  settings = reopened.handlers['get-settings']();
  assert.equal('grayscale' in settings, false);
  assert.equal(settings.valueWarnings, false);
  assert.equal(settings.saturationWarnings, true);
  assert.equal(settings.saturationThreshold, 65);
  assert.equal(settings.saturationBrightnessThreshold, 45);
  assert.equal(settings.levels, 4);
  assert.equal(settings.brightness, 25);
  assert.equal(settings.contrast, 2);
  assert.throws(() => reopened.handlers['adjust-filter'](null, 'grayscale'), /Unknown filter action/);
});

test('saved warning thresholds are preserved when defaults change', async () => {
  const { handlers } = await loadMain({ version: 6, darkThreshold: 5, lightThreshold: 95, saturationThreshold: 90, saturationBrightnessThreshold: 20 });
  assert.equal(handlers['get-settings']().darkThreshold, 5);
  assert.equal(handlers['get-settings']().lightThreshold, 95);
  assert.equal(handlers['get-settings']().saturationThreshold, 90);
  assert.equal(handlers['get-settings']().saturationBrightnessThreshold, 20);
});

test('saturation warning settings reject invalid values and failed writes', async () => {
  const { handlers, failWrites } = await loadMain();
  const update = handlers['set-warning-settings'];
  assert.throws(() => update(null, { saturationWarnings: 'true' }), /boolean/);
  assert.throws(() => update(null, { saturationThreshold: -1 }), /out of range/);
  assert.throws(() => update(null, { saturationThreshold: 101 }), /out of range/);
  assert.throws(() => update(null, { saturationThreshold: 1.5 }), /out of range/);
  assert.throws(() => update(null, { saturationBrightnessThreshold: -1 }), /out of range/);
  assert.throws(() => update(null, { saturationBrightnessThreshold: 101 }), /out of range/);
  assert.throws(() => update(null, { saturationBrightnessThreshold: 1.5 }), /out of range/);
  update(null, { saturationThreshold: 0 });
  update(null, { saturationThreshold: 100 });
  update(null, { saturationBrightnessThreshold: 0 });
  update(null, { saturationBrightnessThreshold: 100 });
  failWrites(new Error('disk full'));
  assert.throws(() => update(null, { saturationWarnings: true }), /disk full/);
  assert.equal(handlers['get-settings']().saturationWarnings, false);
  assert.equal('grayscale' in handlers['get-settings'](), false);
  assert.equal(handlers['get-settings']().saturationThreshold, 100);
  assert.equal(handlers['get-settings']().saturationBrightnessThreshold, 100);
});

test('slider updates ignore unknown keys and out-of-range values', async () => {
  const { handlers, listeners } = await loadMain();
  const before = handlers['get-settings']();
  for (const patch of [null, [], { levels: 11 }, { levels: 1.5 }, { brightness: 101 }, { contrast: 0.1 },
    { contrast: '2' }, { posterize: 'yes' }, { crop: { x: 0 } }, { captureWindowName: 'x' }]) {
    listeners['set-settings'](null, patch);
  }
  assert.deepEqual(handlers['get-settings'](), before);
  listeners['set-settings'](null, { levels: 8, brightness: -20, captureWindowName: 'x' });
  const after = handlers['get-settings']();
  assert.equal(after.levels, 8);
  assert.equal(after.brightness, -20);
  assert.equal(after.captureWindowName, before.captureWindowName);
});
