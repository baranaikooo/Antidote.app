import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { FavoriteSong } from "@antidote/shared";
import { ProfileSong } from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { useFavoriteSongSearch } from "@/lib/use-favorite-song-search";

export function MusicSheet({
  current,
  visible,
  onClose,
  onClosed,
  onSave,
}: {
  current?: FavoriteSong | null;
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onSave: (song: FavoriteSong | null) => Promise<void>;
}) {
  const { palette } = useAppTheme();
  const haptic = useHaptic();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pause = useRef<(() => void) | null>(null);
  const { results, searching, failed, submit } = useFavoriteSongSearch(query);

  async function save(song: FavoriteSong | null) {
    if (busy) return;
    pause.current?.();
    setBusy(true);
    setError("");
    try {
      await onSave(song);
      onClose();
    } catch {
      haptic("error");
      setError("Skladbu sa nepodarilo uložiť.");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    pause.current?.();
    onClose();
  }

  return (
    <ProfileSheet
      title="Obľúbená skladba"
      visible={visible}
      onClose={close}
      onClosed={onClosed}
      closeDisabled={busy}
      fullHeight
    >
      <Text style={{ color: palette.mutedForeground }}>
        Vyhľadaj skladbu alebo vlož odkaz zo Spotify.
      </Text>
      <TextInput
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={submit}
        returnKeyType="search"
        maxLength={200}
        placeholder="Hľadať skladbu alebo interpreta…"
        placeholderTextColor={palette.mutedForeground}
        accessibilityLabel="Hľadať skladbu alebo interpreta"
        style={{
          color: palette.foreground,
          backgroundColor: palette.muted,
          borderRadius: 14,
          padding: 12,
          fontSize: 15,
        }}
      />
      <View style={{ alignItems: "flex-end" }}>
        <ProfileAction
          label={searching ? "Hľadám…" : "Hľadať"}
          disabled={searching || query.trim().length < 2 || busy}
          onPress={() => {
            haptic("tap");
            submit();
          }}
        />
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          Skladby sa nepodarilo načítať. Skús to znova.
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: palette.destructive }}>
          {error}
        </Text>
      )}
      {!searching && !failed && results.length === 0 && (
        <Text style={{ color: palette.mutedForeground }}>Nenašli sa žiadne skladby.</Text>
      )}
      {!searching && results.length > 0 && (
        <Text accessibilityRole="header" style={{ color: palette.foreground, fontWeight: "700" }}>
          {query.trim().length < 2 ? "Návrhy skladieb" : "Výsledky vyhľadávania"}
        </Text>
      )}
      <View style={{ gap: 8 }}>
        {results.map((song) => (
          <ProfileSong
            key={song.id}
            song={song}
            beforePlay={() => pause.current?.()}
            registerPause={(fn) => {
              pause.current = fn;
            }}
            selectionAction={
              <ProfileAction
                label="Vybrať"
                primary
                disabled={busy}
                onPress={() => void save(song)}
              />
            }
          />
        ))}
      </View>
      {current && (
        <ProfileAction
          label="Odstrániť skladbu z profilu"
          danger
          disabled={busy}
          onPress={() => void save(null)}
        />
      )}
    </ProfileSheet>
  );
}
