import type { FavoriteSong } from "@antidote/shared";
import { Check, Disc3, Search, Trash2, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { MotionPressable } from "@/components/motion-pressable";
import { ProfileSong } from "@/components/profile-card-details";
import { ProfileAction, ProfileSheet } from "@/components/profile-sheet";
import { useHaptic } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme-context";
import { useFavoriteSongSearch } from "@/lib/use-favorite-song-search";
import { typography } from "@/typography";
import { Radius } from "@/theme";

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
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pause = useRef<(() => void) | null>(null);
  const { results, searching, failed, submit } = useFavoriteSongSearch(query);
  const trimmedQuery = query.trim();
  const isDefaultView = trimmedQuery.length < 2;
  const canSearch = trimmedQuery.length >= 2 && !busy;

  function isSelectedSong(song: FavoriteSong) {
    return Boolean(current && current.title === song.title && current.artist === song.artist);
  }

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

  const stickyHeader = (
    <>
      <Text
        style={{
          color: palette.mutedForeground,
          fontSize: 13,
          lineHeight: 18,
          fontFamily: typography.body,
        }}
      >
        Vyhľadaj skladbu, interpreta alebo vlož odkaz zo Spotify.
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: 16,
            borderCurve: "continuous",
            backgroundColor: palette.muted,
            borderWidth: 1,
            borderColor: focused ? palette.inkBorder : palette.border,
          }}
        >
          <Search size={17} color={palette.mutedForeground} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={submit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            placeholder="Názov skladby, interpret alebo link…"
            placeholderTextColor={palette.mutedForeground}
            accessibilityLabel="Hľadať skladbu alebo interpreta"
            style={{
              flex: 1,
              color: palette.foreground,
              fontSize: 15,
              fontFamily: typography.body,
              paddingVertical: 10,
            }}
          />
          {query.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Vymazať hľadanie"
              hitSlop={6}
              onPress={() => {
                haptic("tap");
                setQuery("");
              }}
              style={{
                width: 28,
                height: 28,
                borderRadius: Radius.md,
                backgroundColor: palette.secondary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={14} color={palette.foreground} />
            </Pressable>
          )}
        </View>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Hľadať"
          accessibilityState={{ disabled: searching || !canSearch }}
          disabled={searching || !canSearch}
          onPress={() => {
            haptic("tap");
            submit();
          }}
          style={{
            minHeight: 48,
            paddingHorizontal: 16,
            borderRadius: 16,
            borderCurve: "continuous",
            backgroundColor: canSearch ? palette.accent : palette.muted,
            borderWidth: 1,
            borderColor: canSearch ? palette.accent : palette.border,
            alignItems: "center",
            justifyContent: "center",
            opacity: searching || !canSearch ? 0.55 : 1,
          }}
        >
          {searching ? (
            <ActivityIndicator
              size="small"
              color={canSearch ? palette.accentForeground : palette.foreground}
            />
          ) : (
            <Text
              style={{
                color: canSearch ? palette.accentForeground : palette.foreground,
                fontSize: 14,
                fontFamily: typography.strong,
              }}
            >
              Hľadať
            </Text>
          )}
        </MotionPressable>
      </View>
    </>
  );

  return (
    <ProfileSheet
      title="Obľúbená skladba"
      visible={visible}
      onClose={close}
      onClosed={onClosed}
      closeDisabled={busy}
      fullHeight
      stickyHeader={stickyHeader}
    >
      {!!error && (
        <View
          style={{
            padding: 12,
            borderRadius: Radius.md,
            backgroundColor: palette.resonanceGlow,
            borderWidth: 1,
            borderColor: palette.destructive,
          }}
        >
          <Text accessibilityRole="alert" style={{ color: palette.destructive, fontSize: 13 }}>
            {error}
          </Text>
        </View>
      )}

      {current && isDefaultView && (
        <View style={{ gap: 10 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.mutedForeground,
              fontSize: 13,
              fontFamily: typography.strong,
            }}
          >
            Aktuálne na profile
          </Text>
          <ProfileSong
            song={current}
            selected
            beforePlay={() => pause.current?.()}
            registerPause={(fn) => {
              pause.current = fn;
            }}
            selectionAction={
              <ProfileAction
                label="Vybraná"
                sage
                disabled
                onPress={() => {}}
                style={{ minHeight: 44, paddingHorizontal: 12 }}
              >
                <Check size={14} color={palette.sageForeground} />
              </ProfileAction>
            }
          />
          <ProfileAction
            label="Odstrániť skladbu z profilu"
            danger
            disabled={busy}
            onPress={() => void save(null)}
          >
            <Trash2 size={15} color={palette.destructive} />
          </ProfileAction>
        </View>
      )}

      {searching && (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
            <ActivityIndicator size="small" color={palette.accentInk} />
            <Text
              style={{
                color: palette.mutedForeground,
                fontSize: 14,
                fontFamily: typography.body,
              }}
            >
              Hľadám skladby…
            </Text>
          </View>
          {[0, 1, 2].map((index) => (
            <View
              key={index}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 12,
                borderRadius: 18,
                borderCurve: "continuous",
                backgroundColor: palette.muted,
                borderWidth: 1,
                borderColor: palette.border,
                opacity: 0.7 - index * 0.15,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  backgroundColor: palette.secondary,
                }}
              />
              <View style={{ flex: 1, gap: 8 }}>
                <View
                  style={{
                    width: "68%",
                    height: 13,
                    borderRadius: 6,
                    backgroundColor: palette.secondary,
                  }}
                />
                <View
                  style={{
                    width: "44%",
                    height: 11,
                    borderRadius: 6,
                    backgroundColor: palette.secondary,
                  }}
                />
              </View>
            </View>
          ))}
        </View>
      )}

      {!searching && failed && (
        <View
          style={{
            padding: 16,
            borderRadius: 18,
            borderCurve: "continuous",
            backgroundColor: palette.muted,
            borderWidth: 1,
            borderColor: palette.border,
            gap: 12,
            alignItems: "flex-start",
          }}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: palette.destructive, fontSize: 14, fontFamily: typography.strong }}
          >
            Skladby sa nepodarilo načítať. Skús to znova.
          </Text>
          <ProfileAction
            label="Skúsiť znova"
            disabled={busy}
            onPress={() => {
              haptic("tap");
              submit();
            }}
          />
        </View>
      )}

      {!searching && !failed && results.length === 0 && (
        <View
          style={{
            paddingVertical: 28,
            paddingHorizontal: 16,
            borderRadius: 18,
            borderCurve: "continuous",
            backgroundColor: palette.muted,
            borderWidth: 1,
            borderColor: palette.border,
            alignItems: "center",
            gap: 8,
          }}
        >
          <Disc3 size={28} color={palette.mutedForeground} />
          <Text
            style={{
              color: palette.foreground,
              fontSize: 16,
              fontFamily: typography.strong,
              textAlign: "center",
            }}
          >
            Nenašli sa žiadne skladby
          </Text>
          <Text
            style={{
              color: palette.mutedForeground,
              fontSize: 13,
              lineHeight: 19,
              fontFamily: typography.body,
              textAlign: "center",
            }}
          >
            Skús iný názov, interpreta alebo vlož odkaz priamo zo Spotify.
          </Text>
        </View>
      )}

      {!searching && !failed && results.length > 0 && (
        <View style={{ gap: 12 }}>
          <Text
            accessibilityRole="header"
            style={{
              color: palette.mutedForeground,
              fontSize: 13,
              fontFamily: typography.strong,
              marginTop: current && isDefaultView ? 4 : 0,
            }}
          >
            {isDefaultView ? "Návrhy skladieb" : `Výsledky vyhľadávania (${results.length})`}
          </Text>
          {results.map((song) => {
            const selected = isSelectedSong(song);
            return (
              <ProfileSong
                key={song.id}
                song={song}
                selected={selected}
                beforePlay={() => pause.current?.()}
                registerPause={(fn) => {
                  pause.current = fn;
                }}
                selectionAction={
                  <ProfileAction
                    label={selected ? "Vybraná" : "Vybrať"}
                    primary={!selected}
                    sage={selected}
                    disabled={busy}
                    onPress={() => void save(song)}
                    style={{ minHeight: 44, paddingHorizontal: 14 }}
                  >
                    {selected ? <Check size={14} color={palette.sageForeground} /> : null}
                  </ProfileAction>
                }
              />
            );
          })}
        </View>
      )}

      {current && !isDefaultView && (
        <ProfileAction
          label="Odstrániť skladbu z profilu"
          danger
          disabled={busy}
          onPress={() => void save(null)}
        >
          <Trash2 size={15} color={palette.destructive} />
        </ProfileAction>
      )}
    </ProfileSheet>
  );
}
