import type { MatchCompatibility } from "@antidote/shared";
import { Text } from "react-native";
import { useAppLocale } from "@/lib/locale-context";
import { useAppTheme } from "@/lib/theme-context";
import { typography } from "@/typography";

export function CompatibilitySummary({ compatibility }: { compatibility?: MatchCompatibility | null }) {
  const { palette } = useAppTheme();
  const { t } = useAppLocale();
  if (!compatibility) return null;

  const {
    sharedPriorities,
    complementPriorities = [],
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
      t(
        `Pre vás oboch sú dôležité ${first.toLowerCase()} a ${second.toLowerCase()}.`,
        `Pro vás oba jsou důležité ${first.toLowerCase()} a ${second.toLowerCase()}.`,
        `You both value ${first.toLowerCase()} and ${second.toLowerCase()}.`,
      ),
    );
  } else if (first) {
    sentences.push(
      t(
        `${first} je pre vás oboch dôležitá.`,
        `${first} je pro vás oba důležitá.`,
        `${first} matters to both of you.`,
      ),
    );
  } else if (!priorities && candidateTopHighlights[0]) {
    sentences.push(
      t(
        `V druhom profile je dôležitá ${candidateTopHighlights[0].toLowerCase()}.`,
        `V druhém profilu je důležitá ${candidateTopHighlights[0].toLowerCase()}.`,
        `${candidateTopHighlights[0]} matters most in this profile.`,
      ),
    );
  }

  if (complementPriorities.length > 0) {
    const joined = complementPriorities.map((label) => label.toLowerCase()).join(" a ");
    sentences.push(
      t(
        `V kategórii ${joined} hľadáš opak a druhý profil ťa dopĺňa.`,
        `V kategorii ${joined} hledáš opak a druhý profil tě doplňuje.`,
        `You seek a complement in ${joined} and this profile balances you.`,
      ),
    );
  }

  const difference = priorities
    ?.filter(({ viewer, candidate, mode }) => mode !== "complement" && viewer !== candidate)
    .sort((a, b) => Math.abs(b.viewer - b.candidate) - Math.abs(a.viewer - a.candidate))[0];
  if (difference) {
    const side =
      difference.viewer > difference.candidate
        ? t("pre teba", "pro tebe", "to you")
        : t("pre druhú stranu", "pro druhou stranu", "to them");
    sentences.push(
      t(
        `${difference.label} je dôležitejšia ${side}.`,
        `${difference.label} je důležitější ${side}.`,
        `${difference.label} matters more ${side}.`,
      ),
    );
  }
  if (sameTrack) {
    sentences.push(
      t(
        "Obaja ste si vybrali rovnakú skladbu.",
        "Oba jste si vybrali stejnou skladbu.",
        "You both picked the same song.",
      ),
    );
  } else if (sameArtist && sharedArtistName) {
    sentences.push(
      t(
        `Obaja počúvate rovnakého interpreta – ${sharedArtistName}.`,
        `Oba posloucháte stejného interpreta – ${sharedArtistName}.`,
        `You both listen to the same artist – ${sharedArtistName}.`,
      ),
    );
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
