import { Check, Minus, Plus } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { getPriorityCategories, PRIORITY_CATEGORIES } from "@antidote/shared";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { kv } from "@/lib/storage";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";
import { Radius } from "@/theme";

const EMPTY = { rodina: 0, kariera: 0, stabilita: 0, kreativita: 0, sloboda: 0 };
type Category = keyof typeof EMPTY;
type Allocation = typeof EMPTY;
type Draft = { tokens: Allocation; reviewing: boolean };

export function priorityDraftKey(userId: string) {
  return `reson:priority-draft:${userId}`;
}

function readDraft(userId: string): Draft {
  const empty = { tokens: EMPTY, reviewing: false };
  try {
    const raw = kv.get(priorityDraftKey(userId));
    const previous = kv.get(`reson:priorities:${userId}`);
    const saved = raw ? JSON.parse(raw) : previous ? { tokens: JSON.parse(previous) } : null;
    if (!saved) return empty;
    const tokens = { ...EMPTY };
    let total = 0;
    for (const { id } of PRIORITY_CATEGORIES) {
      const count = saved.tokens?.[id];
      if (!Number.isInteger(count) || count < 0 || count > 5) return empty;
      tokens[id] = count;
      total += count;
    }
    return total <= 10 ? { tokens, reviewing: total === 10 && saved.reviewing === true } : empty;
  } catch {
    return empty;
  }
}

