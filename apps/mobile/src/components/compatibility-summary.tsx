import type { MatchCompatibility } from "@antidote/shared";
import { Text } from "react-native";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export function CompatibilitySummary({ compatibility }: { compatibility?: MatchCompatibility | null }) {
  const { palette } = useAppTheme();
  if (!compatibility) return null;

  const {
    sharedPriorities,
    priorities,
    candidateTopHighlights,
    sameTrack,
    sameArtist,
    sharedArtistName,
  } = compatibility;
  const [first, second] = sharedPriorities;
  const sentences: string[] = [];
  if (first && second) {
    sentences.push(
      `Pre vás oboch sú dôležité ${first.toLowerCase()} a ${second.toLowerCase()}.`,
    );
  } else if (first) {
    sentences.push(`${first} je pre vás oboch dôležitá.`);
  } else if (!priorities && candidateTopHighlights[0]) {
    sentences.push(`V druhom profile je dôležitá ${candidateTopHighlights[0].toLowerCase()}.`);
  }

  const difference = priorities
    ?.filter(({ viewer, candidate }) => viewer !== candidate)
    .sort((a, b) => Math.abs(b.viewer - b.candidate) - Math.abs(a.viewer - a.candidate))[0];
  if (difference) {
    const side = difference.viewer > difference.candidate ? "pre teba" : "pre druhú stranu";
    sentences.push(`${difference.label} je dôležitejšia ${side}.`);
  }
  if (sameTrack) {
    sentences.push("Obaja ste si vybrali rovnakú skladbu.");
  } else if (sameArtist && sharedArtistName) {
    sentences.push(`Obaja počúvate rovnakého interpreta – ${sharedArtistName}.`);
  }

  if (!sentences.length) return null;
  return (
    <Text
      style={{
        color: palette.foreground,
        fontFamily: typography.body,
        fontSize: 15,
        lineHeight: 22,
      }}
    >
      {sentences.join(" ")}
    </Text>
  );
}
