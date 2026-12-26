/// <reference lib="webworker" />

import { inspectGlbBytes } from '../lib/glbForensics';
import { optimizeGlbBytes } from '../lib/glbOptimizer';
import { browserTextureTranscoder } from '../lib/textureTranscoder';
import type { GlbForensicReport, OptimizeOptions, OptimizeResult } from '../types/studio';

export type OptimizerWorkerRequest =
  | {
      type: 'inspect';
      jobId: string;
      fileName: string;
      buffer: ArrayBuffer;
    }
  | {
      type: 'optimize';
      jobId: string;
      fileName: string;
      buffer: ArrayBuffer;
      options: OptimizeOptions;
    };

export type OptimizerWorkerResponse =
  | {
      type: 'progress';
      jobId: string;
      progress: number;
      message: string;
    }
  | {
      type: 'inspect_done';
      jobId: string;
      report: GlbForensicReport;
    }
  | {
      type: 'optimize_done';
      jobId: string;
      result: Omit<OptimizeResult, 'optimizedBytes'> & { optimizedBuffer: ArrayBuffer };
    }
  | {
      type: 'error';
      jobId: string;
      message: string;
    };

const ctx = self as DedicatedWorkerGlobalScope;
let isBusy = false;

ctx.onmessage = async (event: MessageEvent<OptimizerWorkerRequest>) => {
  const payload = event.data;

  if (isBusy) {
    const busyMsg: OptimizerWorkerResponse = {
      type: 'error',
      jobId: payload.jobId,
      message: 'กำลังประมวลผลไฟล์ก่อนหน้าอยู่ กรุณารอสักครู่ (จำกัด 1 ไฟล์ต่อครั้งเพื่อถนอม RAM บน iPad)',
    };
    ctx.postMessage(busyMsg);
    return;
  }

  isBusy = true;
  try {
    const inputBytes = new Uint8Array(payload.buffer);

    if (payload.type === 'inspect') {
      const report = await inspectGlbBytes(inputBytes, payload.fileName);
      const response: OptimizerWorkerResponse = {
        type: 'inspect_done',
        jobId: payload.jobId,
        report,
      };
      ctx.postMessage(response);
    } else if (payload.type === 'optimize') {
      const result = await optimizeGlbBytes(inputBytes, payload.fileName, payload.options, {
        onProgress: (progress, message) => {
          const progressMsg: OptimizerWorkerResponse = {
            type: 'progress',
            jobId: payload.jobId,
            progress,
            message,
          };
          ctx.postMessage(progressMsg);
        },
        transcodeTexture: browserTextureTranscoder,
      });

      const outCopy = new Uint8Array(result.optimizedBytes.byteLength);
      outCopy.set(result.optimizedBytes);
      const optimizedBuffer = outCopy.buffer;

      const response: OptimizerWorkerResponse = {
        type: 'optimize_done',
        jobId: payload.jobId,
        result: {
          beforeReport: result.beforeReport,
          afterReport: result.afterReport,
          effectiveTextureFormat: result.effectiveTextureFormat,
          durationMs: result.durationMs,
          savings: result.savings,
          optimizedBuffer,
        },
      };
      ctx.postMessage(response, [optimizedBuffer]);
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'เกิดข้อผิดพลาดที่ไม่คาดคิดระหว่างประมวลผลไฟล์ GLB';
    const errMsg: OptimizerWorkerResponse = {
      type: 'error',
      jobId: payload.jobId,
      message,
    };
    ctx.postMessage(errMsg);
  } finally {
    isBusy = false;
  }
};
