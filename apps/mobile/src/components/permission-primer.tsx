import { Compass, MapPin, ShieldCheck } from "lucide-react-native";
import React from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { AntidoteLogo } from "@/components/antidote-logo";
import { OfflineBanner } from "@/components/offline-banner";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

export type PermissionPrimerKind = "notifications" | "location";

const NOTIFICATION_CARDS = [
  {
    title: "Nová hlasová odpoveď",
    meta: "teraz",
    body: "Niekto odpovedal hlasom na spoločnú otázku.",
  },
  {
    title: "Máš novú správu",
    meta: "pred 4 min",
    body: "Nadviazala na tvoju odpoveď v rozhovore.",
  },
  { title: "Nové spojenie", meta: "pred hodinou", body: "Pribudol profil s podobnými hodnotami." },
];

const LOCATION_CARDS = [
  {
    title: "Ľudia v reálnom dosahu",
    meta: "teraz",
    body: "Zobrazíme len spojenia zo vzdialenosti, ktorú si zvolíš.",
    icon: MapPin,
  },
  {
    title: "Mesto automaticky",
    meta: "hneď",
    body: "Uložíme aktuálne mesto bez ručného zadávania.",
    icon: Compass,
  },
  {
    title: "Adresa skrytá",
    meta: "súkromie",
    body: "Druhá strana vidí len mesto a orientačné kilometre.",
    icon: ShieldCheck,
  },
];

const cardAnimations = [0, 70, 140].map((delay) =>
  FadeInUp.duration(320).delay(delay).reduceMotion(ReduceMotion.System),
);

type Props = {
  kind: PermissionPrimerKind;
  busy: boolean;
  onEnable: () => void;
  onDismiss: () => void;
};