export function PriorityBankroll({
  userId,
  onConfirm,
}: {
  userId: string;
  onConfirm: (percentages: Record<string, number>) => void;
}) {
  const { palette } = useAppTheme();
  const { locale, t } = useAppLocale();
  const categories = getPriorityCategories(locale);
  const haptic = useHaptic();
  const [{ tokens, reviewing }, setDraft] = useState(() => readDraft(userId));
  const allocated = Object.values(tokens).reduce((sum, count) => sum + count, 0);
  const remaining = 10 - allocated;

  function update(next: Allocation, review = false) {
    const draft = { tokens: next, reviewing: review };
    setDraft(draft);
    kv.remove(`reson:priorities:${userId}`);
    if (Object.values(next).some(Boolean)) kv.set(priorityDraftKey(userId), JSON.stringify(draft));
    else kv.remove(priorityDraftKey(userId));
  }

  function adjust(id: Category, step: -1 | 1) {
    const next = tokens[id] + step;
    if (next < 0 || next > 5 || (step === 1 && remaining === 0)) return;
    haptic("tick");
    update({ ...tokens, [id]: next });
  }

  function confirm() {
    haptic("success");
    onConfirm(Object.fromEntries(Object.entries(tokens).map(([id, count]) => [id, count * 10])));
  }

  const panel = {
    padding: 16,
    gap: 10,
    borderRadius: Radius.lg,
    backgroundColor: palette.card,
  };

  function secondary(label: string, onPress: () => void) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}
      >
        <Text
          style={{
            color: palette.mutedForeground,
            fontSize: 15,
            fontFamily: typography.emphasis,
            textDecorationLine: "underline",
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: palette.foreground,
            fontSize: 34,
            fontFamily: typography.title,
            letterSpacing: -1,
          }}
        >
          {t("Na čom ti záleží?", "Na čem ti záleží?", "What matters to you?")}
        </Text>
        <Text
          style={{
            color: palette.mutedForeground,
            fontFamily: typography.body,
            fontSize: 14,
            lineHeight: 21,
          }}
        >
          {t(
            "Rozdeľ 10 žetónov podľa toho, čo je pre teba dôležité. Na jednu hodnotu môžeš dať najviac 5.",
            "Rozděl 10 žetonů podle toho, co je pro tebe důležité. Na jednu hodnotu můžeš dát nejvýše 5.",
            "Split 10 tokens across what matters most. You can put up to 5 on any value.",
          )}
        </Text>
      </View>
      {reviewing ? (
        <View style={panel}>
          <Text
            accessibilityRole="header"
            style={{ color: palette.foreground, fontSize: 20, fontFamily: typography.strong }}
          >
            {t("Tvoje priority", "Tvé priority", "Your priorities")}
          </Text>
          {categories.filter(({ id }) => tokens[id] > 0).map(({ id, label }) => (
            <View
              key={id}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 8,
                paddingVertical: 8,
                borderTopColor: palette.border,
                borderTopWidth: 1,
              }}
            >
              <Text style={{ flexShrink: 1, color: palette.foreground, fontSize: 15 }}>
                {label}
              </Text>
              <Text
                style={{
                  color: palette.foreground,
                  fontSize: 15,
                  fontFamily: typography.strong,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {t(`${tokens[id]} z 10`, `${tokens[id]} z 10`, `${tokens[id]} of 10`)}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <>
          <View style={panel}>
            <View
              accessibilityLiveRegion="polite"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Text
                style={{
                  flexShrink: 1,
                  color: palette.foreground,
                  fontSize: 14,
                  fontFamily: typography.emphasis,
                }}
              >
                {t("Žetóny na rozdelenie", "Žetony k rozdělení", "Tokens left")}
              </Text>
              <Text
                style={{
                  color: palette.accentInk,
                  fontSize: 24,
                  fontFamily: typography.title,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {t(`${remaining} z 10`, `${remaining} z 10`, `${remaining} of 10`)}
              </Text>
            </View>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ flexDirection: "row", gap: 6 }}
            >
              {Array.from({ length: 10 }, (_, index) => (
                <View
                  key={index}
                  style={{
                    flex: 1,
                    aspectRatio: 1,
                    maxWidth: 26,
                    borderRadius: Radius.lg,
                    backgroundColor: index < remaining ? palette.accent : palette.muted,
                  }}
                />
              ))}
            </View>
          </View>
          {categories.map(({ id, label, desc }) => (
            <View
              key={id}
              style={{
                ...panel,
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: tokens[id] > 0 ? palette.resonanceGlow : "transparent",
              }}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text
                  style={{ color: palette.foreground, fontSize: 16, fontFamily: typography.strong }}
                >
                  {label}
                </Text>
                <Text
                  style={{
                    color: palette.mutedForeground,
                    fontFamily: typography.body,
                    fontSize: 13,
                    lineHeight: 18,
                  }}
                >
                  {desc}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {([-1, 1] as const).map((step) => {
                  const minus = step === -1;
                  const disabled = minus ? tokens[id] === 0 : tokens[id] === 5 || remaining === 0;
                  const Icon = minus ? Minus : Plus;
                  return (
                    <React.Fragment key={step}>
                      {!minus && (
                        <Text
                          style={{
                            minWidth: 22,
                            textAlign: "center",
                            color: palette.foreground,
                            fontFamily: typography.title,
                            fontSize: 16,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {tokens[id]}
                        </Text>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          (minus
                            ? t("Odobrať žetón: ", "Odebrat žeton: ", "Remove token: ")
                            : t("Pridať žetón: ", "Přidat žeton: ", "Add token: ")) + label
                        }
                        accessibilityState={{ disabled }}
                        disabled={disabled}
                        onPress={() => adjust(id, step)}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: disabled ? 0.45 : 1,
                          backgroundColor: palette.muted,
                        }}
                      >
                        <Icon size={18} color={palette.foreground} />
                      </Pressable>
                    </React.Fragment>
                  );
                })}
              </View>
            </View>
          ))}
        </>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: remaining !== 0 }}
        disabled={remaining !== 0}
        onPress={
          reviewing
            ? confirm
            : () => {
                haptic("tap");
                update(tokens, true);
              }
        }
        style={{
          minHeight: 56,
          flexDirection: "row",
          gap: 10,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: remaining === 0 ? palette.accent : palette.muted,
          paddingHorizontal: 10,
        }}
      >
        <Text
          style={{
            color: remaining === 0 ? palette.accentForeground : palette.mutedForeground,
            fontSize: 16,
            fontFamily: typography.strong,
            textAlign: "center",
            flexShrink: 1,
          }}
        >
          {reviewing
            ? t("Pokračovať na ďalšiu otázku", "Pokračovat na další otázku", "Continue to next step")
            : t("Pokračovať", "Pokračovat", "Continue")}
        </Text>
        {reviewing && <Check size={20} color={palette.accentForeground} />}
      </Pressable>
      {reviewing &&
        secondary(t("Upraviť rozdelenie", "Upravit rozdělení", "Edit split"), () => {
          haptic("tap");
          update(tokens);
        })}
      {allocated > 0 &&
        secondary(t("Začať odznova", "Začít znovu", "Start over"), () => {
          haptic("warning");
          update(EMPTY);
        })}
    </View>
  );
}
