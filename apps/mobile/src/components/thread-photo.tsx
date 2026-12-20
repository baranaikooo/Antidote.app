import { useQuery } from "@tanstack/react-query";
import { Image, type ImageSource } from "expo-image";
import { ImageIcon, RotateCw } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useAppLocale } from "@/lib/locale-context";
import { signChatImage } from "@/lib/supabase";
import { useAppTheme } from "@/lib/theme-context";
import { Radius } from "@/theme";

export function ThreadPhoto({
  id,
  userId,
  imagePath,
  localUri,
  size,
  uploading,
  onPreview,
  onLongPress,
}: {
  id: string;
  userId: string;
  imagePath?: string;
  localUri?: string;
  size: number;
  uploading: boolean;
  onPreview: (source: ImageSource) => void;
  onLongPress: (source: ImageSource) => void;
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const reduceMotion = useReducedMotion();
  const [failedUri, setFailedUri] = useState<string>();
  const [useRemote, setUseRemote] = useState(false);
  const previewUri = useRemote ? undefined : localUri;
  const signedUrl = useQuery({
    queryKey: ["thread-image", userId, imagePath],
    queryFn: () => signChatImage(imagePath!),
    enabled: Boolean(imagePath && !previewUri),
    staleTime: 50 * 60_000,
    retry: false,
  });
  const uri = previewUri || signedUrl.data;
  const source = uri
    ? {
        uri,
        cacheKey: imagePath && !previewUri ? `thread-image:${userId}:${imagePath}` : undefined,
      }
    : undefined;
  const failed = uri ? failedUri === uri : signedUrl.isError || !imagePath;
  const retrying = failed && signedUrl.isFetching;
  const frame = {
    width: size,
    height: size,
    borderRadius: Radius.lg,
    backgroundColor: palette.muted,
    overflow: "hidden" as const,
  };

  if (failed || !source) {
    return (
      <Pressable
        accessibilityRole={failed ? "button" : "image"}
        accessibilityLabel={
          failed
            ? t("Znova načítať fotku", "Znovu načíst fotku", "Reload photo")
            : t("Fotka sa načítava", "Fotka se načítá", "Loading photo")
        }
        accessibilityState={{ busy: !failed || retrying }}
        disabled={!failed || retrying}
        onPress={() => {
          if (previewUri && imagePath) {
            setUseRemote(true);
          } else if (imagePath) {
            void signedUrl.refetch().then((result) => {
              if (result.isSuccess) setFailedUri(undefined);
            });
          } else {
            setFailedUri(undefined);
          }
        }}
        style={[frame, { alignItems: "center", justifyContent: "center", gap: 8 }]}
      >
        {failed && !retrying ? (
          <>
            <RotateCw size={18} color={palette.mutedForeground} />
            <Text style={{ color: palette.mutedForeground, fontSize: 13 }}>
              {t("Skúsiť znova", "Zkusit znovu", "Try again")}
            </Text>
          </>
        ) : (
          <ImageIcon size={20} color={palette.mutedForeground} />
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        uploading
          ? t("Fotka sa odosiela", "Fotka se odesílá", "Sending photo")
          : t("Zväčšiť fotku", "Zvětšit fotku", "Zoom photo")
      }
      accessibilityState={{ busy: uploading }}
      onPress={() => onPreview(source)}
      onLongPress={uploading ? undefined : () => onLongPress(source)}
      delayLongPress={240}
      style={frame}
    >
      <Image
        accessible={false}
        source={source}
        recyclingKey={id}
        cachePolicy={previewUri ? "none" : "memory-disk"}
        contentFit="cover"
        transition={reduceMotion ? 0 : 120}
        onError={() => setFailedUri(uri)}
        style={{ width: "100%", height: "100%", opacity: uploading ? 0.72 : 1 }}
      />
      {uploading && (
        <View
          style={{
            position: "absolute",
            bottom: 8,
            right: 8,
            borderRadius: 12,
            backgroundColor: palette.surface,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <Text style={{ color: palette.foreground, fontSize: 12 }}>
            {t("Odosiela sa…", "Odesílá se…", "Sending…")}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
