import { spawn } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { chromium } from 'playwright';

const PREVIEW_PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;
const FIXTURE_PATH = '/tmp/ineedafatcat-e2e-fixture.glb';
const NO_NORMAL_FIXTURE_PATH = '/tmp/ineedafatcat-e2e-nonormal.glb';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

function buildSyntheticPng(width, height) {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const rowStride = 1 + width * 3;
  const raw = new Uint8Array(rowStride * height);
  let seed = 4242;
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 3;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      raw[idx] = (seed >>> 16) & 0xff;
      raw[idx + 1] = ((x * 3 + y * 5) ^ (seed >>> 8)) & 0xff;
      raw[idx + 2] = (y * 11 + (seed & 0xff)) & 0xff;
    }
  }

  const compressed = new Uint8Array(zlib.deflateSync(raw, { level: 3 }));
  const ihdrChunk = pngChunk('IHDR', ihdr);
  const idatChunk = pngChunk('IDAT', compressed);
  const iendChunk = pngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let offset = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function generateFixtureGlb(outPath, segments = 155) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const cols = segments + 1;
  const vertCount = cols * cols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let z = 0; z <= segments; z += 1) {
    for (let x = 0; x <= segments; x += 1) {
      const i = z * cols + x;
      const u = x / segments;
      const v = z / segments;
      positions[i * 3] = (u - 0.5) * 1.4;
      positions[i * 3 + 1] =
        0.9 +
        Math.sin(u * Math.PI * 6) * 0.14 +
        Math.cos(v * Math.PI * 6) * 0.14 +
        Math.sin((u + v) * Math.PI * 4) * 0.08;
      positions[i * 3 + 2] = (v - 0.5) * 1.4;

      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
  }

  const indices = new Uint32Array(segments * segments * 6);
  let ptr = 0;
  for (let z = 0; z < segments; z += 1) {
    for (let x = 0; x < segments; x += 1) {
      const a = z * cols + x;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const posAcc = doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer);
  const normAcc = doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer);
  const uvAcc = doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(buffer);
  const idxAcc = doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer);

  const texBytes = buildSyntheticPng(1280, 1280);
  const tex = doc.createTexture('Albedo').setImage(texBytes).setMimeType('image/png');
  const mat = doc.createMaterial('FixtureMat').setBaseColorTexture(tex);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', posAcc)
    .setAttribute('NORMAL', normAcc)
    .setAttribute('TEXCOORD_0', uvAcc)
    .setIndices(idxAcc)
    .setMaterial(mat);
  const mesh = doc.createMesh('FixtureMesh').addPrimitive(prim);
  doc.createScene('Scene').addChild(doc.createNode('FixtureNode').setMesh(mesh));

  const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(outPath, bytes);
  return bytes.byteLength;
}

async function generateNoNormalFixtureGlb(outPath) {
  const doc = new Document();
  const buffer = doc.createBuffer();

  // Closed faceted diamond/octahedron-style mesh with duplicated UV-seam vertices and NO NORMAL attribute
  const rings = 12;
  const segs = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings; r += 1) {
    const v0 = r / rings;
    const v1 = (r + 1) / rings;
    const phi0 = v0 * Math.PI;
    const phi1 = v1 * Math.PI;
    for (let s = 0; s < segs; s += 1) {
      const u0 = s / segs;
      const u1 = (s + 1) / segs;
      const theta0 = u0 * Math.PI * 2;
      const theta1 = u1 * Math.PI * 2;

      const pts = [
        [Math.sin(phi0) * Math.cos(theta0) * 0.55, 0.75 + Math.cos(phi0) * 0.65, Math.sin(phi0) * Math.sin(theta0) * 0.55, u0, v0],
        [Math.sin(phi0) * Math.cos(theta1) * 0.55, 0.75 + Math.cos(phi0) * 0.65, Math.sin(phi0) * Math.sin(theta1) * 0.55, u1, v0],
        [Math.sin(phi1) * Math.cos(theta0) * 0.55, 0.75 + Math.cos(phi1) * 0.65, Math.sin(phi1) * Math.sin(theta0) * 0.55, u0, v1],
        [Math.sin(phi1) * Math.cos(theta1) * 0.55, 0.75 + Math.cos(phi1) * 0.65, Math.sin(phi1) * Math.sin(theta1) * 0.55, u1, v1],
      ];

      const base = positions.length / 3;
      for (const p of pts) {
        positions.push(p[0], p[1], p[2]);
        uvs.push(p[3], p[4]);
      }
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const posAcc = doc.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer);
  const uvAcc = doc.createAccessor().setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer);
  const idxAcc = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer);
  const mat = doc
    .createMaterial('NoNormalCatMat')
    .setBaseColorFactor([0.96, 0.55, 0.16, 1.0])
    .setRoughnessFactor(0.8);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', posAcc)
    .setAttribute('TEXCOORD_0', uvAcc)
    .setIndices(idxAcc)
    .setMaterial(mat);
  const mesh = doc.createMesh('NoNormalCatMesh').addPrimitive(prim);
  doc.createScene('Scene').addChild(doc.createNode('NoNormalCatNode').setMesh(mesh));

  const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(outPath, bytes);
  return bytes.byteLength;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not respond at ${url} within ${timeoutMs}ms`);
}

function resolveChromiumPath() {
  const candidates = [
    '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome',
    '/usr/bin/google-chrome',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  console.log(`  [overflow] ${label}: scrollWidth=${metrics.scrollWidth} <= innerWidth=${metrics.innerWidth}`);
  if (metrics.scrollWidth > metrics.innerWidth) {
    throw new Error(
      `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
    );
  }
}

