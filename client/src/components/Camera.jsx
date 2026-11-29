
import { OrbitControls } from "@react-three/drei";

// ==========================================
// VARIABLES — EDIT EVERYTHING HERE
// ==========================================

export const CAMERA = {
  // INITIAL CAMERA
  position: [0, 0, 6.5],
  fov: 45,
  near: 0.1,
  far: 1000,
  target: [0, 0.4, 0],

  // MOVEMENT
  enableRotate: true,
  enableZoom: false,
  enablePan: false,

  // HORIZONTAL ROTATION (DEGREES)
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,

  // VERTICAL ROTATION (DEGREES)
  minPolarAngle: 85,
  maxPolarAngle: 85,

  // ROTATION FEEL
  rotateSpeed: 0.5,
  enableDamping: true,
  dampingFactor: 0.05,
};

// ==========================================
// CAMERA CONTROLS
// ==========================================

function CameraControls() {
  return (
    <OrbitControls
      makeDefault
      target={CAMERA.target}

      enableRotate={CAMERA.enableRotate}
      enableZoom={CAMERA.enableZoom}
      enablePan={CAMERA.enablePan}

      minAzimuthAngle={
        (CAMERA.minAzimuthAngle * Math.PI) / 180
      }
      maxAzimuthAngle={
        (CAMERA.maxAzimuthAngle * Math.PI) / 180
      }

      minPolarAngle={
        (CAMERA.minPolarAngle * Math.PI) / 180
      }
      maxPolarAngle={
        (CAMERA.maxPolarAngle * Math.PI) / 180
      }

      rotateSpeed={CAMERA.rotateSpeed}
      enableDamping={CAMERA.enableDamping}
      dampingFactor={CAMERA.dampingFactor}
    />
  );
}

export default CameraControls;