function PrimerContent({ kind, busy, onEnable, onDismiss }: Props) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const haptic = useHaptic();
  const notification = kind === "notifications";
  const cards = notification ? NOTIFICATION_CARDS : LOCATION_CARDS;
  const headingSize = Math.max(28, Math.min(38, width * 0.07));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: "center",
        paddingTop: insets.top + 24,
        paddingLeft: Math.max(insets.left, 16),
        paddingRight: Math.max(insets.right, 16),
      }}
    >
      <View style={{ width: "100%", maxWidth: 480, flexGrow: 1, gap: 18 }}>
        <View style={{ alignItems: "center", gap: 8 }}>
          <Text
            accessibilityRole="header"
            style={{
              maxWidth: 345,
              color: palette.foreground,
              textAlign: "center",
              fontSize: headingSize,
              fontFamily: typography.title,
              letterSpacing: -1,
            }}
          >
            {notification ? "Jeden klik a neujde ti " : "Spojenia priamo "}
            <Text style={{ color: palette.accentInk }}>
              {notification ? "odpoveď" : "v tvojom okolí"}
            </Text>
          </Text>
          <Text
            style={{
              maxWidth: 312,
              color: palette.mutedForeground,
              textAlign: "center",
              fontFamily: typography.body,
              fontSize: 15,
              lineHeight: 22,
            }}
          >
            {notification
              ? "Dáme ti vedieť hneď, keď ti niekto nahrá hlasovku alebo pošle novú správu."
              : "Doplníme mesto do profilu a ukážeme ľudí v dosahu, ktorý si vyberieš."}
          </Text>
        </View>

        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ flexGrow: 1, justifyContent: "flex-end", alignItems: "center", minHeight: 280 }}
        >
          <View
            style={{
              width: "76%",
              maxWidth: 280,
              minHeight: Math.max(232, Math.min(336, height * 0.36)),
              padding: 14,
              gap: 12,
              borderWidth: 4,
              borderBottomWidth: 0,
              borderColor: palette.border,
              borderTopLeftRadius: 36,
              borderTopRightRadius: 36,
              backgroundColor: palette.surface,
            }}
          >
            <View
              style={{
                alignSelf: "center",
                width: 72,
                height: 18,
                borderRadius: 9,
                backgroundColor: palette.foreground,
              }}
            />
            <View style={{ gap: 12, opacity: 0.55 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <AntidoteLogo size={20} />
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: typography.emphasis,
                    color: palette.mutedForeground,
                    backgroundColor: palette.muted,
                    borderRadius: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 3,
                  }}
                >
                  {notification ? "Správy" : "Do 25 km"}
                </Text>
              </View>
              <View
                style={{ padding: 12, borderRadius: 18, backgroundColor: palette.muted, gap: 6 }}
              >
                <Text
                  style={{ color: palette.accentInk, fontSize: 11, fontFamily: typography.strong }}
                >
                  {notification ? "Spoločná otázka" : "Objavovanie"}
                </Text>
                <Text
                  style={{ color: palette.foreground, fontSize: 15, fontFamily: typography.strong }}
                >
                  {notification ? "Čo by si radšej stratil/a na jeden rok?" : "Nina, 27 · 4 km"}
                </Text>
                {notification ? (
                  <View style={{ gap: 5 }}>
                    <View
                      style={{
                        height: 8,
                        width: "82%",
                        borderRadius: 8,
                        backgroundColor: palette.border,
                      }}
                    />
                    <View
                      style={{
                        height: 8,
                        width: "58%",
                        borderRadius: 8,
                        backgroundColor: palette.border,
                      }}
                    />
                  </View>
                ) : (
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {["Rodina", "Kreativita"].map((item) => (
                      <Text
                        key={item}
                        style={{
                          color: palette.accentInk,
                          fontSize: 11,
                          fontFamily: typography.emphasis,
                          borderRadius: Radius.sm,
                          backgroundColor: palette.secondary,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                        }}
                      >
                        {item}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </View>
          <View
            style={{
              alignItems: "center",
              width: "100%",
              marginTop: -152,
              gap: 8,
              paddingBottom: 8,
            }}
          >
            {cards.map(({ title, meta, body }, index) => {
              const Icon = notification ? null : LOCATION_CARDS[index].icon;
              return (
                <Animated.View
                  key={title}
                  entering={cardAnimations[index]}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    width: index === 0 ? "100%" : index === 1 ? "92%" : "84%",
                    gap: 12,
                    paddingVertical: 12,
                    paddingHorizontal: 14,
                    borderRadius: Radius.lg,
                    borderWidth: 1,
                    borderColor: palette.border,
                    backgroundColor: palette.card,
                    opacity: 1 - index * 0.06,
                    boxShadow: "0 10px 24px #0002",
                  }}
                >
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      justifyContent: "center",
                      alignItems: "center",
                      backgroundColor: palette.secondary,
                    }}
                  >
                    {Icon ? (
                      <Icon size={16} color={palette.accentInk} />
                    ) : (
                      <AntidoteLogo size={18} showWordmark={false} />
                    )}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          color: palette.foreground,
                          fontSize: 14,
                          fontFamily: typography.strong,
                        }}
                      >
                        {title}
                      </Text>
                      <Text style={{ color: palette.mutedForeground, fontSize: 12 }}>{meta}</Text>
                    </View>
                    <Text
                      style={{
                        color: palette.mutedForeground,
                        fontFamily: typography.body,
                        fontSize: 13,
                        lineHeight: 17,
                      }}
                    >
                      {body}
                    </Text>
                  </View>
                </Animated.View>
              );
            })}
          </View>
        </View>

        <View
          style={{
            borderTopWidth: 1,
            borderColor: palette.border,
            paddingTop: 18,
            paddingBottom: Math.max(18, insets.bottom),
            paddingHorizontal: 4,
            gap: 8,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={() => {
              haptic("medium");
              onEnable();
            }}
            style={({ pressed }) => ({
              minHeight: 56,
              borderRadius: 16,
              backgroundColor: palette.accent,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 16,
              opacity: busy ? 0.6 : 1,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <Text
              style={{
                color: palette.accentForeground,
                fontSize: 16,
                fontFamily: typography.strong,
                textAlign: "center",
              }}
            >
              {busy
                ? "Čakám na potvrdenie…"
                : notification
                  ? "Zapnúť upozornenia"
                  : "Povoliť polohu"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              haptic("tap");
              onDismiss();
            }}
            style={{
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              opacity: busy ? 0.6 : 1,
            }}
          >
            <Text
              style={{
                color: palette.mutedForeground,
                fontSize: 15,
                fontFamily: typography.emphasis,
                textDecorationLine: "underline",
              }}
            >
              Možno nabudúce
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

export function PermissionPrimer(props: Props) {
  return (
    <Modal
      animationType="none"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!props.busy) props.onDismiss();
      }}
    >
      <SafeAreaProvider>
        <PrimerContent key={props.kind} {...props} />
        <OfflineBanner />
      </SafeAreaProvider>
    </Modal>
  );
}
