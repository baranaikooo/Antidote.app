import { visibleProfileReflection, type ProfilePrompt, type UserProfile } from "@antidote/shared";
import { Eye, Lock } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useLivenessStatus } from "@/components/didit-verification";
import { MatchCardIdentity, ProfileCardDetails } from "@/components/profile-card-details";
import { ProfileAction } from "@/components/profile-sheet";
import { StoryMomentsCard } from "@/components/story-moments-card";
import { useHaptic } from "@/lib/haptics";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

const reveal = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

export function ProfileVisibilityPreview({
  ownerId,
  profile,
  answer,
  prompt,
  videos,
}: {
  ownerId: string;
  profile: Pick<UserProfile, "name" | "age" | "city" | "favoriteSong">;
  answer?: string | null;
  prompt?: ProfilePrompt | null;
  videos: string[];
}) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  const haptic = useHaptic();
  const verification = useLivenessStatus(ownerId);
  const [showVideos, setShowVideos] = useState(false);
  const showing = showVideos && videos.length > 0;
  const caption = { color: palette.mutedForeground, fontSize: 14, lineHeight: 20 };
  const heading = { color: palette.foreground, fontFamily: typography.title, fontSize: 19 };

  return (
    <Animated.View key={showing ? "videos" : "card"} entering={reveal} style={{ gap: 14 }}>
      {showing ? (
        <>
          <Text accessibilityRole="header" style={heading}>
            {t("Po vzájomnom súhlase", "Po vzájemném souhlasu", "After mutual consent")}
          </Text>
          <Text style={caption}>
            {t(
              "Toto je len ukážka. Videá tým s nikým nezdieľaš.",
              "Toto je jen ukázka. Videa tím s nikým nesdílíš.",
              "This is just a preview. It does not share your videos with anyone.",
            )}
          </Text>
          <StoryMomentsCard videos={videos} name={profile.name} age={profile.age} prompt={visibleProfileReflection(answer)} />
        </>
      ) : (
        <>
          <Text accessibilityRole="header" style={heading}>
            {t("V Spojeniach", "Ve Spojeních", "In Matches")}
          </Text>
          <View style={{ backgroundColor: palette.background, padding: 18, borderRadius: 24, gap: 14 }}>
            <MatchCardIdentity
              prominent
              name={profile.name}
              age={profile.age}
              city={profile.city}
              seed={ownerId}
              verified={verification.data?.state === "verified"}
            />
            <ProfileCardDetails
              answer={answer}
              prompt={prompt}
              favoriteSong={profile.favoriteSong}
            />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Lock size={20} color={palette.accentInk} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={heading}>{t("Videá", "Videa", "Videos")}</Text>
              <Text style={caption}>
                {videos.length
                  ? t(
                      "Na karte ich nevidno. V rozhovore sa ukážu, až keď obaja súhlasíte.",
                      "Na kartě nejsou vidět. V rozhovoru se ukážou, až když oba souhlasíte.",
                      "Hidden on your card. They appear in chat only once both of you agree.",
                    )
                  : t("Zatiaľ nemáš žiadne videá.", "Zatím nemáš žádná videa.", "No videos yet.")}
              </Text>
            </View>
          </View>
        </>
      )}
      {videos.length > 0 && (
        <ProfileAction
          label={
            showing
              ? t("Späť na kartu", "Zpět na kartu", "Back to card")
              : t("Náhľad po súhlase", "Náhled po souhlasu", "Preview after consent")
          }
          onPress={() => {
            haptic("tap");
            setShowVideos(!showing);
          }}
        >
          <Eye size={18} color={palette.foreground} />
        </ProfileAction>
      )}
    </Animated.View>
  );
}
