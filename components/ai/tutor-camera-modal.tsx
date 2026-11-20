import { CameraView, useCameraPermissions } from "expo-camera";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type TutorCameraModalProps = {
  visible: boolean;
  onClose: () => void;
  onCapture: (photo: { uri: string; mimeType: string; fileName: string; size: number }) => void;
};

export function TutorCameraModal({ visible, onClose, onCapture }: TutorCameraModalProps) {
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [takingPicture, setTakingPicture] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraSession, setCameraSession] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible) {
      setCameraReady(false);
      setCameraError(null);
      setTakingPicture(false);
      return;
    }

    setCameraSession((session) => session + 1);

    if (permission?.status === "undetermined") {
      setRequestingPermission(true);
      void requestPermission().finally(() => setRequestingPermission(false));
    }
  }, [visible, permission?.status, requestPermission]);

  const handleCameraReady = () => {
    setCameraError(null);
    setCameraReady(true);
  };

  const handleMountError = (error: { message: string }) => {
    setCameraReady(false);
    setCameraError(error.message || "The camera could not start.");
  };

  const requestCameraPermission = async () => {
    setRequestingPermission(true);
    try {
      const response = await requestPermission();
      if (!response.granted) {
        setCameraError("Camera access was denied. You can still choose a photo instead.");
      }
    } catch {
      setCameraError("Camera access could not be requested. Please try again.");
    } finally {
      setRequestingPermission(false);
    }
  };

  const takePicture = async () => {
    if (!cameraRef.current || takingPicture || !cameraReady) return;
    setTakingPicture(true);
    setCameraError(null);

    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("Camera timed out")), 8000);
    });

    try {
      const picture = await Promise.race([
        cameraRef.current.takePictureAsync({ quality: 0.8 }),
        timeout,
      ]);
      if (picture?.uri) {
        // Downscale at capture: a full-res phone photo is 4000px+ and megabytes —
        // preview decode, base64 and upload all run on-device, so cap the long
        // edge at 1280px now. Falls back to the original on any failure.
        let uri = picture.uri;
        try {
          const resized = await manipulateAsync(
            picture.uri,
            [{ resize: { width: 1280 } }],
            { compress: 0.8, format: SaveFormat.JPEG },
          );
          if (resized?.uri) uri = resized.uri;
        } catch {
          // Keep the original — the send path compresses again anyway.
        }
        onCapture({
          uri,
          mimeType: "image/jpeg",
          fileName: `photo_${Date.now()}.jpg`,
          size: 0,
        });
        onClose();
      }
    } catch {
      setCameraError("The camera could not take a photo. Try again, or close and use Photos instead.");
    } finally {
      setTakingPicture(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView
            key={cameraSession}
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            mode="picture"
            active
            onCameraReady={handleCameraReady}
            onMountError={handleMountError}
          />
        ) : (
          <View style={styles.permissionPanel}>
            <Text style={styles.title}>Camera access needed</Text>
            <Text style={styles.help}>
              {requestingPermission
                ? "Checking camera access…"
                : "Allow camera access to take a photo for your tutor."}
            </Text>
            <Pressable
              style={[styles.permissionButton, requestingPermission && styles.disabledButton]}
              onPress={() => void requestCameraPermission()}
              disabled={requestingPermission}
            >
              <Text style={styles.buttonText}>Allow camera</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close camera"
          hitSlop={12}
          onPress={onClose}
          style={[styles.closeButton, { top: insets.top + 12 }]}
        >
          <Text style={styles.closeText}>×</Text>
        </Pressable>

        {permission?.granted ? (
          <>
            {!cameraReady && !cameraError ? (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.loadingText}>Starting camera…</Text>
              </View>
            ) : null}
            {cameraError ? (
              <View style={styles.errorPanel}>
                <Text style={styles.errorText}>{cameraError}</Text>
              </View>
            ) : null}
            <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Take photo"
                disabled={takingPicture || !cameraReady}
                onPress={() => void takePicture()}
                style={[styles.shutterOuter, (!cameraReady || takingPicture) && styles.disabledButton]}
              >
                {takingPicture ? <ActivityIndicator color="#111827" /> : <View style={styles.shutterInner} />}
              </Pressable>
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000", justifyContent: "center" },
  permissionPanel: { alignItems: "center", paddingHorizontal: 32, gap: 12 },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  help: { color: "#D1D5DB", fontSize: 14, textAlign: "center" },
  permissionButton: { marginTop: 8, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: "#14B8A6" },
  buttonText: { color: "#062F2B", fontWeight: "700" },
  disabledButton: { opacity: 0.55 },
  loadingOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: "#FFFFFF", fontSize: 14 },
  errorPanel: { position: "absolute", top: 88, left: 20, right: 20, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.72)", paddingHorizontal: 14, paddingVertical: 12 },
  errorText: { color: "#FFFFFF", fontSize: 13, textAlign: "center" },
  closeButton: { position: "absolute", left: 20, width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", zIndex: 2 },
  closeText: { color: "#FFFFFF", fontSize: 30, lineHeight: 34 },
  controls: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center", paddingTop: 24, backgroundColor: "rgba(0,0,0,0.25)" },
  shutterOuter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#FFFFFF" },
});
