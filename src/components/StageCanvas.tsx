import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AlertTriangle } from 'lucide-react';
import { DEFAULT_CAMERA_STATE, MAX_PIXEL_RATIO } from '../constants/studio';
import { createDemoFatCat, createDemoHost } from '../lib/demoCharacters';
import { renderMultiAnglePngPack } from '../lib/pngPackExporter';
import { disposeObject3D } from '../lib/threeDisposal';
import { applyStyleAndOutline, updateInkOutlineParams } from '../lib/toonOutline';
import { StageOverlays } from './StageOverlays';
import type {
  BackdropSettings,
  CameraPresetSpec,
  CameraState,
  CharacterSlotState,
  ExportResolution,
  InkOutlineSettings,
  LightingSettings,
  OverlaySettings,
  SlotId,
  StageCanvasHandle,
  ToastTone,
} from '../types/studio';

interface StageCanvasProps {
  slots: [CharacterSlotState, CharacterSlotState];
  backdrop: BackdropSettings;
  lighting: LightingSettings;
  inkOutline: InkOutlineSettings;
  overlays: OverlaySettings;
  onCameraChange: (cam: CameraState) => void;
  onSlotAnimationMeta: (slot: SlotId, animationNames: string[], duration: number) => void;
  onSlotGroundOffset: (slot: SlotId, yPosition: number) => void;
  onNotify: (message: string, tone: ToastTone) => void;
}

interface SlotRuntime {
  loadedToken: number;
  root: THREE.Group | null;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  activeAction: THREE.AnimationAction | null;
  activeClipIndex: number;
  isPlaying: boolean;
}

function createEmptyRuntime(): SlotRuntime {
  return {
    loadedToken: -1,
    root: null,
    mixer: null,
    clips: [],
    activeAction: null,
    activeClipIndex: -1,
    isPlaying: true,
  };
}

function disposeSlotRuntime(rt: SlotRuntime, parent: THREE.Group): void {
  if (rt.mixer) {
    rt.mixer.stopAllAction();
    if (rt.root) {
      rt.mixer.uncacheRoot(rt.root);
    }
    rt.mixer = null;
  }
  if (rt.root) {
    parent.remove(rt.root);
    disposeObject3D(rt.root);
    rt.root = null;
  }
  rt.clips = [];
  rt.activeAction = null;
  rt.activeClipIndex = -1;
}

function updateKeyLightPosition(
  light: THREE.DirectionalLight,
  azimuthDeg: number,
  elevationDeg: number
): void {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const radius = 5.5;
  light.position.set(
    Math.sin(az) * Math.cos(el) * radius,
    Math.max(0.4, Math.sin(el) * radius),
    Math.cos(az) * Math.cos(el) * radius
  );
}

