import {
  ACESFilmicToneMapping,
  CanvasTexture,
  DirectionalLight,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const SIZE = 260;

/** Grain drawn on a small canvas: long streaks around the turned wood, no image to download. */
function grain(base: string, dark: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ink = canvas.getContext("2d")!;
  ink.fillStyle = base;
  ink.fillRect(0, 0, 256, 256);
  ink.strokeStyle = dark;
  for (let i = 0; i < 150; i++) {
    const x = (i * 97.3) % 256;
    ink.globalAlpha = 0.05 + ((i * 31) % 10) / 60;
    ink.lineWidth = 0.6 + ((i * 17) % 5) / 3;
    ink.beginPath();
    ink.moveTo(x, 0);
    ink.bezierCurveTo(x + 5, 80, x - 5, 170, x, 256);
    ink.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(3, 1);
  return texture;
}

const turned = (points: [number, number][]) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 72);

/**
 * The rubber stamp in 3D, turned on a lathe in code after the picture in /art/stamp.webp, so it needs no
 * model file. It draws only while it is moving. Loaded on demand: three.js never comes with the page.
 */
export class StampStage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(24, 1, 0.1, 60);
  private stamp = new Group();
  private frame = 0;
  private lean = { x: 0, z: 0 };
  private target = { x: 0, z: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(SIZE, SIZE, false);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    const rooms = new PMREMGenerator(this.renderer);
    this.scene.environment = rooms.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    rooms.dispose();
    const lamp = new DirectionalLight(0xffe2b8, 2.6);
    lamp.position.set(-4, 7, 5);
    this.scene.add(lamp, this.stamp);

    const part = (points: [number, number][], material: MeshPhysicalMaterial) => this.stamp.add(new Mesh(turned(points), material));
    part([[0, 0], [1.2, 0], [1.24, 0.05], [1.22, 0.16]], new MeshPhysicalMaterial({ color: 0x1b1f22, roughness: 0.9 }));
    part([[1.22, 0.16], [1.29, 0.2], [1.3, 1.08], [1.24, 1.17], [1.1, 1.2], [0, 1.22]], new MeshPhysicalMaterial({ map: grain("#8a5a36", "#4a2a14"), roughness: 0.55, clearcoat: 0.25 }));
    part([[0.5, 1.18], [0.53, 1.2], [0.53, 1.52], [0.5, 1.55]], new MeshPhysicalMaterial({ color: 0xc49a4a, metalness: 1, roughness: 0.3 }));
    // A smooth curve through the handle's outline, so the painted wood catches one clean highlight.
    const outline: [number, number][] = [[0.5, 1.53], [0.58, 1.62], [0.58, 1.76], [0.5, 1.98], [0.46, 2.3], [0.5, 2.66], [0.63, 3.04], [0.78, 3.42], [0.84, 3.78], [0.8, 4.1], [0.67, 4.33], [0.48, 4.42], [0, 4.44]];
    part(outline, new MeshPhysicalMaterial({ map: grain("#1f5a41", "#0e3324"), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 }));

    this.camera.position.set(0, 5.6, 12.4);
    this.camera.lookAt(0, 2.12, 0);
    this.draw();
  }

  /** Leans the stamp, in radians. It eases there and then stops drawing. */
  tilt(x: number, z: number): void {
    this.target = { x, z };
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    this.lean.x += (this.target.x - this.lean.x) * 0.2;
    this.lean.z += (this.target.z - this.lean.z) * 0.2;
    this.draw();
    const moving = Math.abs(this.target.x - this.lean.x) + Math.abs(this.target.z - this.lean.z) > 0.002;
    this.frame = moving ? requestAnimationFrame(this.tick) : 0;
  };

  private draw(): void {
    this.stamp.rotation.set(this.lean.x, 0, this.lean.z);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
  }
}