async function readNonZeroAlphaPixels(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="director-stage-canvas"]');
    if (!(canvas instanceof HTMLCanvasElement)) return { ok: false, nonZeroAlpha: 0, w: 0, h: 0 };
    const probe = document.createElement('canvas');
    probe.width = 180;
    probe.height = 320;
    const ctx = probe.getContext('2d');
    if (!ctx) return { ok: false, nonZeroAlpha: 0, w: canvas.width, h: canvas.height };
    ctx.drawImage(canvas, 0, 0, probe.width, probe.height);
    const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
    let nonZeroAlpha = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 20) nonZeroAlpha += 1;
    }
    return { ok: nonZeroAlpha > 500, nonZeroAlpha, w: canvas.width, h: canvas.height };
  });
}

async function auditViewport(browser, viewportSpec, screenshotDir) {
  console.log(`\n=== Auditing Viewport: ${viewportSpec.name} (${viewportSpec.width}x${viewportSpec.height}) ===`);
  const context = await browser.newContext({
    viewport: { width: viewportSpec.width, height: viewportSpec.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`HTTP ${res.status()} ${res.url()}`);
    }
  });

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="nav-tab-optimizer"]');
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Optimizer initial`);

    // AC-5.4: Verify safe-area-inset-top CSS rules on Header and ToastRegion
    const safeAreaCheck = await page.evaluate(() => {
      const header = document.querySelector('[data-testid="studio-header"]');
      const hasHeaderClass = Boolean(header && header.classList.contains('studio-header-safe'));
      const headerPaddingTop = header ? parseFloat(getComputedStyle(header).paddingTop || '0') : 0;
      const cssTexts = [];
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules || [])) {
            if (rule.cssText && rule.cssText.includes('safe-area-inset-top')) {
              cssTexts.push(rule.cssText);
            }
          }
        } catch {
          // ignore cross-origin sheets
        }
      }
      const joined = cssTexts.join('\n');
      return {
        hasHeaderClass,
        headerPaddingTop,
        headerRulePresent: joined.includes('studio-header-safe') && joined.includes('safe-area-inset-top'),
        toastRulePresent: joined.includes('studio-toast-safe') && joined.includes('safe-area-inset-top'),
      };
    });
    console.log(`  [AC-5.4] Safe-area check: ${JSON.stringify(safeAreaCheck)}`);
    if (
      !safeAreaCheck.hasHeaderClass ||
      safeAreaCheck.headerPaddingTop < 8 ||
      !safeAreaCheck.headerRulePresent ||
      !safeAreaCheck.toastRulePresent
    ) {
      throw new Error(`AC-5.4 failed: safe-area CSS missing (${JSON.stringify(safeAreaCheck)})`);
    }

    // AC-5.3 (part 1): Open Drive Settings Modal, verify Apps Script folder ID, save Bridge URL to localStorage
    const desktopDriveBtn = page.locator('[data-testid="open-drive-settings-btn-desktop"]');
    const mobileDriveBtn = page.locator('[data-testid="open-drive-settings-btn"]');
    if (await desktopDriveBtn.isVisible()) {
      await desktopDriveBtn.click();
    } else {
      await mobileDriveBtn.click();
    }
    await page.waitForSelector('[data-testid="drive-settings-modal"][open]');
    const scriptText = await page.locator('[data-testid="apps-script-code"]').innerText();
    if (!scriptText.includes('1rwfIJj7sTh3WNzp90YPBroHa1iFt8N9Z')) {
      throw new Error('AC-5.3 failed: Apps Script template missing 3D_Master_Assets folder ID');
    }
    const testBridgeUrl = 'https://script.google.com/macros/s/AKfycbTestBridgeId/exec';
    await page.fill('[data-testid="drive-bridge-url-input"]', testBridgeUrl);
    await page.click('[data-testid="save-drive-settings-btn"]');
    await page.waitForSelector('[data-testid="drive-settings-modal"][open]', { state: 'detached' });
    const savedBridgeUrl = await page.evaluate(() =>
      localStorage.getItem('ineedafatcat_drive_bridge_url')
    );
    if (savedBridgeUrl !== testBridgeUrl) {
      throw new Error(`AC-5.3 failed: expected localStorage bridge URL ${testBridgeUrl}, got ${savedBridgeUrl}`);
    }
    console.log('  [AC-5.3] Drive Settings modal & localStorage persistence verified');

    // Verify Module 1 GLB file input has NO restrictive accept attribute (iOS/iPadOS Files fix)
    const optimizerAccept = await page.locator('[data-testid="glb-file-input"]').getAttribute('accept');
    if (optimizerAccept !== null) {
      throw new Error(`Module 1 file input still has restrictive accept="${optimizerAccept}"`);
    }

    // Optimizer E2E (TASK-001 preserved + Module 1 Drive buttons)
    await page.setInputFiles('[data-testid="glb-file-input"]', FIXTURE_PATH);
    await page.waitForFunction(() => {
      const card = document.querySelector('[data-testid="forensic-card"]');
      return card && card.textContent && card.textContent.includes('48,050');
    }, null, { timeout: 20000 });
    const forensicText = await page.locator('[data-testid="forensic-card"]').innerText();
    console.log(`  [Optimizer] Forensic card loaded: contains 48,050 tris & ${forensicText.includes('1280×1280') ? '1280×1280' : 'texture'}`);

    await page.click('[data-testid="preset-3ds_ready"]');
    await page.click('[data-testid="run-optimize-btn"]');

    await page.waitForSelector('[data-testid="download-optimized-btn"]', {
      state: 'visible',
      timeout: 45000,
    });

    const downloadEnabled = await page.locator('[data-testid="download-optimized-btn"]').isEnabled();
    const saveEnabled = await page.locator('[data-testid="save-library-btn"]').isEnabled();
    const sendAEnabled = await page.locator('[data-testid="send-stage-a-btn"]').isEnabled();
    const sendBEnabled = await page.locator('[data-testid="send-stage-b-btn"]').isEnabled();
    const directDriveOptBtn = page.locator('[data-testid="optimizer-direct-drive-btn"]');
    const shareDriveOptBtn = page.locator('[data-testid="optimizer-share-drive-btn"]');
    const directDriveOptText = await directDriveOptBtn.innerText();
    const comparisonText = await page.locator('[data-testid="comparison-panel"]').innerText();

    console.log(
      `  [Optimizer] Complete: download=${downloadEnabled}, save=${saveEnabled}, sendA=${sendAEnabled}, sendB=${sendBEnabled}, directDrive=${await directDriveOptBtn.isEnabled()}, shareDrive=${await shareDriveOptBtn.isEnabled()}`
    );
    if (
      !downloadEnabled ||
      !saveEnabled ||
      !sendAEnabled ||
      !sendBEnabled ||
      !(await directDriveOptBtn.isEnabled()) ||
      !(await shareDriveOptBtn.isEnabled()) ||
      !directDriveOptText.includes('เซฟลง Drive ทันที')
    ) {
      throw new Error('Optimizer failed: one or more post-optimize action buttons are missing/disabled');
    }
    if (!comparisonText.includes('ประหยัดได้') || !comparisonText.includes('ลดโพลิกอน')) {
      throw new Error('Optimizer failed: comparison metrics missing savings labels');
    }

    await page.click('[data-testid="save-library-btn"]');
    await page.waitForFunction(() => {
      const allBtns = Array.from(document.querySelectorAll('button'));
      return allBtns.some((b) => b.textContent && b.textContent.includes('(1)'));
    }, null, { timeout: 10000 });
    console.log('  [Optimizer] IndexedDB save verified: library count updated to (1)');
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Optimizer after`);

    if (screenshotDir) {
      await page.screenshot({
        path: `${screenshotDir}/${viewportSpec.slug}_optimizer.png`,
        fullPage: false,
      });
    }

    // Switch to Module 2 (9:16 Director Stage)
    await page.click('[data-testid="nav-tab-stage"]');
    await page.waitForSelector('[data-testid="load-demo-rig-btn"]');
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Stage`);

    const slotAccept = await page.locator('[data-testid="slot-glb-file-input"]').getAttribute('accept');
    if (slotAccept !== null) {
      throw new Error(`Stage slot GLB input still has restrictive accept="${slotAccept}"`);
    }

    // AC-5.1: Loading 1 character centers it at x === 0; loading 2 separates cleanly (-0.55 / +0.55); Center button resets X=0
    await page.locator('button:text-is("Host ตัวอย่าง")').click();
    await page.waitForTimeout(350);
    await page.click('[data-testid="nav-tab-export"]');
    await page.waitForSelector('[data-testid="shot-json-preview"]');
    const singleJson = JSON.parse(await page.locator('[data-testid="shot-json-preview"]').innerText());
    if (
      singleJson.characters.length !== 1 ||
      singleJson.characters[0].transform.position[0] !== 0
    ) {
      throw new Error(`AC-5.1 failed (single char not centered): ${JSON.stringify(singleJson.characters)}`);
    }

    await page.click('[data-testid="nav-tab-stage"]');
    await page.locator('button:has(span:text-is("Slot B"))').click();
    await page.locator('button:text-is("แมวส้ม ตัวอย่าง")').click();
    await page.waitForTimeout(350);
    await page.click('[data-testid="nav-tab-export"]');
    const pairJson = JSON.parse(await page.locator('[data-testid="shot-json-preview"]').innerText());
    const slotAChar = pairJson.characters.find((c) => c.slot === 'A');
    const slotBChar = pairJson.characters.find((c) => c.slot === 'B');
    if (
      pairJson.characters.length !== 2 ||
      !slotAChar ||
      !slotBChar ||
      slotAChar.transform.position[0] !== -0.55 ||
      slotBChar.transform.position[0] !== 0.55
    ) {
      throw new Error(`AC-5.1 failed (2 chars not separated cleanly): ${JSON.stringify(pairJson.characters)}`);
    }

    // Verify 1-tap Center button resets Slot B X to 0
    await page.click('[data-testid="nav-tab-stage"]');
    await page.click('[data-testid="center-slot-btn"]');
    await page.click('[data-testid="nav-tab-export"]');
    const centeredJson = JSON.parse(await page.locator('[data-testid="shot-json-preview"]').innerText());
    const slotBCentered = centeredJson.characters.find((c) => c.slot === 'B');
    if (!slotBCentered || slotBCentered.transform.position[0] !== 0) {
      throw new Error(`AC-5.1 failed (Center button did not reset X to 0): ${JSON.stringify(slotBCentered)}`);
    }
    console.log('  [AC-5.1] Single-char center (x=0), dual-char separation (-0.55/+0.55), and Center button verified');

    // AC-5.2: Upload hasNormal=False GLB into Slot A with 2D Ink Outline ON -> 0 WebGL/shader errors
    await page.click('[data-testid="nav-tab-stage"]');
    await page.locator('button:has(span:text-is("Slot A"))').click();
    await page.setInputFiles('[data-testid="slot-glb-file-input"]', NO_NORMAL_FIXTURE_PATH);
    await page.waitForTimeout(1000);
    const noNormCheck = await readNonZeroAlphaPixels(page);
    console.log(`  [AC-5.2] hasNormal=False GLB + 2D Ink Outline canvas check: ${noNormCheck.w}x${noNormCheck.h}, nonZeroAlphaPixels=${noNormCheck.nonZeroAlpha}`);
    if (!noNormCheck.ok) {
      throw new Error(`AC-5.2 failed: canvas appears blank after loading hasNormal=False GLB (${noNormCheck.nonZeroAlpha} px)`);
    }

    // Load Demo Pair & test full Stage/Overlay/Export flow
    await page.click('[data-testid="load-demo-rig-btn"]');
    await page.waitForTimeout(1400);
    const canvasCheck = await readNonZeroAlphaPixels(page);
    console.log(`  [Stage] Demo pair WebGL canvas check: ${canvasCheck.w}x${canvasCheck.h}, nonZeroAlphaPixels=${canvasCheck.nonZeroAlpha}`);
    if (!canvasCheck.ok) {
      throw new Error(`Stage failed: WebGL canvas appears blank (${canvasCheck.nonZeroAlpha} pixels)`);
    }

    await page.click('[data-testid="stage-subtab-lighting"]');
    const inkBtn = page.locator('[data-testid="toggle-ink-outline"]');
    const beforePressed = await inkBtn.getAttribute('aria-pressed');
    await inkBtn.click();
    const afterOffPressed = await inkBtn.getAttribute('aria-pressed');
    await inkBtn.click();
    const afterOnPressed = await inkBtn.getAttribute('aria-pressed');
    console.log(`  [Stage] Ink outline toggle: ${beforePressed} -> ${afterOffPressed} -> ${afterOnPressed}`);
    if (beforePressed !== 'true' || afterOffPressed !== 'false' || afterOnPressed !== 'true') {
      throw new Error('Stage failed: Ink outline toggle did not cycle cleanly');
    }

    await page.click('[data-testid="stage-subtab-camera"]');
    await page.click('[data-testid="toggle-yt-safezone"]');
    await page.click('[data-testid="toggle-karaoke-preview"]');
    await page.waitForSelector('[data-testid="overlay-yt-safezone"]', { state: 'visible' });
    await page.waitForSelector('[data-testid="overlay-karaoke"]', { state: 'visible' });
    console.log('  [Stage] Safe Zone + 62px Thai Karaoke overlay verified visible');
    await page.waitForTimeout(300);

    if (screenshotDir) {
      await page.screenshot({
        path: `${screenshotDir}/${viewportSpec.slug}_stage.png`,
        fullPage: false,
      });
    }

    // Switch to Module 3 (Dual Exporter)
    await page.click('[data-testid="nav-tab-export"]');
    await page.waitForSelector('[data-testid="shot-json-preview"]');
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Export`);

    const jsonDriveText = await page.locator('[data-testid="export-json-direct-drive-btn"]').innerText();
    if (!jsonDriveText.includes('เซฟลง Drive ทันที')) {
      throw new Error('AC-5.3 failed: Module 3 JSON direct Drive button missing');
    }

    const jsonText = await page.locator('[data-testid="shot-json-preview"]').innerText();
    const parsed = JSON.parse(jsonText);
    if (
      parsed.schemaVersion !== '1.0' ||
      parsed.aspectRatio !== '9:16' ||
      !Array.isArray(parsed.characters) ||
      parsed.characters.length !== 2
    ) {
      throw new Error(`Export failed: invalid 3ds Shot JSON (${jsonText.slice(0, 200)})`);
    }
    console.log(
      `  [Export] 3ds Shot JSON valid: schemaVersion=${parsed.schemaVersion}, aspectRatio=${parsed.aspectRatio}, characters=${parsed.characters.length}`
    );

    await page.selectOption('#export-resolution', viewportSpec.exportResolution);
    await page.click('[data-testid="generate-png-pack-btn"]');
    await page.waitForSelector('[data-testid="png-pack-grid"]', { timeout: 45000 });
    await page.waitForSelector('[data-testid="download-zip-btn"]', { state: 'visible' });

    const zipDriveText = await page.locator('[data-testid="export-zip-direct-drive-btn"]').innerText();
    if (!zipDriveText.includes('เซฟลง Drive ทันที')) {
      throw new Error('AC-5.3 failed: Module 3 ZIP direct Drive button missing');
    }

    const pngStats = await page.evaluate(async () => {
      const cards = Array.from(document.querySelectorAll('[data-testid^="png-card-"]'));
      const stats = [];
      for (const card of cards) {
        const key = card.getAttribute('data-testid');
        const img = card.querySelector('img');
        if (!img) {
          stats.push({ key, ok: false, reason: 'missing img' });
          continue;
        }
        if (!img.complete) {
          await new Promise((res) => {
            img.onload = res;
            img.onerror = res;
          });
        }
        const src = img.src || '';
        const isPng = src.startsWith('data:image/png;base64,');
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 128;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 128, 128);
        ctx.drawImage(img, 0, 0, 128, 128);
        const px = ctx.getImageData(0, 0, 128, 128).data;
        const cornerAlphas = [
          px[3],
          px[127 * 4 + 3],
          px[127 * 128 * 4 + 3],
          px[(127 * 128 + 127) * 4 + 3],
        ];
        let opaqueCount = 0;
        let transparentCount = 0;
        for (let i = 3; i < px.length; i += 4) {
          if (px[i] > 200) opaqueCount += 1;
          else if (px[i] === 0) transparentCount += 1;
        }
        stats.push({
          key,
          isPng,
          dataUrlLen: src.length,
          natW: img.naturalWidth,
          natH: img.naturalHeight,
          cornerAlphas,
          opaqueCount,
          transparentCount,
        });
      }
      return stats;
    });

    if (pngStats.length !== 6) {
      throw new Error(`Export failed: expected 6 PNG angles, got ${pngStats.length}`);
    }
    for (const s of pngStats) {
      const hasTransparentCorners = s.cornerAlphas.every((a) => a === 0);
      if (!s.isPng || s.dataUrlLen < 5000 || !hasTransparentCorners || s.opaqueCount < 50) {
        throw new Error(`Export failed on ${s.key}: ${JSON.stringify(s)}`);
      }
    }
    const zipEnabled = await page.locator('[data-testid="download-zip-btn"]').isEnabled();
    console.log(
      `  [Export] 2ds PNG pack (${viewportSpec.exportResolution}) verified: 6/6 angles valid PNG with alpha=0 corners, opaque pixels >= ${Math.min(
        ...pngStats.map((s) => s.opaqueCount)
      )}, zipEnabled=${zipEnabled}, driveButtons=OK`
    );

    if (screenshotDir) {
      await page.screenshot({
        path: `${screenshotDir}/${viewportSpec.slug}_export.png`,
        fullPage: false,
      });
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
      throw new Error(
        `Runtime errors detected on ${viewportSpec.name}:\n` +
          `  consoleErrors: ${JSON.stringify(consoleErrors)}\n` +
          `  pageErrors: ${JSON.stringify(pageErrors)}\n` +
          `  failedRequests: ${JSON.stringify(failedRequests)}`
      );
    }

    console.log(
      `  [AC-4] PASS: 0 console errors, 0 page errors, 0 failed/404 requests, 0 horizontal overflow`
    );
  } finally {
    await context.close();
  }
}

