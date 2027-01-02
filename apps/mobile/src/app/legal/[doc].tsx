import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getLegalContent, type LegalDocKey } from "@antidote/shared";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

const VALID_DOCS = new Set<LegalDocKey>(["privacy", "terms", "cookies", "contact"]);

export default function LegalModalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const router = useRouter();
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const insets = useSafeAreaInsets();
  const docKey: LegalDocKey =
    typeof doc === "string" && VALID_DOCS.has(doc as LegalDocKey)
      ? (doc as LegalDocKey)
      : "privacy";
  const entry = getLegalContent(docKey, locale);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: palette.background,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <View
        style={{
          paddingTop: 10,
          paddingBottom: 10,
          paddingLeft: 20,
          paddingRight: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: palette.border,
        }}
      >
        <Text
          style={{
            flex: 1,
            flexShrink: 1,
            color: palette.foreground,
            fontSize: 18,
            fontFamily: typography.strong,
          }}
        >
          {entry.title}
        </Text>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t("Zavrieť", "Zavřít", "Close")}
          style={{
            width: 48,
            height: 48,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: Radius.pill,
              backgroundColor: palette.muted,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={18} color={palette.foreground} />
          </View>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 20,
          paddingBottom: 24,
          gap: 18,
        }}
      >
        {entry.body.map((section) => (
          <View key={section.h} style={{ gap: 8 }}>
            <Text style={{ color: palette.foreground, fontSize: 16, fontFamily: typography.strong }}>
              {section.h}
            </Text>
            {section.p.map((paragraph, index) => (
              <Text
                key={index}
                style={{ color: palette.mutedForeground, fontSize: 14, lineHeight: 21 }}
              >
                {paragraph}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
