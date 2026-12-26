# Ineedafatcat 3D Director Studio

เว็บแอปพลิเคชันแบบ Static Client-Side 100% สำหรับผลิตคลิปสั้นแนวตั้ง **9:16** ช่อง **Ineedafatcat** ออกแบบมาสำหรับ **iPad Gen 9 (RAM 3 GB, iPadOS Safari)** และ Desktop

## ฟีเจอร์หลัก (3 โมดูล)

1. **In-Browser GLB Optimizer & Forensic Inspector** (`src/components/OptimizerModule.tsx`)
   - วิเคราะห์ไฟล์ `.glb` (MB, Mesh, Vertex, Triangle, Material, Texture resolution/MIME/size, Bone/Skin Rig status, Animation clips, Bounding Box และป้ายเกณฑ์ **Google Drive 10 MB Limit**)
   - รันการย่อไฟล์ใน Web Worker แยกเธรด (`src/workers/optimizer.worker.ts`) ทีละ 1 ไฟล์ ด้วย `@gltf-transform/core`, `@gltf-transform/functions` และ `meshoptimizer` (`dedup` → `weld` → `simplify` → resize/transcode WebP/JPEG fallback → `prune` → `quantize` → `EXT_texture_webp`)
   - พรีเซ็ต: `3ds Ready (แนะนำ)` (≤ 35k tris, 1024px WebP 85%), `Ultra-Light iPad` (≤ 20k tris, 512px WebP 80%) และ `Custom`
   - ดาวน์โหลด `.glb`, บันทึกคลังออฟไลน์ลง **IndexedDB** (`ineedafatcat-3d-studio-db`), หรือส่งเข้าเวที 9:16 (Slot A / B)

2. **9:16 Director Stage** (`src/components/DirectorStageModule.tsx`, `src/components/StageCanvas.tsx`)
   - **ไม่มีฉาก 3D สำเร็จรูป (Zero Stock Scenes)** — ใช้ฉากหลังเฉพาะตอน (Custom Episode Backdrop: รูปอัปโหลดพร้อม Cover/Contain, Blur, Vignette, Brightness, Color Tint) หรือ Transparent / Chroma Key `#00FF00` / Studio Dark `#0F172A`
   - รองรับสูงสุด **2 ตัวละครพร้อมกัน** (`Slot A` / `Slot B`), พร้อมตัวละครตัวอย่าง Procedural (`Host` + `Fat Orange Cat`) ที่มี Animation ในตัว
   - สไตล์ 3ds: Toon Shading + Inverted-Hull `BackSide` **2D Ink Outline** + ชุดไฟ Key / Rim / Ambient
   - พรีเซ็ตมุมกล้อง 6 มุม, FOV Slider (20–75°), **YouTube Shorts Safe Zone**, **TikTok Safe Zone**, Rule of Thirds และตัวอย่าง **ซับคาราโอเกะไทย 62px (@1080p)**

3. **Dual Exporter (3ds & 2ds)** (`src/components/ExporterModule.tsx`)
   - ส่งออก **3ds Shot JSON (Schema v1.0)** พร้อม Live Preview, Copy และ Download `.json`
   - ส่งออก **2ds Multi-Angle Transparent PNG 6 มุม** (`front`, `three_quarter_left`, `three_quarter_right`, `side_left`, `back`, `closeup`) ความละเอียด `1080×1920` หรือ `1024×1024` พร้อมดาวน์โหลดทีละภาพหรือ `.zip` ผ่าน `jszip`

## ข้อกำหนดด้านประสิทธิภาพ (Hardware Guardrails)

- จำกัด WebGL DPR: `Math.min(window.devicePixelRatio || 1, 1.5)`
- จำกัดโมเดลบนเวทีไม่เกิน 2 ช่อง (`Slot A` / `Slot B`)
- คืนหน่วยความจำ `.dispose()` ทุกครั้งที่สลับโมเดล/ปิดหน้า และเรียก `URL.revokeObjectURL()` สำหรับ `blob:` URL
- ดักจับ `webglcontextlost` / `webglcontextrestored` พร้อมแบนเนอร์แจ้งเตือนภาษาไทย

## คำสั่งพัฒนาและตรวจสอบ

```bash
npm install
npm run dev
npm run typecheck   # AC-1: tsc --noEmit
npm test            # AC-2: vitest run
npm run build       # AC-3: vite build -> dist/
npm run audit:e2e   # AC-4..6: Playwright Desktop (1280x800) + iPad Portrait (810x1080)
```
