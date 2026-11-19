import { CameraView, useCameraPermissions } from "expo-camera";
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
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (visible && permission?.status === "undetermined") {
      void requestPermission();
    }
  }, [visible, permission?.status, requestPermission]);

  const takePicture = async () => {
    if (!cameraRef.current || takingPicture) return;
    setTakingPicture(true);
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (picture?.uri) {
        onCapture({
          uri: picture.uri,
          mimeType: "image/jpeg",
          fileName: `photo_${Date.now()}.jpg`,
          size: 0,
        });
        onClose();
      }
    } catch {
      // Keep the camera open so the student can retry.
    } finally {
      setTakingPicture(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
        ) : (
          <View style={styles.permissionPanel}>
            <Text style={styles.title}>Camera access needed</Text>
            <Text style={styles.help}>Allow camera access to take a photo for your tutor.</Text>
            <Pressable style={styles.permissionButton} onPress={() => void requestPermission()}>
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
          <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 20) + 12 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take photo"
              disabled={takingPicture}
              onPress={() => void takePicture()}
              style={styles.shutterOuter}
            >
              {takingPicture ? <ActivityIndicator color="#111827" /> : <View style={styles.shutterInner} />}
            </Pressable>
          </View>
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
  closeButton: { position: "absolute", left: 20, width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  closeText: { color: "#FFFFFF", fontSize: 30, lineHeight: 34 },
  controls: { position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center", paddingTop: 24, backgroundColor: "rgba(0,0,0,0.25)" },
  shutterOuter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#FFFFFF" },
});
