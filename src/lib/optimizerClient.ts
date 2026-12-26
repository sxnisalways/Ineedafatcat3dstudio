import type { GlbForensicReport, OptimizeOptions, OptimizeResult } from '../types/studio';
import type {
  OptimizerWorkerRequest,
  OptimizerWorkerResponse,
} from '../workers/optimizer.worker';

interface PendingJob {
  resolveInspect?: (report: GlbForensicReport) => void;
  resolveOptimize?: (result: OptimizeResult) => void;
  reject: (err: Error) => void;
  onProgress?: (progress: number, message: string) => void;
}

class OptimizerClient {
  private worker: Worker | null = null;
  private activeJobId: string | null = null;
  private pending: PendingJob | null = null;
  private counter = 0;

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/optimizer.worker.ts', import.meta.url),
        { type: 'module' }
      );
      this.worker.onmessage = (event: MessageEvent<OptimizerWorkerResponse>) => {
        this.handleMessage(event.data);
      };
      this.worker.onerror = (event) => {
        const pending = this.pending;
        this.activeJobId = null;
        this.pending = null;
        pending?.reject(
          new Error(event.message || 'Web Worker ประมวลผล GLB ขัดข้อง')
        );
      };
    }
    return this.worker;
  }

  private handleMessage(msg: OptimizerWorkerResponse): void {
    if (!this.pending || msg.jobId !== this.activeJobId) return;

    if (msg.type === 'progress') {
      this.pending.onProgress?.(msg.progress, msg.message);
      return;
    }

    const job = this.pending;
    this.activeJobId = null;
    this.pending = null;

    if (msg.type === 'inspect_done') {
      job.resolveInspect?.(msg.report);
    } else if (msg.type === 'optimize_done') {
      job.resolveOptimize?.({
        beforeReport: msg.result.beforeReport,
        afterReport: msg.result.afterReport,
        effectiveTextureFormat: msg.result.effectiveTextureFormat,
        durationMs: msg.result.durationMs,
        savings: msg.result.savings,
        optimizedBytes: new Uint8Array(msg.result.optimizedBuffer),
      });
    } else if (msg.type === 'error') {
      job.reject(new Error(msg.message));
    }
  }

  private nextJobId(): string {
    this.counter += 1;
    return `glb-job-${Date.now()}-${this.counter}`;
  }

  private cloneToTransferBuffer(bytes: Uint8Array): ArrayBuffer {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy.buffer;
  }

  public isBusy(): boolean {
    return this.activeJobId !== null;
  }

  public inspect(bytes: Uint8Array, fileName: string): Promise<GlbForensicReport> {
    if (this.activeJobId) {
      return Promise.reject(
        new Error('ระบบกำลังประมวลผลไฟล์อื่นอยู่ กรุณารอให้เสร็จก่อน (ทีละ 1 ไฟล์)')
      );
    }
    const worker = this.ensureWorker();
    const jobId = this.nextJobId();
    const buffer = this.cloneToTransferBuffer(bytes);
    this.activeJobId = jobId;

    return new Promise<GlbForensicReport>((resolve, reject) => {
      this.pending = { resolveInspect: resolve, reject };
      const req: OptimizerWorkerRequest = {
        type: 'inspect',
        jobId,
        fileName,
        buffer,
      };
      worker.postMessage(req, [buffer]);
    });
  }

  public optimize(
    bytes: Uint8Array,
    fileName: string,
    options: OptimizeOptions,
    onProgress?: (progress: number, message: string) => void
  ): Promise<OptimizeResult> {
    if (this.activeJobId) {
      return Promise.reject(
        new Error('ระบบกำลังย่อไฟล์อื่นอยู่ กรุณารอให้เสร็จก่อน (ทีละ 1 ไฟล์)')
      );
    }
    const worker = this.ensureWorker();
    const jobId = this.nextJobId();
    const buffer = this.cloneToTransferBuffer(bytes);
    this.activeJobId = jobId;

    return new Promise<OptimizeResult>((resolve, reject) => {
      this.pending = { resolveOptimize: resolve, reject, onProgress };
      const req: OptimizerWorkerRequest = {
        type: 'optimize',
        jobId,
        fileName,
        buffer,
        options,
      };
      worker.postMessage(req, [buffer]);
    });
  }

  public terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.pending) {
      this.pending.reject(new Error('ยกเลิกงานประมวลผลไฟล์ GLB'));
    }
    this.activeJobId = null;
    this.pending = null;
  }
}

export const optimizerClient = new OptimizerClient();
