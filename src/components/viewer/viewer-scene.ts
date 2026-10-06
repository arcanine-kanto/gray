/**
 * The three.js scene, as a plain class with an explicit lifecycle (no React inside).
 *
 *   new ViewerScene(container)  ->  setModel(meshes)  ->  ...  ->  dispose()
 *
 * Why a class: GPU resources (geometries, materials, the WebGL context) are not garbage-collected.
 * Keeping creation and disposal in one readable place makes "no memory leaks when a new file is loaded"
 * easy to see and to explain.
 *
 * Data arrives in IFC axes (Z up) and millimetres. `modelGroup` converts to three.js conventions
 * (Y up, metres) with ONE transform, so the data itself is never rewritten.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ElementMesh } from "@/lib/domain/types";

const MM_TO_M = 0.001;

/** True if this browser can create a WebGL context. Browser-only (touches `document`). */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export class ViewerScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private readonly modelGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private disposed = false;

  /** Throws if WebGL is unavailable: the caller shows a friendly message. */
  constructor(private readonly container: HTMLElement) {
    // alpha: true -> transparent canvas, so the page's own (light/dark) background shows through.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", "3D view of the building model. Drag to orbit, scroll to zoom, right-drag to pan.");
    container.appendChild(this.renderer.domElement);

    // IFC (X east, Y north, Z up, mm)  ->  three.js (X, Y up, Z, metres): rotate -90 degrees about X and scale.
    this.modelGroup.rotation.x = -Math.PI / 2;
    this.modelGroup.scale.setScalar(MM_TO_M);
    this.scene.add(this.modelGroup);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 60, 40);
    this.scene.add(sun);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Render only when something changes (orbit, resize, new model): no continuous animation loop, so an idle tab costs nothing.
    this.controls.addEventListener("change", this.render);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
    this.handleResize();
  }

  /** Replace the displayed model. Disposes the previous one first. */
  setModel(meshes: readonly ElementMesh[]): void {
    this.clearModel();
    for (const mesh of meshes) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingSphere();
      const object = new THREE.Mesh(geometry, this.materialFor(mesh.color));
      object.userData.elementId = mesh.elementId;
      this.modelGroup.add(object);
    }
    this.fitToModel();
  }

  /** Move the camera so the whole model is in view, looking at its centre. */
  fitToModel(): void {
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.01);
    // Fit the sphere inside the NARROWER of the vertical and horizontal fields of view (a portrait viewport is limited by its width).
    const halfVertical = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfHorizontal = Math.atan(Math.tan(halfVertical) * this.camera.aspect);
    const distance = (radius / Math.sin(Math.min(halfVertical, halfHorizontal))) * 1.05;

    // A pleasant 3/4 view from above, looking at the centre.
    const direction = new THREE.Vector3(1, 0.75, 1).normalize();
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = radius / 500;
    this.camera.far = distance + radius * 20;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(sphere.center);
    this.controls.maxDistance = distance * 10;
    this.controls.update(); // fires "change" -> render
    this.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.controls.removeEventListener("change", this.render);
    this.controls.dispose();
    this.clearModel();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers cap live WebGL contexts, so release it explicitly
    this.renderer.domElement.remove();
  }

  /** Free every GPU geometry and material of the current model. */
  private clearModel(): void {
    for (const child of [...this.modelGroup.children]) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      this.modelGroup.remove(child);
    }
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
    this.render();
  }

  /** One shared material per distinct colour (hundreds of elements, a handful of colours). */
  private materialFor(color: ElementMesh["color"]): THREE.MeshStandardMaterial {
    const key = color.join(",");
    let material = this.materials.get(key);
    if (!material) {
      const [r, g, b, a] = color;
      material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(r, g, b),
        flatShading: true, // normals derived per face: crisp building edges, and we need not store normals
        side: THREE.DoubleSide, // real-world IFC files often have inconsistent triangle winding
        transparent: a < 1,
        opacity: a,
        depthWrite: a >= 1,
      });
      this.materials.set(key, material);
    }
    return material;
  }

  private readonly handleResize = (): void => {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false); // false: size set by CSS, not by three.js
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.render();
  };

  private readonly render = (): void => {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  };
}