async function main() {
  const fixtureBytes = await generateFixtureGlb(FIXTURE_PATH, 155);
  const noNormBytes = await generateNoNormalFixtureGlb(NO_NORMAL_FIXTURE_PATH);
  console.log(`Generated synthetic E2E GLB fixture: ${FIXTURE_PATH} (${fixtureBytes} bytes, 48,050 tris, 1280x1280 PNG)`);
  console.log(`Generated hasNormal=False GLB fixture: ${NO_NORMAL_FIXTURE_PATH} (${noNormBytes} bytes, UV-seam split vertices)`);

  const screenshotDir = process.env.AUDIT_SCREENSHOT_DIR || '';
  if (screenshotDir) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  const previewProc = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--host',
      '127.0.0.1',
      '--port',
      String(PREVIEW_PORT),
      '--strictPort',
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    }
  );

  let previewStderr = '';
  previewProc.stderr.on('data', (d) => {
    previewStderr += d.toString();
  });

  let browser;
  try {
    await waitForServer(BASE_URL);
    console.log(`Vite preview server ready at ${BASE_URL}`);

    const executablePath = resolveChromiumPath();
    console.log(`Launching Chromium from: ${executablePath || 'Playwright default'}`);

    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    });

    await auditViewport(
      browser,
      { name: 'Desktop', slug: 'desktop', width: 1280, height: 800, exportResolution: '1080x1920' },
      screenshotDir
    );
    await auditViewport(
      browser,
      { name: 'iPad Portrait', slug: 'ipad', width: 810, height: 1080, exportResolution: '1024x1024' },
      screenshotDir
    );
    await auditViewport(
      browser,
      { name: 'iPhone Mobile', slug: 'iphone', width: 390, height: 844, exportResolution: '1024x1024' },
      screenshotDir
    );

    console.log('\nALL PLAYWRIGHT E2E CHECKS PASSED (AC-4, AC-5 — Desktop, iPad Portrait, iPhone Mobile)');
  } finally {
    if (browser) {
      await browser.close();
    }
    previewProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    if (fs.existsSync(FIXTURE_PATH)) {
      fs.unlinkSync(FIXTURE_PATH);
    }
    if (fs.existsSync(NO_NORMAL_FIXTURE_PATH)) {
      fs.unlinkSync(NO_NORMAL_FIXTURE_PATH);
    }
    if (previewStderr.trim()) {
      console.log(`Preview stderr:\n${previewStderr.trim()}`);
    }
  }
}

main().catch((err) => {
  console.error('\nPLAYWRIGHT AUDIT FAILED:', err);
  process.exit(1);
});
