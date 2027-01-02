"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Board, Box, Point, PreviewScene, Rod, Segment } from "@/preview/scene";
import styles from "./preview.module.css";

/** Mid tones that show up on both the light and the dark page. The labels repeat what they mean. */
const colors = {
  wood: "#c89f6f",
  /** Every second strip, so that the joints are visible. */
  woodAlternate: "#b48655",
  grain: "#7d5831",
  rod: "#8b98a5",
  wall: "#a39e94",
  line: "#857d70",
  fail: "#d6453b",
  unknown: "#d08a00",
};

/** From the front, a little to the right and above. */
const VIEW_DIRECTION = new Vector3(0.35, 0.55, 1).normalize();
const FIELD_OF_VIEW = 35;
const LABEL_ROOM_PX = 90;

/** How far back the camera must be for every corner to be in view. */
function fitDistance(
  { center, corners }: PreviewScene["bounds"],
  frame: { width: number; height: number },
): number {
  // Labels keep their size when the frame is small, so they need the same room in any frame.
  const usableWidth = Math.max(frame.width - LABEL_ROOM_PX, frame.width / 2);
  const aspect = usableWidth / frame.height;
  const right = new Vector3(0, 1, 0).cross(VIEW_DIRECTION).normalize();
  const up = VIEW_DIRECTION.clone().cross(right);
  const halfHeight = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW) / 2);
  const needed = corners.map((corner) => {
    const offset = new Vector3(...corner).sub(new Vector3(...center));
    const sideways = Math.abs(offset.dot(right)) / (halfHeight * aspect);
    const upward = Math.abs(offset.dot(up)) / halfHeight;
    return offset.dot(VIEW_DIRECTION) + Math.max(sideways, upward);
  });
  return Math.max(...needed) * 1.05;
}

interface View {
  turn: (angle: number) => void;
  tilt: (angle: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
}

/**
 * Turning and zooming. The view only ever moves while the user moves it: there is
 * no spin, glide or animated reset, so there is nothing to turn off for people
 * who prefer reduced motion.
 */
function Controls({
  bounds,
  viewRef,
}: {
  bounds: PreviewScene["bounds"];
  viewRef: RefObject<View | null>;
}) {
  const get = useThree((state) => state.get);
  const controls = useRef<OrbitControls>(null);

  useEffect(() => {
    const { camera, gl, size, invalidate } = get();
    if (!(camera instanceof PerspectiveCamera)) return;
    const { center } = bounds;
    const distance = fitDistance(bounds, size);
    camera.near = distance / 100;
    camera.far = distance * 10;
    camera.updateProjectionMatrix();
    camera.position.set(...center).addScaledVector(VIEW_DIRECTION, distance);

    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.target.set(...center);
    orbit.enablePan = false;
    orbit.minDistance = distance / 8;
    orbit.maxDistance = distance * 2;
    // Stays on the room's side of the wall.
    orbit.minAzimuthAngle = -Math.PI / 2;
    orbit.maxAzimuthAngle = Math.PI / 2;
    // Swiping up or down on a phone still scrolls the page.
    gl.domElement.style.touchAction = "pan-y";
    orbit.addEventListener("change", () => invalidate());
    orbit.update();
    orbit.saveState();
    controls.current = orbit;
    invalidate();
    return () => orbit.dispose();
  }, [get, bounds]);

  useImperativeHandle(
    viewRef,
    () => ({
      turn: (angle) => controls.current?.rotateLeft(angle),
      tilt: (angle) => controls.current?.rotateUp(angle),
      zoomIn: () => controls.current?.dollyIn(1.25),
      zoomOut: () => controls.current?.dollyOut(1.25),
      reset: () => controls.current?.reset(),
    }),
    [],
  );
  return null;
}

/** Keeps the HTML labels over their points. HTML text stays sharp and follows the page's theme. */
function LabelPositions({
  labels,
  layer,
}: {
  labels: PreviewScene["labels"];
  layer: RefObject<HTMLDivElement | null>;
}) {
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    labels.forEach(({ at }, i) => {
      const element = layer.current?.children[i];
      if (!(element instanceof HTMLElement)) return;
      const { x, y } = new Vector3(...at).project(camera);
      const left = ((x + 1) / 2) * size.width;
      const top = ((1 - y) / 2) * size.height;
      element.style.transform = `translate(${left}px, ${top}px) translate(-50%, -50%)`;
    });
  });
  return null;
}

