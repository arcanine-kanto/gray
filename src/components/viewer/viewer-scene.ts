/**
 * The three.js scene, as a plain class with an explicit lifecycle (no React inside).
 *
 *   new ViewerScene(container, callbacks) -> setModel(...) -> setStatuses(...) / setSelected(...) -> ... -> dispose()
 *
 * Why a class: GPU resources (geometries, materials, the WebGL context) are not garbage-collected.
 * Keeping creation and disposal in one readable place makes "no memory leaks when a new file is loaded"
 * easy to see and to explain.
 *
 * Data arrives in IFC axes (Z up) and millimetres. `modelGroup` converts to three.js conventions
 * (Y up, metres) with ONE transform, so the data itself is never rewritten.
 *
 * Colours (compliance view): violation = red, checked and passing = green, everything else = translucent grey.
 * Violations also get dark edge lines, so they stand out by shape and not by hue alone (red/green colour blindness).
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ElementMesh } from "@/lib/domain/types";

const MM_TO_M = 0.001;

export type ViewerStatus = "fail" | "pass";

export interface ViewerCallbacks {
  /** Called when the user clicks the canvas: an element id, or null for empty space. */
  onPick?: (elementId: string | null) => void;
}

/** True if this browser can create a WebGL context. Browser-only (touches `document`). */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const RED = 0xdc2626;
const GREEN = 0x16a34a;
const GREY = 0x94a3b8;
const SELECTION_OUTLINE = 0x2563eb;
const FAIL_EDGES = 0x450a0a;

/** A click is a click (not the end of an orbit drag) if the pointer barely moved and was quick. */
const CLICK_MAX_MOVE_PX = 5;
const CLICK_MAX_MS = 500;

