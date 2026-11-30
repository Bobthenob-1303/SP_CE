
import { useEffect } from "react";
import { Canvas, events as defaultEvents, useThree } from "@react-three/fiber";
import Character from "./Avatar";
import CameraControls, { CAMERA } from "./Camera";
import { RENDER as PIXEL } from "./scene/config";

// VARIABLES

const LIGHTING = {
  ambientIntensity: 2,
  directionalIntensity: 3,
  directionalPosition: [5, 5, 5],
};

const CLICK = { maxDrag: 6 };

const RENDER = {
  pixelRatio: [1, 2],
  antialias: true,
};

function pointFromWindow(event, state) {
  const rect = state.gl.domElement.getBoundingClientRect();
  state.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  state.raycaster.setFromCamera(state.pointer, state.camera);
}

// COMPONENTS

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

// MAIN SCENE

function AvatarScene({ scale = 1, appearance, onSelect }) {
  return (
    <div className="avatar-container">
      <Canvas
        eventSource={document.getElementById('root')}
        events={store => ({ ...defaultEvents(store), compute: pointFromWindow })}
        dpr={PIXEL.pixelate ? 1 / PIXEL.pixelSize : RENDER.pixelRatio}
        gl={{ antialias: PIXEL.pixelate ? false : RENDER.antialias }}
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
          onClick={event => {
            if (!onSelect || event.delta > CLICK.maxDrag) return;
            if (event.nativeEvent.target?.closest?.('button, input, .home-info-wrap')) return;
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