function Lines({
  segments,
  color,
  dashIn,
  faint = false,
}: {
  segments: readonly Segment[];
  color: string;
  dashIn?: number;
  faint?: boolean;
}) {
  const { positions, distances } = useMemo(
    () => ({
      positions: new Float32Array(segments.flat(2)),
      distances: new Float32Array(
        segments.flatMap(([from, to]) => [0, new Vector3(...from).distanceTo(new Vector3(...to))]),
      ),
    }),
    [segments],
  );
  return (
    <lineSegments>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-lineDistance" args={[distances, 1]} />
      </bufferGeometry>
      {dashIn === undefined ? (
        <lineBasicMaterial
          key={String(faint)}
          color={color}
          transparent={faint}
          opacity={faint ? 0.75 : 1}
        />
      ) : (
        <lineDashedMaterial color={color} dashSize={dashIn} gapSize={dashIn / 2} />
      )}
    </lineSegments>
  );
}

/** The 12 edges of a box. */
function boxEdges({ center, size }: Box): Segment[] {
  const corner = (...signs: [number, number, number]): Point => [
    center[0] + (signs[0] * size[0]) / 2,
    center[1] + (signs[1] * size[1]) / 2,
    center[2] + (signs[2] * size[2]) / 2,
  ];
  return [-1, 1].flatMap((a) =>
    [-1, 1].flatMap((b): Segment[] => [
      [corner(-1, a, b), corner(1, a, b)],
      [corner(a, -1, b), corner(a, 1, b)],
      [corner(a, b, -1), corner(a, b, 1)],
    ]),
  );
}

function BoardShape({
  board,
  shade,
  seeThrough,
}: {
  board: Board;
  shade: number;
  seeThrough: boolean;
}) {
  const edges = useMemo(() => boxEdges(board), [board]);
  return (
    <>
      <mesh position={board.center}>
        <boxGeometry args={[...board.size]} />
        {/* A new key makes a new material, which three.js needs when transparency changes. */}
        <meshStandardMaterial
          key={String(seeThrough)}
          color={board.failed ? colors.fail : shade % 2 ? colors.woodAlternate : colors.wood}
          transparent={seeThrough}
          opacity={seeThrough ? 0.3 : 1}
          depthWrite={!seeThrough}
        />
      </mesh>
      <Lines segments={edges} color={board.failed ? colors.fail : colors.grain} />
      <Lines segments={board.grainLines} color={colors.grain} faint={seeThrough} />
    </>
  );
}

/** A solid cylinder at its real size, or short thin bars if any of its size is unknown. */
function RodShape({ rod, unitIn }: { rod: Rod; unitIn: number }) {
  const [[x, y, start], [, , end]] = rod.line;
  const known = rod.diameterIn !== null && rod.lengthIn !== null;
  const count = known ? 1 : 6;
  const stepIn = (end - start) / count;
  const barIn = known ? stepIn : stepIn * 0.6;
  const radiusIn = known && rod.diameterIn !== null ? rod.diameterIn / 2 : unitIn / 16;
  const color = rod.failed ? colors.fail : known ? colors.rod : colors.unknown;
  return Array.from({ length: count }, (_, i) => (
    <mesh
      key={i}
      position={[x, y, start + (i + 0.5) * stepIn]}
      // Cylinders stand upright. This lays one down, from the wall into the room.
      rotation={[Math.PI / 2, 0, 0]}
    >
      <cylinderGeometry args={[radiusIn, radiusIn, barIn, 32]} />
      <meshStandardMaterial color={color} />
    </mesh>
  ));
}

/** Tells the page if the browser takes the drawing surface away. */
function WatchForLoss({ onLost }: { onLost: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onLost);
    return () => canvas.removeEventListener("webglcontextlost", onLost);
  }, [canvas, onLost]);
  return null;
}

const STEP = Math.PI / 12;