export class ViewerScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private readonly modelGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();

  /** element id -> its mesh object (drawable elements and spaces). */
  private readonly objects = new Map<string, THREE.Mesh>();
  private readonly spaceIds = new Set<string>();
  private readonly ifcMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly statusMaterials: Record<string, THREE.MeshStandardMaterial>;
  private readonly overlays: THREE.LineSegments[] = []; // fail edges + selection outline: rebuilt when statuses/selection change

  private statuses: ReadonlyMap<string, ViewerStatus> | null = null;
  private selectedId: string | null = null;
  private disposed = false;
  private pointerDown: { x: number; y: number; time: number } | null = null;

  /** Throws if WebGL is unavailable: the caller shows a friendly message. */
  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: ViewerCallbacks = {},
  ) {
    // alpha: true -> transparent canvas, so the page's own (light/dark) background shows through.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", "3D view of the building model. Drag to orbit, scroll to zoom, right-drag to pan, click an element to select it.");
    container.appendChild(this.renderer.domElement);

    // IFC (X east, Y north, Z up, mm)  ->  three.js (X, Y up, Z, metres): rotate -90 degrees about X and scale.
    this.modelGroup.rotation.x = -Math.PI / 2;
    this.modelGroup.scale.setScalar(MM_TO_M);
    this.scene.add(this.modelGroup);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 60, 40);
    this.scene.add(sun);

    const solid = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide });
    const glass = (color: number, opacity: number) =>
      new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false });
    this.statusMaterials = {
      fail: solid(RED),
      pass: solid(GREEN),
      context: glass(GREY, 0.16), // everything no rule evaluated: visible but out of the way
      spaceFail: glass(RED, 0.45),
      spacePass: glass(GREEN, 0.3),
      // Selected: same hue, but glowing (emissive) and fully opaque.
      selectedFail: this.glowing(RED),
      selectedPass: this.glowing(GREEN),
      selectedContext: this.glowing(GREY),
    };

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Render only when something changes (orbit, resize, new model): no continuous animation loop, so an idle tab costs nothing.
    this.controls.addEventListener("change", this.render);

    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointerup", this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
    this.handleResize();
  }

  /** Replace the displayed model. Disposes the previous one first, and resets statuses and selection. */
  setModel(meshes: readonly ElementMesh[], spaceMeshes: readonly ElementMesh[] = []): void {
    this.clearModel();
    const add = (mesh: ElementMesh, isSpace: boolean) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingSphere();
      const object = new THREE.Mesh(geometry, this.ifcMaterialFor(mesh.color));
      object.userData.elementId = mesh.elementId;
      object.userData.ifcColor = mesh.color;
      this.modelGroup.add(object);
      this.objects.set(mesh.elementId, object);
      if (isSpace) this.spaceIds.add(mesh.elementId);
    };
    for (const mesh of meshes) add(mesh, false);
    for (const mesh of spaceMeshes) add(mesh, true);
    this.refreshAppearance();
    this.fitToModel();
  }

  /**
   * Colour the model by compliance. `null` = no check yet: show the file's own colours and hide room volumes.
   * Elements missing from the map are "not evaluated by any rule" and become translucent grey context.
   */
  setStatuses(statuses: ReadonlyMap<string, ViewerStatus> | null): void {
    this.statuses = statuses;
    this.refreshAppearance();
  }

  setSelected(elementId: string | null): void {
    this.selectedId = elementId && this.objects.has(elementId) ? elementId : null;
    this.refreshAppearance();
  }

  /** Move the camera to look at the selected element, keeping the current viewing direction. */
  focusSelected(): void {
    const object = this.selectedId ? this.objects.get(this.selectedId) : undefined;
    if (!object) return;
    this.modelGroup.updateMatrixWorld(true);
    const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.05);
    const direction = this.camera.position.clone().sub(this.controls.target);
    if (direction.lengthSq() === 0) direction.set(1, 0.75, 1);
    direction.normalize();
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 2.2; // leave room to see the surroundings
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = Math.min(this.camera.near, radius / 50);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(sphere.center);
    this.controls.update(); // fires "change" -> render
    this.render();
  }

  /** Move the camera so the whole model is in view, looking at its centre. */
  fitToModel(): void {
    this.modelGroup.updateMatrixWorld(true);
    // Only drawable elements frame the view: room volumes sit inside them, so they would not change the result anyway.
    const box = new THREE.Box3();
    for (const [id, object] of this.objects) if (!this.spaceIds.has(id)) box.expandByObject(object);
    if (box.isEmpty()) box.setFromObject(this.modelGroup);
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
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    this.clearModel();
    for (const material of Object.values(this.statusMaterials)) material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers cap live WebGL contexts, so release it explicitly
    canvas.remove();
  }

  // ---- appearance ---------------------------------------------------------------------------------------------

  private glowing(color: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, flatShading: true, side: THREE.DoubleSide });
  }

  /** Material and visibility of one element, from its status and selection. */
  private appearanceOf(id: string): { material: THREE.Material; visible: boolean } {
    const object = this.objects.get(id)!;
    const isSpace = this.spaceIds.has(id);
    const selected = id === this.selectedId;
    if (this.statuses === null) {
      // No check yet: the file's own colours. Room volumes would fill the building, so they stay hidden.
      return { material: this.ifcMaterialFor(object.userData.ifcColor), visible: !isSpace };
    }
    const status = this.statuses.get(id);
    if (status === undefined) {
      // Not evaluated by any rule. A room volume that nothing checked is hidden; other elements stay as faint context.
      return { material: selected ? this.statusMaterials.selectedContext : this.statusMaterials.context, visible: !isSpace || selected };
    }
    if (isSpace) return { material: status === "fail" ? this.statusMaterials.spaceFail : this.statusMaterials.spacePass, visible: true };
    const key = status === "fail" ? (selected ? "selectedFail" : "fail") : selected ? "selectedPass" : "pass";
    return { material: this.statusMaterials[key], visible: true };
  }

  /** Re-apply materials, visibility and overlay lines after statuses or selection changed. */
  private refreshAppearance(): void {
    for (const [id, object] of this.objects) {
      const { material, visible } = this.appearanceOf(id);
      object.material = material;
      object.visible = visible;
      object.renderOrder = this.statuses?.get(id) ? 1 : 0; // coloured elements draw after the translucent context
    }
    this.rebuildOverlays();
    this.render();
  }

  private rebuildOverlays(): void {
    this.clearOverlays();
    const addOutline = (id: string, color: number, depthTest: boolean) => {
      const object = this.objects.get(id);
      if (!object || !object.visible) return;
      const lines = new THREE.LineSegments(
        new THREE.EdgesGeometry(object.geometry, 30), // only real corners, not triangle diagonals
        new THREE.LineBasicMaterial({ color, depthTest }),
      );
      lines.renderOrder = 2;
      object.add(lines); // child of the mesh: inherits its transform
      this.overlays.push(lines);
    };
    if (this.statuses) for (const [id, status] of this.statuses) if (status === "fail" && !this.spaceIds.has(id)) addOutline(id, FAIL_EDGES, true);
    if (this.selectedId) addOutline(this.selectedId, SELECTION_OUTLINE, false); // visible even behind walls
  }

  private clearOverlays(): void {
    for (const lines of this.overlays) {
      lines.removeFromParent();
      lines.geometry.dispose();
      (lines.material as THREE.Material).dispose();
    }
    this.overlays.length = 0;
  }

  /** One shared material per distinct file colour (hundreds of elements, a handful of colours). */
  private ifcMaterialFor(color: ElementMesh["color"]): THREE.MeshStandardMaterial {
    const key = color.join(",");
    let material = this.ifcMaterials.get(key);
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
      this.ifcMaterials.set(key, material);
    }
    return material;
  }

  /** Free every GPU geometry and per-model material of the current model. */
  private clearModel(): void {
    this.clearOverlays();
    for (const object of this.objects.values()) {
      object.geometry.dispose();
      this.modelGroup.remove(object);
    }
    this.objects.clear();
    this.spaceIds.clear();
    for (const material of this.ifcMaterials.values()) material.dispose();
    this.ifcMaterials.clear();
    this.statuses = null;
    this.selectedId = null;
    this.render();
  }

  // ---- picking ------------------------------------------------------------------------------------------------

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDown = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (moved > CLICK_MAX_MOVE_PX || event.timeStamp - down.time > CLICK_MAX_MS) return; // that was an orbit/pan drag
    this.callbacks.onPick?.(this.pick(event.clientX, event.clientY));
  };

  /**
   * The element under a screen point, in this order of priority:
   *   1. a checked SOLID element (door, window, wall...): a door inside a room must be pickable although the room's translucent
   *      volume is nearer to the camera;
   *   2. a checked room volume;
   *   3. anything else visible (grey context).
   * Without 1 and 2, a translucent wall or room in front of a red door would swallow the click.
   */
  private pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    this.modelGroup.updateMatrixWorld(true);
    // Raycaster ignores `visible`, so filter hidden objects (e.g. room volumes) ourselves.
    const visible = [...this.objects.values()].filter((o) => o.visible);
    const checked = visible.filter((o) => this.statuses?.has(o.userData.elementId));
    const checkedHits = this.raycaster.intersectObjects(checked, false); // nearest first
    const isSpace = (hit: THREE.Intersection) => this.spaceIds.has(hit.object.userData.elementId);
    const hit = checkedHits.find((h) => !isSpace(h)) ?? checkedHits[0] ?? this.raycaster.intersectObjects(visible, false)[0];
    return hit ? (hit.object.userData.elementId as string) : null;
  }

  // ---- layout -------------------------------------------------------------------------------------------------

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
