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
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <View
        style={{
          paddingTop: insets.top + 14,
          paddingBottom: 14,
          paddingHorizontal: 20,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottomWidth: 1,
          borderBottomColor: palette.border,
        }}
      >
        <Text style={{ color: palette.foreground, fontSize: 18, fontFamily: typography.strong }}>
          {entry.title}
        </Text>
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel={t("Zavrieť", "Zavřít", "Close")}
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
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 20,
          paddingBottom: insets.bottom + 32,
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