/** The same moves as dragging and scrolling, for keyboards and for anyone who can't drag. */
const moves: { text: string; move: (view: View) => void }[] = [
  { text: "Turn left", move: (view) => view.turn(STEP) },
  { text: "Turn right", move: (view) => view.turn(-STEP) },
  { text: "Tilt up", move: (view) => view.tilt(-STEP) },
  { text: "Tilt down", move: (view) => view.tilt(STEP) },
  { text: "Zoom in", move: (view) => view.zoomIn() },
  { text: "Zoom out", move: (view) => view.zoomOut() },
  { text: "Reset view", move: (view) => view.reset() },
];

/** The drawing and its buttons. Loaded on its own, because three.js is large. */
export default function SceneView({
  scene,
  title,
  descriptionId,
  onLost,
}: {
  scene: PreviewScene;
  title: string;
  descriptionId: string;
  onLost: () => void;
}) {
  const [seeThrough, setSeeThrough] = useState(true);
  const view = useRef<View>(null);
  const layer = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const { slab, wall, unitIn } = scene;
  const outline = useMemo(() => boxEdges(slab), [slab]);

  // Scrolling the page past the drawing must not zoom it, so the wheel works only after a click.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let active = false;
    const activate = () => void (active = true);
    const deactivate = () => void (active = false);
    const filter = (event: WheelEvent) => {
      // Pinching on a trackpad arrives as a wheel event with ctrlKey set.
      if (!active && !event.ctrlKey) event.stopPropagation();
    };
    element.addEventListener("pointerdown", activate);
    element.addEventListener("pointerleave", deactivate);
    element.addEventListener("wheel", filter, { capture: true, passive: true });
    return () => {
      element.removeEventListener("pointerdown", activate);
      element.removeEventListener("pointerleave", deactivate);
      element.removeEventListener("wheel", filter, { capture: true });
    };
  }, []);

  return (
    <>
      <div
        ref={frame}
        className={styles.frame}
        role="img"
        aria-label={title}
        aria-describedby={descriptionId}
      >
        {/* Draws only when something changes. "flat" keeps the colors as written. */}
        <Canvas frameloop="demand" flat camera={{ fov: FIELD_OF_VIEW }}>
          <ambientLight intensity={1.6} />
          <directionalLight position={[unitIn * 10, unitIn * 30, unitIn * 20]} intensity={1.8} />
          <mesh position={wall.center}>
            <planeGeometry args={[wall.size[0], wall.size[1]]} />
            <meshBasicMaterial color={colors.wall} transparent opacity={0.3} depthWrite={false} />
          </mesh>
          <Lines segments={scene.studLines} color={colors.line} dashIn={unitIn / 3} />
          <Lines segments={scene.dimensionLines} color={colors.line} />
          {scene.showSlabOutline && <Lines segments={outline} color={colors.line} />}
          {scene.boards.map((board, i) => (
            <BoardShape
              key={`${board.partId}-${board.copy}`}
              board={board}
              shade={i}
              seeThrough={seeThrough}
            />
          ))}
          {scene.rods.map((rod) => (
            <RodShape key={rod.id} rod={rod} unitIn={unitIn} />
          ))}
          <Controls bounds={scene.bounds} viewRef={view} />
          <LabelPositions labels={scene.labels} layer={layer} />
          <WatchForLoss onLost={onLost} />
        </Canvas>
        <div ref={layer} className={styles.labels} aria-hidden="true">
          {scene.labels.map(({ id, text, tone }) => (
            <span key={id} className={styles[tone]}>
              {text}
            </span>
          ))}
        </div>
      </div>
      <p className={styles.hint}>
        Drag to turn. Pinch to zoom, or click the drawing and then scroll.
      </p>
      <div className={styles.buttons} role="group" aria-label="Move the view">
        {moves.map(({ text, move }) => (
          <button key={text} type="button" onClick={() => view.current && move(view.current)}>
            {text}
          </button>
        ))}
      </div>
      <label className={styles.toggle}>
        <input
          type="checkbox"
          checked={seeThrough}
          onChange={(event) => setSeeThrough(event.target.checked)}
        />
        See through the wood to the rods
      </label>
    </>
  );
}
