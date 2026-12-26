import { spawn } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { chromium } from 'playwright';

const PREVIEW_PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PREVIEW_PORT}`;
const FIXTURE_PATH = '/tmp/ineedafatcat-e2e-fixture.glb';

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

    // AC-6: Upload synthetic GLB and run "3ds Ready" optimization in Web Worker
    await page.setInputFiles('[data-testid="glb-file-input"]', FIXTURE_PATH);
    await page.waitForFunction(() => {
      const card = document.querySelector('[data-testid="forensic-card"]');
      return card && card.textContent && card.textContent.includes('48,050');
    }, null, { timeout: 20000 });
    const forensicText = await page.locator('[data-testid="forensic-card"]').innerText();
    console.log(`  [AC-6] Forensic card loaded: contains 48,050 tris & ${forensicText.includes('1280×1280') ? '1280×1280' : 'texture'}`);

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
    const comparisonText = await page.locator('[data-testid="comparison-panel"]').innerText();

    console.log(
      `  [AC-6] Optimize complete: download=${downloadEnabled}, save=${saveEnabled}, sendA=${sendAEnabled}, sendB=${sendBEnabled}`
    );
    console.log(
      `  [AC-6] Comparison snippet: ${comparisonText.replace(/\s+/g, ' ').slice(0, 220)}`
    );

    if (!downloadEnabled || !saveEnabled || !sendAEnabled || !sendBEnabled) {
      throw new Error('AC-6 failed: one or more post-optimize action buttons are disabled');
    }
    if (!comparisonText.includes('ประหยัดได้') || !comparisonText.includes('ลดโพลิกอน')) {
      throw new Error('AC-6 failed: comparison metrics missing savings labels');
    }

    // Save to IndexedDB and verify library count updates
    await page.click('[data-testid="save-library-btn"]');
    await page.waitForFunction(() => {
      const btn =
        document.querySelector('[data-testid="open-library-btn-desktop"]') ||
        document.querySelector('[data-testid="open-library-btn"]');
      const allBtns = Array.from(document.querySelectorAll('button'));
      return allBtns.some((b) => b.textContent && b.textContent.includes('(1)'));
    }, null, { timeout: 10000 });
    console.log('  [AC-6] IndexedDB save verified: library count updated to (1)');
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Optimizer after`);

    if (screenshotDir) {
      await page.screenshot({
        path: `${screenshotDir}/${viewportSpec.slug}_optimizer.png`,
        fullPage: false,
      });
    }

    // AC-5: Switch to Module 2 (9:16 Director Stage)
    await page.click('[data-testid="nav-tab-stage"]');
    await page.waitForSelector('[data-testid="load-demo-rig-btn"]');
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page, `${viewportSpec.name} / Stage`);

    await page.click('[data-testid="load-demo-rig-btn"]');
    await page.waitForTimeout(1400);

    // Non-blank WebGL canvas check
    const canvasCheck = await page.evaluate(() => {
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
    console.log(
      `  [AC-5] Stage WebGL canvas check: ${canvasCheck.w}x${canvasCheck.h}, nonZeroAlphaPixels=${canvasCheck.nonZeroAlpha}`
    );
    if (!canvasCheck.ok) {
      throw new Error(`AC-5 failed: WebGL canvas appears blank (${canvasCheck.nonZeroAlpha} pixels)`);
    }

    // Toggle 2D Ink Outline off and back on
    await page.click('[data-testid="stage-subtab-lighting"]');
    const inkBtn = page.locator('[data-testid="toggle-ink-outline"]');
    const beforePressed = await inkBtn.getAttribute('aria-pressed');
    await inkBtn.click();
    const afterOffPressed = await inkBtn.getAttribute('aria-pressed');
    await inkBtn.click();
    const afterOnPressed = await inkBtn.getAttribute('aria-pressed');
    console.log(`  [AC-5] Ink outline toggle: ${beforePressed} -> ${afterOffPressed} -> ${afterOnPressed}`);
    if (beforePressed !== 'true' || afterOffPressed !== 'false' || afterOnPressed !== 'true') {
      throw new Error('AC-5 failed: Ink outline toggle did not cycle cleanly');
    }

    // Toggle YouTube Shorts Safe Zone & 62px Thai Karaoke Subtitle preview
    await page.click('[data-testid="stage-subtab-camera"]');
    await page.click('[data-testid="toggle-yt-safezone"]');
    await page.click('[data-testid="toggle-karaoke-preview"]');
    await page.waitForSelector('[data-testid="overlay-yt-safezone"]', { state: 'visible' });
    await page.waitForSelector('[data-testid="overlay-karaoke"]', { state: 'visible' });
    console.log('  [AC-5] Safe Zone + 62px Thai Karaoke overlay verified visible');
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

    const jsonText = await page.locator('[data-testid="shot-json-preview"]').innerText();
    const parsed = JSON.parse(jsonText);
    if (
      parsed.schemaVersion !== '1.0' ||
      parsed.aspectRatio !== '9:16' ||
      !Array.isArray(parsed.characters) ||
      parsed.characters.length !== 2
    ) {
      throw new Error(`AC-5 failed: invalid 3ds Shot JSON (${jsonText.slice(0, 200)})`);
    }
    console.log(
      `  [AC-5] 3ds Shot JSON valid: schemaVersion=${parsed.schemaVersion}, aspectRatio=${parsed.aspectRatio}, characters=${parsed.characters.length}`
    );

    // Test 1080x1920 on Desktop, 1024x1024 on iPad Portrait
    await page.selectOption('#export-resolution', viewportSpec.exportResolution);
    await page.click('[data-testid="generate-png-pack-btn"]');
    await page.waitForSelector('[data-testid="png-pack-grid"]', { timeout: 45000 });
    await page.waitForSelector('[data-testid="download-zip-btn"]', { state: 'visible' });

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
          px[(127) * 4 + 3],
          px[(127 * 128) * 4 + 3],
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
      throw new Error(`AC-5 failed: expected 6 PNG angles, got ${pngStats.length}`);
    }
    for (const s of pngStats) {
      const hasTransparentCorners = s.cornerAlphas.every((a) => a === 0);
      if (!s.isPng || s.dataUrlLen < 5000 || !hasTransparentCorners || s.opaqueCount < 50) {
        throw new Error(`AC-5 failed on ${s.key}: ${JSON.stringify(s)}`);
      }
    }
    const zipEnabled = await page.locator('[data-testid="download-zip-btn"]').isEnabled();
    console.log(
      `  [AC-5] 2ds PNG pack (${viewportSpec.exportResolution}) verified: 6/6 angles valid PNG with alpha=0 corners, opaque pixels >= ${Math.min(
        ...pngStats.map((s) => s.opaqueCount)
      )}, zipEnabled=${zipEnabled}`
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
  console.log(`Generated synthetic E2E GLB fixture: ${FIXTURE_PATH} (${fixtureBytes} bytes, 48,050 tris, 1280x1280 PNG)`);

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

    console.log('\nALL PLAYWRIGHT E2E CHECKS PASSED (AC-4, AC-5, AC-6)');
  } finally {
    if (browser) {
      await browser.close();
    }
    previewProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    if (fs.existsSync(FIXTURE_PATH)) {
      fs.unlinkSync(FIXTURE_PATH);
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
