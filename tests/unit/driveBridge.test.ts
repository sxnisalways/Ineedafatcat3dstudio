import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APPS_SCRIPT_TEMPLATE,
  MASTER_ASSETS_FOLDER_ID,
  uploadToDriveBridge,
} from '../../src/lib/driveBridge';

describe('Google Drive Bridge (Apps Script Upload)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('embeds 3D_Master_Assets folder ID in APPS_SCRIPT_TEMPLATE', () => {
    expect(MASTER_ASSETS_FOLDER_ID).toBe('1rwfIJj7sTh3WNzp90YPBroHa1iFt8N9Z');
    expect(APPS_SCRIPT_TEMPLATE).toContain('1rwfIJj7sTh3WNzp90YPBroHa1iFt8N9Z');
    expect(APPS_SCRIPT_TEMPLATE).toContain('function doPost(e)');
  });

  it('sends text/plain;charset=utf-8 POST with valid base64 JSON payload and parses success response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ok: true,
          fileId: 'drive_file_123',
          viewUrl: 'https://drive.google.com/file/d/drive_file_123/view',
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const payloadBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 0xff, 0x42]);
    const blob = new Blob([payloadBytes], { type: 'model/gltf-binary' });

    const res = await uploadToDriveBridge(
      'https://script.google.com/macros/s/test-deploy/exec',
      blob,
      'fat_orange_cat_opt.glb',
      'model/gltf-binary',
      'my-secret'
    );

    expect(res).toEqual({
      ok: true,
      fileId: 'drive_file_123',
      viewUrl: 'https://drive.google.com/file/d/drive_file_123/view',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('https://script.google.com/macros/s/test-deploy/exec');
    expect(calledInit.method).toBe('POST');
    expect(calledInit.headers).toEqual({
      'Content-Type': 'text/plain;charset=utf-8',
    });

    const parsedBody = JSON.parse(String(calledInit.body)) as {
      filename: string;
      mimeType: string;
      base64: string;
      token: string;
    };
    expect(parsedBody.filename).toBe('fat_orange_cat_opt.glb');
    expect(parsedBody.mimeType).toBe('model/gltf-binary');
    expect(parsedBody.token).toBe('my-secret');

    const decoded = new Uint8Array(Buffer.from(parsedBody.base64, 'base64'));
    expect(Array.from(decoded)).toEqual(Array.from(payloadBytes));
  });

  it('handles HTTP, Apps Script JSON, non-JSON, network, and URL errors cleanly', async () => {
    const blob = new Blob(['{"test":1}'], { type: 'application/json' });

    // Invalid URL
    const badUrl = await uploadToDriveBridge('http://example.com/exec', blob, 'shot.json', 'application/json');
    expect(badUrl.ok).toBe(false);

    // HTTP 500
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'fail' })
    );
    const httpErr = await uploadToDriveBridge(
      'https://script.google.com/macros/s/test/exec',
      blob,
      'shot.json',
      'application/json'
    );
    expect(httpErr.ok).toBe(false);
    expect(httpErr.error).toContain('HTTP 500');

    // Apps Script { ok: false, error }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: false, error: 'Invalid secret token' }),
      })
    );
    const appErr = await uploadToDriveBridge(
      'https://script.google.com/macros/s/test/exec',
      blob,
      'shot.json',
      'application/json',
      'wrong'
    );
    expect(appErr).toEqual({ ok: false, error: 'Invalid secret token' });

    // Non-JSON HTML login page
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '<html>Login</html>' })
    );
    const htmlErr = await uploadToDriveBridge(
      'https://script.google.com/macros/s/test/exec',
      blob,
      'shot.json',
      'application/json'
    );
    expect(htmlErr.ok).toBe(false);

    // Network rejection
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network offline')));
    const netErr = await uploadToDriveBridge(
      'https://script.google.com/macros/s/test/exec',
      blob,
      'shot.json',
      'application/json'
    );
    expect(netErr).toEqual({ ok: false, error: 'Network offline' });
  });
});
