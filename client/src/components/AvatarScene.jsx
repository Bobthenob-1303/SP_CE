
import { useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import Character from "./Avatar";
import CameraControls, { CAMERA } from "./Camera";

// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// ==========================================

const LIGHTING = {
  ambientIntensity: 2,
  directionalIntensity: 3,
  directionalPosition: [5, 5, 5],
};

const CLICK = { maxDrag: 6 }; // px the mouse may move and still count as a click

const RENDER = {
  pixelRatio: [1, 2],
  antialias: true,
};

// ==========================================
// COMPONENTS
// ==========================================

// APPLY CAMERA SETTINGS
function CameraSetup() {
  const { camera, invalidate } = useThree();

  useEffect(() => {
    camera.position.set(...CAMERA.position);
    camera.fov = CAMERA.fov;
    camera.near = CAMERA.near;
    camera.far = CAMERA.far;

    camera.updateProjectionMatrix();
    camera.lookAt(...CAMERA.target);

    invalidate();
  }, [camera, invalidate]);

  return null;
}

// LIGHTING
function SceneLighting() {
  return (
    <>
      <ambientLight intensity={LIGHTING.ambientIntensity} />

      <directionalLight
        position={LIGHTING.directionalPosition}
        intensity={LIGHTING.directionalIntensity}
      />
    </>
  );
}

// ==========================================
// MAIN SCENE
// ==========================================

function AvatarScene({ scale = 1, appearance, onSelect }) {
  return (
    <div className="avatar-container">
      <Canvas
        dpr={RENDER.pixelRatio}
        gl={{ antialias: RENDER.antialias }}
        camera={{
          position: CAMERA.position,
          fov: CAMERA.fov,
          near: CAMERA.near,
          far: CAMERA.far,
        }}
      >
        <CameraSetup />
        <SceneLighting />
        <group scale={scale}
          onClick={event => { // a click (not a drag) on the character opens the customiser
            if (!onSelect || event.delta > CLICK.maxDrag) return;
            event.stopPropagation();
            onSelect({ x: event.nativeEvent.clientX, y: event.nativeEvent.clientY });
          }}
          onPointerOver={() => { if (onSelect) document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = ''; }}>
          <Character appearance={appearance} />
        </group>
        <CameraControls />
      </Canvas>
    </div>
  );
}

export default AvatarScene;
