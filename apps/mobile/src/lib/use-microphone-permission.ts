import { AudioModule } from "expo-audio";
import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";

export function useMicrophonePermission() {
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!blocked) return;
    let active = true;
    const subscription = AppState.addEventListener("change", async (state) => {
      if (state !== "active") return;
      try {
        const permission = await AudioModule.getRecordingPermissionsAsync();
        if (active && (permission.granted || permission.canAskAgain)) {
          setBlocked(false);
          setError("");
        }
      } catch {
        if (active) {
          setBlocked(false);
          setError("Prístup k mikrofónu sa nepodarilo overiť. Skús to znova.");
        }
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [blocked]);

  async function request() {
    setError("");
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setBlocked(!permission.canAskAgain);
      setError(
        permission.canAskAgain
          ? "Na nahrávanie povoľ prístup k mikrofónu."
          : "V nastaveniach aplikácie povoľ prístup k mikrofónu.",
      );
    }
    return permission.granted;
  }

  async function openSettings() {
    try {
      await Linking.openSettings();
    } catch {
      setError("Otvor nastavenia telefónu a povoľ aplikácii Antidote prístup k mikrofónu.");
    }
  }

  return { blocked, error, request, openSettings };
}
