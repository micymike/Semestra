import { Alert, Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Camera } from "expo-camera";

/**
 * Take-a-Photo helper for the AI Tutor.
 *
 * Native: asks for camera permission (expo-camera), then launches the
 * camera via expo-image-picker's `launchCameraAsync` (allowsEditing: false,
 * quality: 0.8). Web: drives the device camera through a hidden
 * <input capture> (browsers that ignore `capture` fall back to the file
 * picker).
 *
 * Returns the same attachment shape the tutor's gallery path produces
 * ({ uri, mimeType, fileName }) so callers can feed it straight into the
 * shared `setPendingImage` state and the existing send/attach/upload flow.
 * Returns null on cancel or permission denial (no-op).
 */
export type TakePhotoResult = {
  uri: string;
  mimeType: string;
  fileName: string;
  size: number;
};

function takePhotoOnWeb(): Promise<TakePhotoResult | null> {
  return new Promise((resolve) => {
    try {
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "image/*";
      fileInput.capture = "environment";
      fileInput.style.display = "none";
      const handleFile = () => {
        const file = fileInput.files?.[0];
        fileInput.remove();
        if (!file) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === "string") {
            resolve({
              uri: reader.result,
              mimeType: file.type || "image/jpeg",
              fileName: file.name || `photo_${Date.now()}.jpg`,
              size: file.size || 0,
            });
          } else {
            resolve(null);
          }
        };
        reader.readAsDataURL(file);
      };
      fileInput.addEventListener("change", handleFile);
      fileInput.addEventListener("cancel", handleFile);
      document.body.appendChild(fileInput);
      fileInput.click();
    } catch {
      Alert.alert("Error", "Couldn't open the camera. Try attaching a photo instead.");
      resolve(null);
    }
  });
}

export async function takePhotoWithCamera(): Promise<TakePhotoResult | null> {
  if (Platform.OS === "web") {
    return takePhotoOnWeb();
  }

  const { status } = await Camera.requestCameraPermissionsAsync();
  if (status !== "granted") {
    Alert.alert(
      "Camera Access Needed",
      "Allow Semestra to use the camera so you can take a photo for the AI Tutor.",
      [
        { text: "Not Now", style: "cancel" },
        { text: "Open Settings", onPress: () => Linking.openSettings() },
      ],
    );
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const asset = result.assets[0];
  return {
    uri: asset.uri,
    mimeType: asset.mimeType || "image/jpeg",
    fileName: `photo_${Date.now()}.jpg`,
    size: asset.fileSize || 0,
  };
}
