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
 * BATCHING (the performance design). A model can have tens of thousands of elements, and three.js pays a per-mesh cost (a vertex array,
 * uniforms, a draw call) that made 21,000 separate meshes take seconds to set up and draw. So elements that LOOK THE SAME are merged into one
 * mesh: all the grey context, all the violations, all the passes. A table maps a triangle of a merged mesh back to its element, so
 * picking still returns the right element. When a status or the selection changes, only the batches whose members changed are rebuilt.
 *
 * Two VIEW MODES:
 *   "design"     (default) the model's own colours, so the building looks like the design; ONLY the flaws are red.
 *   "compliance" violation = red, checked and passing = green, everything else = translucent grey.
 * Violations also get dark edge lines (and numbered pins), so they stand out by shape and not by hue alone (red/green colour blindness).
 *
 * To read a design: soft shadows and a ground plane give depth, thin edge lines on the model's own surfaces show its shape, and a
 * horizontal CUT (setSectionFraction) slices the building so the inside (rooms, stairs, doors) is visible.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ElementMesh } from "@/lib/domain/types";
import { memberOfTriangle, sameMembers } from "./batching";

const MM_TO_M = 0.001;

export type ViewerStatus = "fail" | "pass";
export type ViewMode = "design" | "compliance";
export type CameraView = "3d" | "top" | "front";

const VIEW_DIRECTIONS: Record<CameraView, THREE.Vector3> = {
  "3d": new THREE.Vector3(1, 0.75, 1),
  top: new THREE.Vector3(0, 1, 0.001),
  front: new THREE.Vector3(0, 0, 1),
};

/** A numbered marker floating on an element that has a violation. */
export interface ViewerPin {
  elementId: string;
  number: number;
  label: string;
}

export interface ViewerCallbacks {
  /** Called when the user clicks the canvas: an element id, or null for empty space. */
  onPick?: (elementId: string | null) => void;
  onPickPin?: (elementId: string) => void;
  /** The browser took the GPU context away (a driver reset, too many tabs...). Three.js can recover when it is given back. */
  onContextLost?: () => void;
  onContextRestored?: () => void;
  /** The scene changed the cut height by itself (to reveal an element hidden inside the building). 5..100. */
  onSectionChange?: (percent: number) => void;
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
/** Outlines cost an edge computation and a draw call each, so a model with thousands of violations gets none (they are still red and listed). */
const MAX_FAIL_OUTLINES = 400;
/** Thin edge lines on the model's own surfaces cost an edge computation per triangle, so very large models go without them. */
const MAX_EDGE_TRIANGLES = 120_000;
const MAX_PINS = 60;
/** Hidden-pin tests ray-cast against the model; above this many triangles they are skipped (every pin then shows as visible). */
const MAX_OCCLUSION_TRIANGLES = 80_000;
/** When revealing an element the cut is placed this far (metres) above its top. */
const REVEAL_MARGIN_M = 0.4;
const EDGE_COLOR = 0x1e293b;

/** A click is a click (not the end of an orbit drag) if the pointer barely moved and was quick. */
const CLICK_MAX_MOVE_PX = 5;
const CLICK_MAX_MS = 500;

/** One element as the viewer holds it. The typed arrays are the caller's: they are read, never copied, until a batch is built. */
interface Entry {
  id: string;
  mesh: ElementMesh;
  isSpace: boolean;
  /** Bounds in model space (mm, IFC axes). */
  bounds: THREE.Box3;
}

/** How an element is drawn: the key of its batch. */
type BatchKey = string;

/** A merged mesh of elements that look the same. */
interface Batch {
  key: BatchKey;
  mesh: THREE.Mesh;
  /** Indices into `entries`, in the order they were merged. */
  members: number[];
  /** triStarts[k] = first triangle of member k inside the merged mesh; the last entry is the total. For finding an element from a triangle. */
  triStarts: Uint32Array;
  /** Picking order: 0 = solid elements, 1 = room volumes, 2 = everything else. */
  priority: 0 | 1 | 2;
  /** Thin lines along the sharp edges of the merged surfaces (only for the model's own colours, and only on models small enough). */
  edges: THREE.LineSegments | null;
}

interface PinView {
  pin: ViewerPin;
  element: HTMLButtonElement;
  /** Hidden behind other parts of the building from where the camera is now. */
  occluded: boolean;
  /** Where the pin sits: top centre of the element, in scene units (metres, Y up). */
  world: THREE.Vector3;
}

export class ViewerScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  private readonly controls: OrbitControls;
  private readonly modelGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();