export const StageCanvas = forwardRef<StageCanvasHandle, StageCanvasProps>(
  function StageCanvas(
    {
      slots,
      backdrop,
      lighting,
      inkOutline,
      overlays,
      onCameraChange,
      onSlotAnimationMeta,
      onSlotGroundOffset,
      onNotify,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const [contextLost, setContextLost] = useState(false);

    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const subjectsGroupRef = useRef<THREE.Group | null>(null);
    const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
    const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
    const ambientLightRef = useRef<THREE.AmbientLight | null>(null);

    const runtimesRef = useRef<Record<SlotId, SlotRuntime>>({
      A: createEmptyRuntime(),
      B: createEmptyRuntime(),
    });

    const styleRef = useRef({ lighting, inkOutline });
    styleRef.current = { lighting, inkOutline };

    const onCameraChangeRef = useRef(onCameraChange);
    onCameraChangeRef.current = onCameraChange;

    const prevToonRef = useRef(lighting.toonEnabled);
    const prevInkEnabledRef = useRef(inkOutline.enabled);

    // Mount single WebGLRenderer + Scene + Lights + OrbitControls (NO stock 3D environment meshes!)
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      // Mandatory iPad Gen 9 guardrail: clamp DPR <= 1.5
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      rendererRef.current = renderer;

      const scene = new THREE.Scene();
      scene.background = null;
      sceneRef.current = scene;

      const subjectsGroup = new THREE.Group();
      subjectsGroup.name = 'DirectorStage_Subjects';
      scene.add(subjectsGroup);
      subjectsGroupRef.current = subjectsGroup;

      const camera = new THREE.PerspectiveCamera(
        DEFAULT_CAMERA_STATE.fov,
        9 / 16,
        0.05,
        100
      );
      camera.position.set(...DEFAULT_CAMERA_STATE.position);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, canvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.target.set(...DEFAULT_CAMERA_STATE.target);
      controls.minDistance = 0.5;
      controls.maxDistance = 12;
      controls.update();
      controlsRef.current = controls;

      // 3-point minimalist lighting rig (Key, Rim, Ambient — zero environment geometry)
      const ambient = new THREE.AmbientLight(0xffffff, lighting.ambientIntensity);
      scene.add(ambient);
      ambientLightRef.current = ambient;

      const keyLight = new THREE.DirectionalLight(lighting.keyColor, lighting.keyIntensity);
      updateKeyLightPosition(keyLight, lighting.keyAzimuth, lighting.keyElevation);
      scene.add(keyLight);
      keyLightRef.current = keyLight;

      const rimLight = new THREE.DirectionalLight(lighting.rimColor, lighting.rimIntensity);
      rimLight.position.set(-2.5, 2.2, -3.5);
      scene.add(rimLight);
      rimLightRef.current = rimLight;

      let camEmitTimer: number | null = null;
      const emitCamera = () => {
        if (camEmitTimer !== null) return;
        camEmitTimer = window.setTimeout(() => {
          camEmitTimer = null;
          onCameraChangeRef.current({
            position: [camera.position.x, camera.position.y, camera.position.z],
            target: [controls.target.x, controls.target.y, controls.target.z],
            fov: camera.fov,
          });
        }, 120);
      };
      controls.addEventListener('change', emitCamera);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        onNotify('กู้คืนบริบท WebGL สำเร็จ พร้อมแสดงผลต่อ', 'success');
      };
      canvas.addEventListener('webglcontextlost', handleContextLost);
      canvas.addEventListener('webglcontextrestored', handleContextRestored);

      const resizeToContainer = () => {
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
        renderer.setSize(rect.width, rect.height, false);
        camera.aspect = rect.width / rect.height;
        camera.updateProjectionMatrix();
      };
      resizeToContainer();

      const resizeObserver = new ResizeObserver(resizeToContainer);
      resizeObserver.observe(container);

      const clock = new THREE.Clock();
      let rafId = 0;

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.1);
        controls.update();

        for (const slotId of ['A', 'B'] as SlotId[]) {
          const rt = runtimesRef.current[slotId];
          if (rt.mixer && rt.isPlaying) {
            rt.mixer.update(dt);
          }
        }

        renderer.render(scene, camera);
      };
      animate();

      return () => {
        cancelAnimationFrame(rafId);
        if (camEmitTimer !== null) window.clearTimeout(camEmitTimer);
        resizeObserver.disconnect();
        controls.removeEventListener('change', emitCamera);
        controls.dispose();
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);

        disposeSlotRuntime(runtimesRef.current.A, subjectsGroup);
        disposeSlotRuntime(runtimesRef.current.B, subjectsGroup);
        renderer.dispose();

        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        controlsRef.current = null;
        subjectsGroupRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync lighting uniforms & positions
    useEffect(() => {
      if (ambientLightRef.current) {
        ambientLightRef.current.intensity = lighting.ambientIntensity;
      }
      if (keyLightRef.current) {
        keyLightRef.current.intensity = lighting.keyIntensity;
        keyLightRef.current.color.set(lighting.keyColor);
        updateKeyLightPosition(keyLightRef.current, lighting.keyAzimuth, lighting.keyElevation);
      }
      if (rimLightRef.current) {
        rimLightRef.current.intensity = lighting.rimIntensity;
        rimLightRef.current.color.set(lighting.rimColor);
      }
    }, [lighting]);

    // Sync Toon / Ink Outline mode switches (rebuild outlines only on toggle)
    useEffect(() => {
      const toonChanged = prevToonRef.current !== lighting.toonEnabled;
      const inkToggleChanged = prevInkEnabledRef.current !== inkOutline.enabled;

      if (toonChanged || inkToggleChanged) {
        prevToonRef.current = lighting.toonEnabled;
        prevInkEnabledRef.current = inkOutline.enabled;

        for (const slotId of ['A', 'B'] as SlotId[]) {
          const rt = runtimesRef.current[slotId];
          if (rt.root) {
            applyStyleAndOutline(rt.root, {
              toonEnabled: lighting.toonEnabled,
              inkEnabled: inkOutline.enabled,
              inkThickness: inkOutline.thickness,
              inkColor: inkOutline.color,
            });
          }
        }
      } else if (inkOutline.enabled) {
        // Live uniform/color update without rebuilding geometry
        for (const slotId of ['A', 'B'] as SlotId[]) {
          const rt = runtimesRef.current[slotId];
          if (rt.root) {
            updateInkOutlineParams(rt.root, inkOutline.thickness, inkOutline.color);
          }
        }
      }
    }, [lighting.toonEnabled, inkOutline.enabled, inkOutline.thickness, inkOutline.color]);

    // Sync Slots A & B loading, transform, visibility, and animation state
    useEffect(() => {
      const subjectsGroup = subjectsGroupRef.current;
      if (!subjectsGroup) return;

      for (const slotState of slots) {
        const slotId = slotState.slot;
        const rt = runtimesRef.current[slotId];

        // Load / Swap model if loadToken changed
        if (rt.loadedToken !== slotState.loadToken) {
          rt.loadedToken = slotState.loadToken;
          disposeSlotRuntime(rt, subjectsGroup);

          const mountLoadedObject = (obj: THREE.Group, clips: THREE.AnimationClip[]) => {
            if (runtimesRef.current[slotId].loadedToken !== slotState.loadToken) {
              disposeObject3D(obj);
              return;
            }
            applyStyleAndOutline(obj, {
              toonEnabled: styleRef.current.lighting.toonEnabled,
              inkEnabled: styleRef.current.inkOutline.enabled,
              inkThickness: styleRef.current.inkOutline.thickness,
              inkColor: styleRef.current.inkOutline.color,
            });

            obj.visible = slotState.visible;
            obj.position.set(...slotState.transform.position);
            obj.rotation.set(
              THREE.MathUtils.degToRad(slotState.transform.rotationDeg[0]),
              THREE.MathUtils.degToRad(slotState.transform.rotationDeg[1]),
              THREE.MathUtils.degToRad(slotState.transform.rotationDeg[2]),
              'YXZ'
            );
            obj.scale.setScalar(slotState.transform.scale);

            subjectsGroup.add(obj);
            rt.root = obj;
            rt.clips = clips;

            if (clips.length > 0) {
              const mixer = new THREE.AnimationMixer(obj);
              const action = mixer.clipAction(clips[0]);
              action.play();
              rt.mixer = mixer;
              rt.activeAction = action;
              rt.activeClipIndex = 0;
              rt.isPlaying = slotState.isPlaying;
              onSlotAnimationMeta(
                slotId,
                clips.map((c, idx) => c.name || `Clip ${idx + 1}`),
                clips[0].duration
              );
            } else {
              onSlotAnimationMeta(slotId, [], 0);
            }
          };

          if (slotState.sourceType === 'demo_host') {
            const demo = createDemoHost();
            mountLoadedObject(demo.group, demo.clips);
          } else if (slotState.sourceType === 'demo_cat') {
            const demo = createDemoFatCat();
            mountLoadedObject(demo.group, demo.clips);
          } else if (
            (slotState.sourceType === 'uploaded' || slotState.sourceType === 'library') &&
            slotState.glbBytes
          ) {
            const loader = new GLTFLoader();
            const copy = new Uint8Array(slotState.glbBytes.byteLength);
            copy.set(slotState.glbBytes);
            loader.parse(
              copy.buffer,
              '',
              (gltf) => {
                // Auto-scale oversized raw models softly if bounding height > 4m or < 0.05m
                const box = new THREE.Box3().setFromObject(gltf.scene);
                const size = new THREE.Vector3();
                box.getSize(size);
                const wrapper = new THREE.Group();
                wrapper.name = `GLB_${slotId}_${slotState.name}`;
                wrapper.add(gltf.scene);

                // Ground bottom of model near Y=0 inside its wrapper
                if (!box.isEmpty()) {
                  const center = new THREE.Vector3();
                  box.getCenter(center);
                  gltf.scene.position.x -= center.x;
                  gltf.scene.position.z -= center.z;
                  gltf.scene.position.y -= box.min.y;
                  if (size.y > 4.0) {
                    const norm = 1.7 / size.y;
                    gltf.scene.scale.multiplyScalar(norm);
                    gltf.scene.position.multiplyScalar(norm);
                  }
                }
                mountLoadedObject(wrapper, gltf.animations);
              },
              (err) => {
                console.error('GLTFLoader parse failed:', err);
                onNotify(`ไม่สามารถโหลดไฟล์ GLB ใน Slot ${slotId} ได้`, 'error');
              }
            );
          } else {
            onSlotAnimationMeta(slotId, [], 0);
          }
        }

        // Apply live transform & visibility
        if (rt.root) {
          rt.root.visible = slotState.visible;
          rt.root.position.set(...slotState.transform.position);
          rt.root.rotation.set(
            THREE.MathUtils.degToRad(slotState.transform.rotationDeg[0]),
            THREE.MathUtils.degToRad(slotState.transform.rotationDeg[1]),
            THREE.MathUtils.degToRad(slotState.transform.rotationDeg[2]),
            'YXZ'
          );
          rt.root.scale.setScalar(slotState.transform.scale);
        }

        // Sync animation clip / playback
        rt.isPlaying = slotState.isPlaying;
        if (rt.mixer && rt.clips.length > 0) {
          const targetIdx = Math.min(
            Math.max(0, slotState.activeClipIndex),
            rt.clips.length - 1
          );
          if (targetIdx !== rt.activeClipIndex) {
            rt.activeAction?.stop();
            const nextAction = rt.mixer.clipAction(rt.clips[targetIdx]);
            nextAction.reset().play();
            rt.activeAction = nextAction;
            rt.activeClipIndex = targetIdx;
          }
          if (rt.activeAction) {
            rt.activeAction.paused = !slotState.isPlaying;
          }
        }
      }
    }, [slots, onSlotAnimationMeta, onNotify]);

    useImperativeHandle(ref, () => ({
      applyCameraPreset: (preset: CameraPresetSpec) => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        cam.position.set(...preset.position);
        cam.fov = preset.fov;
        cam.updateProjectionMatrix();
        ctrl.target.set(...preset.target);
        ctrl.update();
        onCameraChangeRef.current({
          position: [...preset.position],
          target: [...preset.target],
          fov: preset.fov,
        });
      },
      resetCamera: () => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        cam.position.set(...DEFAULT_CAMERA_STATE.position);
        cam.fov = DEFAULT_CAMERA_STATE.fov;
        cam.updateProjectionMatrix();
        ctrl.target.set(...DEFAULT_CAMERA_STATE.target);
        ctrl.update();
        onCameraChangeRef.current({ ...DEFAULT_CAMERA_STATE });
      },
      setFov: (fov: number) => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        cam.fov = Math.max(20, Math.min(75, fov));
        cam.updateProjectionMatrix();
        onCameraChangeRef.current({
          position: [cam.position.x, cam.position.y, cam.position.z],
          target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
          fov: cam.fov,
        });
      },
      autoGroundSlot: (slotId: SlotId) => {
        const rt = runtimesRef.current[slotId];
        if (!rt.root) return;
        rt.root.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(rt.root);
        if (box.isEmpty()) return;
        const shiftY = -box.min.y;
        const nextY = Number((rt.root.position.y + shiftY).toFixed(3));
        rt.root.position.y = nextY;
        onSlotGroundOffset(slotId, nextY);
      },
      scrubSlotAnimation: (slotId: SlotId, timeSec: number) => {
        const rt = runtimesRef.current[slotId];
        if (!rt.mixer || !rt.activeAction) return;
        rt.activeAction.time = timeSec;
        rt.mixer.update(0);
      },
      getLiveCameraState: () => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return DEFAULT_CAMERA_STATE;
        return {
          position: [cam.position.x, cam.position.y, cam.position.z],
          target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
          fov: cam.fov,
        };
      },
      triggerResize: () => {
        const container = containerRef.current;
        const renderer = rendererRef.current;
        const cam = cameraRef.current;
        if (!container || !renderer || !cam) return;
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
        renderer.setSize(rect.width, rect.height, false);
        cam.aspect = rect.width / rect.height;
        cam.updateProjectionMatrix();
      },
      captureMultiAnglePack: async (resolution: ExportResolution) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const cam = cameraRef.current;
        const subjectsGroup = subjectsGroupRef.current;
        if (!renderer || !scene || !cam || !subjectsGroup) {
          throw new Error('เวที 3D ยังไม่พร้อมสำหรับการส่งออก');
        }
        const results = await renderMultiAnglePngPack({
          renderer,
          scene,
          baseFov: cam.fov,
          resolution,
          subjectRoot: subjectsGroup,
        });
        // Re-sync live preview canvas size after capture completes
        const container = containerRef.current;
        if (container) {
          const rect = container.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
            renderer.setSize(rect.width, rect.height, false);
            cam.aspect = rect.width / rect.height;
            cam.updateProjectionMatrix();
          }
        }
        return results;
      },
    }));

    const backdropBgClass =
      backdrop.mode === 'transparent'
        ? 'checkerboard-bg'
        : backdrop.mode === 'chroma_green'
          ? 'bg-[#00FF00]'
          : 'bg-[#0F172A]';

    const showBackdropImage = backdrop.mode === 'custom_image' && Boolean(backdrop.imageUrl);

    return (
      <div className="flex w-full justify-center">
        <div
          ref={containerRef}
          data-testid="stage-9-16-frame"
          className={`stage-frame-container relative w-full max-w-[400px] aspect-[9/16] overflow-hidden rounded-2xl border border-slate-600/80 shadow-2xl ${backdropBgClass}`}
        >
          {/* Custom Episode Backdrop Image Layer (NO stock 3D environment meshes!) */}
          {showBackdropImage && (
            <img
              src={backdrop.imageUrl ?? ''}
              alt={backdrop.imageName || 'ฉากหลังเฉพาะตอน'}
              className={`pointer-events-none absolute inset-0 h-full w-full ${
                backdrop.fit === 'contain' ? 'object-contain' : 'object-cover'
              }`}
              style={{
                filter: `blur(${backdrop.blur}px) brightness(${backdrop.brightness}%)`,
              }}
            />
          )}

          {/* Color tint overlay for custom episode blending */}
          {backdrop.mode === 'custom_image' && backdrop.tintOpacity > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundColor: backdrop.tintColor,
                opacity: backdrop.tintOpacity,
              }}
            />
          )}

          {/* Vignette overlay */}
          {backdrop.mode === 'custom_image' && backdrop.vignette > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle, rgba(0,0,0,0) 45%, rgba(0,0,0,${(
                  backdrop.vignette / 100
                ).toFixed(2)}) 100%)`,
              }}
            />
          )}

          {/* Transparent WebGL 3D Stage Canvas */}
          <canvas
            ref={canvasRef}
            data-testid="director-stage-canvas"
            className="relative z-10 block h-full w-full touch-none"
          />

          {/* Non-interactive Safe Zone & Subtitle Overlays */}
          <StageOverlays overlays={overlays} />

          {/* WebGL Context Lost Banner */}
          {contextLost && (
            <div
              role="alert"
              className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-[#0B0F17]/90 p-5 text-center"
            >
              <AlertTriangle className="h-9 w-9 text-amber-400" aria-hidden="true" />
              <p className="text-sm font-bold text-amber-200">
                บริบทกราฟิก WebGL หลุดชั่วคราว (Memory Pressure)
              </p>
              <p className="text-xs text-slate-300">
                ระบบกำลังกู้คืนอัตโนมัติ หากไม่กลับมาให้รีเฟรชหน้าและใช้ไฟล์ GLB รุ่น Ultra-Light iPad
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }
);
