import { AudioModule } from "expo-audio";
import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { useAppLocale } from "./locale-context";

export function useMicrophonePermission() {
  const { t } = useAppLocale();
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
          setError(
            t(
              "Prístup k mikrofónu sa nepodarilo overiť. Skús to znova.",
              "Přístup k mikrofonu se nepodařilo ověřit. Zkus to znovu.",
              "Could not verify microphone access. Try again.",
            ),
          );
        }
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [blocked, t]);

  async function request() {
    setError("");
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setBlocked(!permission.canAskAgain);
      setError(
        permission.canAskAgain
          ? t(
              "Na nahrávanie povoľ prístup k mikrofónu.",
              "Pro nahrávání povol přístup k mikrofonu.",
              "Allow microphone access to record.",
            )
          : t(
              "V nastaveniach aplikácie povoľ prístup k mikrofónu.",
              "V nastavení aplikace povol přístup k mikrofonu.",
              "Allow microphone access in app settings.",
            ),
      );
    }
    return permission.granted;
  }

  async function openSettings() {
    try {
      await Linking.openSettings();
    } catch {
      setError(
        t(
          "Otvor nastavenia telefónu a povoľ aplikácii Antidote prístup k mikrofónu.",
          "Otevři nastavení telefonu a povol aplikaci Antidote přístup k mikrofonu.",
          "Open your phone settings and allow Antidote microphone access.",
        ),
      );
    }
  }

  return { blocked, error, request, openSettings };
}
