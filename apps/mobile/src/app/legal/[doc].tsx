import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CONTACT_BODY,
  COOKIES_BODY,
  PRIVACY_BODY,
  TERMS_BODY,
  type LegalSection,
} from "@antidote/shared";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

const DOCS: Record<string, { title: string; body: LegalSection[] }> = {
  privacy: { title: "Ochrana súkromia", body: PRIVACY_BODY },
  terms: { title: "Podmienky používania", body: TERMS_BODY },
  cookies: { title: "Cookies a úložisko", body: COOKIES_BODY },
  contact: { title: "Kontakt a podpora", body: CONTACT_BODY },
};

export default function LegalModalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const router = useRouter();
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const entry = DOCS[typeof doc === "string" ? doc : "privacy"] ?? DOCS.privacy;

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
          accessibilityLabel="Zavrieť"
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