  private entries: Entry[] = [];
  private readonly indexById = new Map<string, number>();
  private readonly batches = new Map<BatchKey, Batch>();
  private readonly ifcMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly statusMaterials: Record<string, THREE.MeshStandardMaterial>;
  private readonly overlays: THREE.LineSegments[] = []; // fail edges + selection outline
  // ONE material per kind of outline, shared by every outline (a material per outline made thousands of shader-program lookups).
  private readonly failEdgeMaterial = new THREE.LineBasicMaterial({ color: FAIL_EDGES });
  private readonly selectionMaterial = new THREE.LineBasicMaterial({ color: SELECTION_OUTLINE, depthTest: false });
  private readonly edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_COLOR, transparent: true, opacity: 0.4 });
  // The cut: everything above this horizontal plane is clipped (one plane shared by every material). Starts far above the model = no cut.
  private readonly sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  private readonly sectionPlanes = [this.sectionPlane];
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  private groundObjects: THREE.Object3D[] = [];
  private pinLayer: HTMLDivElement | null = null;
  private pinViews: PinView[] = [];
  private viewMode: ViewMode = "design";
  private edgesEnabled = false;
  private occlusionEnabled = false;
  private occlusionTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly occlusionRaycaster = new THREE.Raycaster();
  private sectionFraction = 1;
  private modelHeightRange: [number, number] = [0, 0]; // world Y of the model's lowest and highest point (metres)
  private showRooms = false;

  private statuses: ReadonlyMap<string, ViewerStatus> | null = null;
  private selectedIndex = -1;
  private disposed = false;
  private frameRequested = false;
  private pointerDown: { id: number; x: number; y: number; time: number } | null = null;

  /** Throws if WebGL is unavailable: the caller shows a friendly message. */
  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: ViewerCallbacks = {},
  ) {
    // alpha: true -> transparent canvas, so the page's own (light/dark) background shows through.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true; // the cut uses per-material planes, so that shadows are cut too
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.setAttribute("aria-label", "3D view of the building model. Drag to orbit, scroll to zoom, right-drag to pan, click an element to select it.");
    container.appendChild(this.renderer.domElement);

    // IFC (X east, Y north, Z up, mm)  ->  three.js (X, Y up, Z, metres): rotate -90 degrees about X and scale.
    this.modelGroup.rotation.x = -Math.PI / 2;
    this.modelGroup.scale.setScalar(MM_TO_M);
    this.scene.add(this.modelGroup);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.1));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03; // pushes the shadow lookup off the surface: no striped self-shadowing on flat faces
    this.sun.position.set(30, 60, 40);
    this.scene.add(this.sun, this.sun.target);
    this.edgeMaterial.clippingPlanes = this.sectionPlanes;
    this.failEdgeMaterial.clippingPlanes = this.sectionPlanes;
    this.selectionMaterial.clippingPlanes = this.sectionPlanes;

    const solid = (color: number) => this.clipped(new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide }));
    const glass = (color: number, opacity: number) =>
      this.clipped(new THREE.MeshStandardMaterial({ color, flatShading: true, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false }));
    this.statusMaterials = {
      fail: solid(RED),
      pass: solid(GREEN),
      context: glass(GREY, 0.16), // everything no rule evaluated: visible but out of the way
      spaceFail: glass(RED, 0.45),
      spacePass: glass(GREEN, 0.3),
      spaceContext: glass(0x38bdf8, 0.25),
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
    canvas.addEventListener("pointercancel", this.clearPointer);
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(container);
    this.handleResize();
  }

  /** Replace the displayed model. Disposes the previous one first, and resets statuses and selection. */
  setModel(meshes: readonly ElementMesh[], spaceMeshes: readonly ElementMesh[] = []): void {
    this.clearModel();
    const add = (mesh: ElementMesh, isSpace: boolean) => {
      this.indexById.set(mesh.elementId, this.entries.length);
      this.entries.push({ id: mesh.elementId, mesh, isSpace, bounds: boundsOf(mesh.positions) });
    };
    for (const mesh of meshes) add(mesh, false);
    for (const mesh of spaceMeshes) add(mesh, true);
    let triangles = 0;
    for (const mesh of meshes) triangles += mesh.indices.length / 3;
    this.edgesEnabled = triangles <= MAX_EDGE_TRIANGLES;
    this.occlusionEnabled = triangles <= MAX_OCCLUSION_TRIANGLES;
    this.prepareStage();
    this.setSectionFraction(1);
    this.refreshAppearance();
    this.fitToModel("3d");
  }

  setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.viewMode = mode;
    this.refreshAppearance();
  }

  setShowRooms(show: boolean): void {
    if (show === this.showRooms) return;
    this.showRooms = show;
    this.refreshAppearance();
  }

  /**
   * Cut the building horizontally. 1 = whole building; 0.5 = everything above half of the model's height is removed (roofs, upper floors),
   * so the rooms, stairs and doors inside can be seen. Shadows are cut too, so a removed roof does not still darken the rooms.
   */
  setSectionFraction(fraction: number): void {
    this.sectionFraction = Math.min(1, Math.max(0, fraction));
    const [low, high] = this.modelHeightRange;
    this.sectionPlane.constant = this.sectionFraction >= 0.999 ? 1e6 : low + (high - low) * this.sectionFraction;
    this.requestRender();
  }

  /** Numbered markers on the violating elements (HTML buttons over the canvas, so they are keyboard-reachable and readable by screen readers). */
  setPins(pins: readonly ViewerPin[]): void {
    this.clearPins();
    const layer = document.createElement("div");
    layer.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    this.container.appendChild(layer);
    this.pinLayer = layer;
    this.modelGroup.updateMatrixWorld(true);
    for (const pin of pins.slice(0, MAX_PINS)) {
      const index = this.indexById.get(pin.elementId);
      if (index === undefined) continue;
      const { bounds } = this.entries[index];
      const world = new THREE.Vector3((bounds.min.x + bounds.max.x) / 2, (bounds.min.y + bounds.max.y) / 2, bounds.max.z).applyMatrix4(this.modelGroup.matrixWorld);
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = String(pin.number);
      element.title = pin.label;
      element.setAttribute("aria-label", `Finding ${pin.label}. Locate this element.`);
      element.dataset.pin = pin.elementId;
      element.style.cssText =
        "position:absolute;left:0;top:0;pointer-events:auto;cursor:pointer;min-width:22px;height:22px;padding:0 5px;border-radius:11px;" +
        "background:#dc2626;color:#fff;font:600 12px/22px system-ui,sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)";
      element.addEventListener("click", () => this.callbacks.onPickPin?.(pin.elementId));
      layer.appendChild(element);
      this.pinViews.push({ pin, element, occluded: false, world });
    }
    this.updatePins();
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
    this.selectedIndex = elementId !== null ? (this.indexById.get(elementId) ?? -1) : -1;
    this.refreshAppearance();
  }

  /** Move the camera to look at the selected element, keeping the current viewing direction. */
  focusSelected(): void {
    const entry = this.entries[this.selectedIndex];
    if (!entry) return;
    const revealed = this.revealSelected(); // may lower the cut; then show more of the surroundings so the element is seen in its context
    const sphere = this.worldSphere(entry.bounds);
    const radius = Math.max(sphere.radius, 0.05);
    const direction = this.camera.position.clone().sub(this.controls.target);
    if (direction.lengthSq() === 0) direction.set(1, 0.75, 1);
    direction.normalize();
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * (revealed ? 4 : 2.2); // leave room to see the surroundings
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = Math.min(this.camera.near, radius / 50);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(sphere.center);
    this.controls.update(); // fires "change" -> render
    this.requestRender();
  }

  /**
   * If the selected element is hidden (cut away, or inside the building behind a roof or upper floor), lower the cut to just above it so it
   * can be seen. The scene tells the UI, so the slider follows.
   */
  private revealSelected(): boolean {
    const entry = this.entries[this.selectedIndex];
    if (!entry) return false;
    this.modelGroup.updateMatrixWorld(true);
    const box = entry.bounds.clone().applyMatrix4(this.modelGroup.matrixWorld);
    const above = box.max.y > this.sectionPlane.constant;
    const hidden = above || (this.occlusionEnabled && this.isOccluded(box.getCenter(new THREE.Vector3()), entry.id));
    if (!hidden) return false;
    const [low, high] = this.modelHeightRange;
    if (high <= low) return false;
    const fraction = Math.min(1, Math.max(0.05, (box.max.y + REVEAL_MARGIN_M - low) / (high - low)));
    this.setSectionFraction(fraction);
    this.callbacks.onSectionChange?.(Math.round(this.sectionFraction * 100));
    return true;
  }

  /** Is something solid between the camera and this point? `ownId`'s own surfaces do not count. */
  private isOccluded(point: THREE.Vector3, ownId: string): boolean {
    const origin = this.camera.position;
    const distance = origin.distanceTo(point);
    if (distance < 1e-6) return false;
    this.occlusionRaycaster.set(origin, point.clone().sub(origin).normalize());
    this.occlusionRaycaster.far = distance;
    const solid = [...this.batches.values()].filter((batch) => batch.priority === 0);
    const hits = this.occlusionRaycaster.intersectObjects(
      solid.map((batch) => batch.mesh),
      false,
    );
    for (const hit of hits) {
      if (hit.faceIndex === undefined || hit.faceIndex === null || hit.point.y > this.sectionPlane.constant + 1e-6) continue; // cut away: not in the way
      const batch = solid.find((candidate) => candidate.mesh === hit.object)!;
      const id = this.entries[batch.members[memberOfTriangle(batch.triStarts, hit.faceIndex)]].id;
      if (id !== ownId && hit.distance < distance - 0.25) return true; // 0.25 m: a door recessed in its wall is not 'behind' the wall
    }
    return false;
  }

  /** Move the camera so the whole model is in view, looking at its centre. */
  fitToModel(view?: CameraView): void {
    // Only drawable elements frame the view: room volumes sit inside them, so they would not change the result anyway.
    const box = new THREE.Box3();
    for (const entry of this.entries) if (!entry.isSpace) box.union(entry.bounds);
    if (box.isEmpty()) for (const entry of this.entries) box.union(entry.bounds);
    if (box.isEmpty()) return;
    const sphere = this.worldSphere(box);
    const radius = Math.max(sphere.radius, 0.01);
    // Fit the sphere inside the NARROWER of the vertical and horizontal fields of view (a portrait viewport is limited by its width).
    const halfVertical = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const halfHorizontal = Math.atan(Math.tan(halfVertical) * this.camera.aspect);
    const distance = (radius / Math.sin(Math.min(halfVertical, halfHorizontal))) * 1.05;

    const direction = view ? VIEW_DIRECTIONS[view].clone() : this.camera.position.clone().sub(this.controls.target);
    if (direction.lengthSq() < 1e-9) direction.copy(VIEW_DIRECTIONS["3d"]);
    direction.normalize();
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = radius / 500;
    this.camera.far = distance + radius * 20;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(sphere.center);
    this.controls.maxDistance = distance * 10;
    this.controls.update(); // fires "change" -> render
    this.requestRender();
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, this.camera.near * 2, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(offset.setLength(distance));
    this.controls.update();
    this.requestRender();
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
    canvas.removeEventListener("pointercancel", this.clearPointer);
    canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);
    this.clearModel();
    for (const material of Object.values(this.statusMaterials)) material.dispose();
    this.failEdgeMaterial.dispose();
    this.selectionMaterial.dispose();
    this.edgeMaterial.dispose();
    this.clearPins();
    if (this.occlusionTimer !== null) clearTimeout(this.occlusionTimer);
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers cap live WebGL contexts, so release it explicitly
    canvas.remove();
  }

  // ---- appearance ---------------------------------------------------------------------------------------------

  private glowing(color: number): THREE.MeshStandardMaterial {
    return this.clipped(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, flatShading: true, side: THREE.DoubleSide }));
  }

  /** Every surface material takes part in the cut (including its shadow). */
  private clipped<T extends THREE.Material>(material: T): T {
    material.clippingPlanes = this.sectionPlanes;
    material.clipShadows = true;
    return material;
  }

  /** The batch an element belongs to, or null if it is not drawn (a room volume nothing evaluated). */
  private batchKeyOf(index: number): BatchKey | null {
    const entry = this.entries[index];
    const selected = index === this.selectedIndex;
    const status = this.statuses?.get(entry.id);
    if (entry.isSpace) {
      if (status === "fail") return "spaceFail";
      if (status === "pass" && (selected || this.viewMode === "compliance")) return "spacePass";
      return this.showRooms || selected ? "spaceContext" : null;
    }
    if (this.statuses === null) {
      return `ifc:${entry.mesh.color.join(",")}`;
    }
    if (status === undefined) {
      if (this.viewMode === "design") return `ifc:${entry.mesh.color.join(",")}`;
      return selected ? "selectedContext" : "context";
    }
    if (this.viewMode === "design") {
      // The design as modelled; only flaws are coloured. A passing element keeps its own colour (a selection shows as an outline).
      if (status === "fail") return selected ? "selectedFail" : "fail";
      return `ifc:${entry.mesh.color.join(",")}`;
    }
    if (selected) return status === "fail" ? "selectedFail" : "selectedPass";
    return status;
  }

  private priorityOf(key: BatchKey): 0 | 1 | 2 {
    if (key === "fail" || key === "pass" || key === "selectedFail" || key === "selectedPass" || key.startsWith("ifc:")) return 0;
    if (key === "spaceFail" || key === "spacePass" || key === "spaceContext") return 1;
    return 2;
  }

  private materialFor(key: BatchKey): THREE.MeshStandardMaterial {
    if (key.startsWith("ifc:")) return this.ifcMaterialFor(key.slice(4).split(",").map(Number) as ElementMesh["color"]);
    return this.statusMaterials[key];
  }

  /** Re-sort the elements into batches after statuses or selection changed, rebuilding only the batches whose members changed. */
  private refreshAppearance(): void {
    const groups = new Map<BatchKey, number[]>();
    for (let i = 0; i < this.entries.length; i++) {
      const key = this.batchKeyOf(i);
      if (key === null) continue;
      const list = groups.get(key);
      if (list) list.push(i);
      else groups.set(key, [i]);
    }

    for (const [key, batch] of [...this.batches]) {
      if (!groups.has(key)) this.removeBatch(key, batch);
    }
    for (const [key, members] of groups) {
      const existing = this.batches.get(key);
      if (existing && sameMembers(existing.members, members)) continue; // nothing changed for this batch
      if (existing) this.removeBatch(key, existing);
      this.addBatch(key, members);
    }

    this.rebuildOverlays();
    this.requestRender();
  }

  private addBatch(key: BatchKey, members: number[]): void {
    let vertexCount = 0;
    let indexCount = 0;
    for (const i of members) {
      vertexCount += this.entries[i].mesh.positions.length / 3;
      indexCount += this.entries[i].mesh.indices.length;
    }
    const positions = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(indexCount);
    const triStarts = new Uint32Array(members.length + 1);
    let vertexOffset = 0;
    let indexOffset = 0;
    members.forEach((i, k) => {
      const { positions: p, indices: ix } = this.entries[i].mesh;
      triStarts[k] = indexOffset / 3;
      positions.set(p, vertexOffset * 3);
      for (let j = 0; j < ix.length; j++) indices[indexOffset + j] = ix[j] + vertexOffset;
      vertexOffset += p.length / 3;
      indexOffset += ix.length;
    });
    triStarts[members.length] = indexOffset / 3;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const material = this.materialFor(key);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = key === "context" || key.startsWith("ifc:") ? 0 : 1; // coloured elements draw after the translucent context
    mesh.castShadow = !material.transparent; // glass and room volumes let the light through
    mesh.receiveShadow = !material.transparent;
    this.modelGroup.add(mesh);
    let edges: THREE.LineSegments | null = null;
    if (key.startsWith("ifc:") && this.edgesEnabled) {
      edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 35), this.edgeMaterial); // only real corners, not triangle diagonals
      edges.renderOrder = 1;
      this.modelGroup.add(edges);
    }
    this.batches.set(key, { key, mesh, members, triStarts, priority: this.priorityOf(key), edges });
  }

  private removeBatch(key: BatchKey, batch: Batch): void {
    if (batch.edges) {
      batch.edges.removeFromParent();
      batch.edges.geometry.dispose(); // the shared line material is disposed once, in dispose()
    }
    batch.mesh.geometry.dispose();
    this.modelGroup.remove(batch.mesh);
    this.batches.delete(key);
  }

  private rebuildOverlays(): void {
    this.clearOverlays();
    const addOutline = (index: number, material: THREE.LineBasicMaterial) => {
      const { mesh } = this.entries[index];
      // A temporary geometry that merely points at the element's own arrays (no copy); EdgesGeometry makes its own lines from it.
      const source = new THREE.BufferGeometry();
      source.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
      source.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(source, 30), material); // only real corners, not triangle diagonals
      source.dispose();
      lines.renderOrder = 2;
      this.modelGroup.add(lines);
      this.overlays.push(lines);
    };
    // Outlines on violations are an extra cue (not colour alone).
    if (this.statuses) {
      let drawn = 0;
      for (const [id, status] of this.statuses) {
        const index = this.indexById.get(id);
        if (status !== "fail" || index === undefined || this.entries[index].isSpace) continue;
        if (++drawn > MAX_FAIL_OUTLINES) break;
        addOutline(index, this.failEdgeMaterial);
      }
    }
    if (this.selectedIndex >= 0 && this.batchKeyOf(this.selectedIndex) !== null) addOutline(this.selectedIndex, this.selectionMaterial); // visible even behind walls
  }

  private clearOverlays(): void {
    for (const lines of this.overlays) {
      lines.removeFromParent();
      lines.geometry.dispose(); // the (shared) line materials are disposed once, in dispose()
    }
    this.overlays.length = 0;
  }

  /** One shared material per distinct file colour (hundreds of elements, a handful of colours). */
  private ifcMaterialFor(color: ElementMesh["color"]): THREE.MeshStandardMaterial {
    const key = color.join(",");
    let material = this.ifcMaterials.get(key);
    if (!material) {
      const [r, g, b, a] = color;
      material = this.clipped(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(r, g, b),
          flatShading: true, // normals derived per face: crisp building edges, and we need not store normals
          side: THREE.DoubleSide, // real-world IFC files often have inconsistent triangle winding
          transparent: a < 1,
          opacity: a,
          depthWrite: a >= 1,
          roughness: 0.85,
          metalness: 0,
        }),
      );
      this.ifcMaterials.set(key, material);
    }
    return material;
  }

  /** Free every GPU geometry and per-model material of the current model. */
  private clearModel(): void {
    this.clearOverlays();
    this.clearPins();
    this.clearStage();
    for (const [key, batch] of [...this.batches]) this.removeBatch(key, batch);
    for (const material of this.ifcMaterials.values()) material.dispose();
    this.ifcMaterials.clear();
    this.entries = [];
    this.indexById.clear();
    this.statuses = null;
    this.selectedIndex = -1;
    this.requestRender();
  }

  /** A model-space box (mm) as a bounding sphere in the scene's units (metres, Y up). */
  private worldSphere(box: THREE.Box3): THREE.Sphere {
    this.modelGroup.updateMatrixWorld(true);
    return box.clone().applyMatrix4(this.modelGroup.matrixWorld).getBoundingSphere(new THREE.Sphere());
  }

  // ---- stage: ground, shadows, pins ---------------------------------------------------------------------------

  /** World-space box (metres, Y up) of the drawable model. */
  private worldBox(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const entry of this.entries) if (!entry.isSpace) box.union(entry.bounds);
    if (box.isEmpty()) for (const entry of this.entries) box.union(entry.bounds);
    this.modelGroup.updateMatrixWorld(true);
    return box.isEmpty() ? box : box.applyMatrix4(this.modelGroup.matrixWorld);
  }

  /** Ground shadow + faint grid under the model, and the sun's shadow frustum sized to the model. */
  private prepareStage(): void {
    this.clearStage();
    const box = this.worldBox();
    if (box.isEmpty()) return;
    this.modelHeightRange = [box.min.y, box.max.y];
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.5);

    const direction = new THREE.Vector3(0.5, 1, 0.6).normalize();
    this.sun.position.copy(sphere.center).addScaledVector(direction, radius * 3);
    this.sun.target.position.copy(sphere.center);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -radius * 1.1;
    camera.right = camera.top = radius * 1.1;
    camera.near = 0.1;
    camera.far = radius * 8;
    camera.updateProjectionMatrix();

    const size = Math.ceil(radius * 6);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity: 0.25 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(sphere.center.x, box.min.y - 0.01, sphere.center.z);
    ground.receiveShadow = true;
    const cell = size > 100 ? size / 100 : 1;
    const grid = new THREE.GridHelper(size, Math.round(size / cell), 0x94a3b8, 0x94a3b8);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.25;
    grid.position.set(sphere.center.x, box.min.y - 0.02, sphere.center.z);
    this.scene.add(ground, grid);
    this.groundObjects = [ground, grid];
  }

  private clearStage(): void {
    for (const object of this.groundObjects) {
      object.removeFromParent();
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material?.dispose());
    }
    this.groundObjects = [];
  }

  private clearPins(): void {
    this.pinLayer?.remove();
    this.pinLayer = null;
    this.pinViews = [];
  }

  /** Move every pin to where its element is on screen. Called after each draw. */
  private updatePins(): void {
    if (this.pinViews.length === 0) return;
    const { clientWidth: width, clientHeight: height } = this.container;
    const selectedId = this.entries[this.selectedIndex]?.id;
    const cutY = this.sectionPlane.constant;
    for (const { pin, element, world, occluded } of this.pinViews) {
      const point = world.clone().project(this.camera);
      const visible = point.z < 1 && Math.abs(point.x) <= 1.05 && Math.abs(point.y) <= 1.05 && world.y <= cutY;
      element.style.display = visible ? "" : "none";
      if (!visible) continue;
      element.style.transform = `translate(${((point.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-point.y * 0.5 + 0.5) * height).toFixed(1)}px) translate(-50%, -100%)`;
      const selected = pin.elementId === selectedId;
      element.style.borderColor = selected ? "#2563eb" : "#fff";
      element.style.zIndex = selected ? "2" : "1";
      element.style.opacity = occluded ? "0.55" : "1";
      element.style.borderStyle = occluded ? "dashed" : "solid";
      element.title = occluded ? `${pin.label} (inside the building: lower the Cut height to see it)` : pin.label;
      element.setAttribute("aria-pressed", String(selected));
    }
  }

  // ---- picking ------------------------------------------------------------------------------------------------

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDown = event.isPrimary && event.button === 0
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
      : null;
  };

  private readonly clearPointer = (): void => { this.pointerDown = null; };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const down = this.pointerDown;
    this.pointerDown = null;
    if (!down || event.pointerId !== down.id) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (moved > CLICK_MAX_MOVE_PX || event.timeStamp - down.time > CLICK_MAX_MS) return; // that was an orbit/pan drag
    this.callbacks.onPick?.(this.pick(event.clientX, event.clientY));
  };

  /**
   * The element under a screen point, in this order of priority (within a class, the nearest hit wins):
   *   0. a checked SOLID element (door, window, wall...): a door inside a room must be pickable although the room's translucent
   *      volume is nearer to the camera;
   *   1. a checked room volume;
   *   2. anything else visible (grey context).
   * Without this, a translucent wall or room in front of a red door would swallow the click.
   */
  private pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    this.modelGroup.updateMatrixWorld(true);
    const all = [...this.batches.values()];
    const priorities = this.showRooms ? [1, 0, 2] : [0, 1, 2];
    for (const priority of priorities) {
      const candidates = all.filter((batch) => batch.priority === priority);
      const hit = this.raycaster
        .intersectObjects(
          candidates.map((batch) => batch.mesh),
          false,
        )
        .find((candidate) => candidate.point.y <= this.sectionPlane.constant + 1e-6); // a part cut away cannot be clicked
      if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) continue;
      const batch = candidates.find((candidate) => candidate.mesh === hit.object)!;
      return this.entries[batch.members[memberOfTriangle(batch.triStarts, hit.faceIndex)]].id;
    }
    return null;
  }

  // ---- GPU context loss ---------------------------------------------------------------------------------------

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault(); // without this the browser never gives the context back
    this.callbacks.onContextLost?.();
  };

  private readonly handleContextRestored = (): void => {
    // three.js re-creates its GPU state by itself on restore, and re-uploads geometry the next time it is drawn.
    this.render();
    this.callbacks.onContextRestored?.();
  };

  // ---- layout and drawing -------------------------------------------------------------------------------------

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

  /** Draw now. Used where a frame must exist immediately (the orbit controls call it on every change). */
  private readonly render = (): void => {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    this.updatePins();
    this.scheduleOcclusion();
  };

  /** Hidden-pin test, run once the camera has been still for a moment (it ray-casts, so not on every frame of an orbit). */
  private scheduleOcclusion(): void {
    if (!this.occlusionEnabled || this.pinViews.length === 0) return;
    if (this.occlusionTimer !== null) clearTimeout(this.occlusionTimer);
    this.occlusionTimer = setTimeout(() => {
      this.occlusionTimer = null;
      if (this.disposed) return;
      this.modelGroup.updateMatrixWorld(true);
      let changed = false;
      for (const view of this.pinViews) {
        const occluded = view.world.y <= this.sectionPlane.constant && this.isOccluded(view.world, view.pin.elementId);
        if (occluded !== view.occluded) {
          view.occluded = occluded;
          changed = true;
        }
      }
      if (changed) this.updatePins();
    }, 150);
  }

  /**
   * Ask for a redraw. Many requests in the same moment (a new model, then its colours, then the selection) become ONE draw on the next
   * animation frame. Before this, loading a model drew the whole scene three or four times in a row.
   */
  private readonly requestRender = (): void => {
    if (this.disposed || this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.render();
    });
  };
}

/** Axis-aligned bounds of a flat xyz array. */
function boundsOf(positions: Float32Array): THREE.Box3 {
  const box = new THREE.Box3();
  if (positions.length === 0) return box;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return box.set(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
}
