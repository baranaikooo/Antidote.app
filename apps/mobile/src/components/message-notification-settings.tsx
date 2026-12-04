import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { readMessageAlertSettings, saveMessageAlertSettings } from "@/lib/message-alerts";
import {
  DEFAULT_ALERT_OPTIONS,
  hasAndroidPush,
  readNotificationOptions,
  saveNotificationOptions,
  type NativeAlertOptions,
} from "@/lib/notifications";
import { useAppTheme } from "@/lib/theme-context";

type Notice = { text: string; error?: boolean };

function ToggleRow({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const { palette } = useAppTheme();
  return (
    <View style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text style={{ flex: 1, color: palette.foreground, fontSize: 14 }}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={checked}
        onValueChange={onChange}
        disabled={disabled}
      />
    </View>
  );
}

function SaveButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { palette } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: 999,
        backgroundColor: palette.secondary,
        opacity: disabled ? 0.6 : 1,
        justifyContent: "center",
        alignItems: "center",
        paddingHorizontal: 16,
      }}
    >
      <Text style={{ color: palette.foreground, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

function Feedback({ notice }: { notice: Notice | null }) {
  const { palette } = useAppTheme();
  return (
    notice && (
      <Text
        selectable
        accessibilityLiveRegion="polite"
        style={{ color: notice.error ? palette.destructive : palette.mutedForeground }}
      >
        {notice.text}
      </Text>
    )
  );
}

export function MessageNotificationSettings({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const [settings, setSettings] = useState(() => readMessageAlertSettings(userId));
  const [notice, setNotice] = useState<Notice | null>(null);

  const save = () => {
    try {
      saveMessageAlertSettings(userId, settings);
      setNotice({ text: "Nastavenia upozornení sú uložené na tomto zariadení." });
    } catch (error) {
      setNotice({
        text:
          error instanceof RangeError
            ? "Zadaj dva platné a rôzne časy (HH:MM)."
            : "Nastavenia sa nepodarilo uložiť.",
        error: true,
      });
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: palette.mutedForeground, lineHeight: 20 }}>
        Upozornenie sa zobrazí, keď máš Antidote otvorené. Správy nájdeš v schránke aj počas tichých
        hodín.
      </Text>
      <ToggleRow
        label="Zobrazovať upozornenia v aplikácii"
        checked={settings.enabled}
        onChange={(enabled) => setSettings({ ...settings, enabled })}
      />
      {settings.enabled && (
        <>
          <ToggleRow
            label="Tiché hodiny"
            checked={settings.quiet}
            onChange={(quiet) => setSettings({ ...settings, quiet })}
          />
          {settings.quiet && (
            <View style={{ flexDirection: "row", gap: 12 }}>
              {(
                [
                  { key: "start", label: "Od" },
                  { key: "end", label: "Do" },
                ] as const
              ).map(({ key, label }) => (
                <View key={key} style={{ flex: 1, gap: 5 }}>
                  <Text style={{ color: palette.foreground }}>{label}</Text>
                  <TextInput
                    accessibilityLabel={`${label} (HH:MM)`}
                    value={settings[key]}
                    placeholder="HH:MM"
                    placeholderTextColor={palette.mutedForeground}
                    maxLength={5}
                    onChangeText={(value) => setSettings({ ...settings, [key]: value })}
                    style={{
                      color: palette.foreground,
                      backgroundColor: palette.muted,
                      borderRadius: 12,
                      padding: 12,
                      minHeight: 48,
                    }}
                  />
                </View>
              ))}
            </View>
          )}
        </>
      )}
      <Feedback notice={notice} />
      <SaveButton label="Uložiť upozornenia" onPress={save} />
      {hasAndroidPush() && <AndroidNotificationSettings userId={userId} />}
    </View>
  );
}

function AndroidNotificationSettings({ userId }: { userId: string }) {
  const { palette } = useAppTheme();
  const queryClient = useQueryClient();
  const queryKey = ["notif-options", userId];
  const savedQuery = useQuery({ queryKey, queryFn: readNotificationOptions });
  const [options, setOptions] = useState<NativeAlertOptions | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const saved = savedQuery.data ?? DEFAULT_ALERT_OPTIONS;
  const current = options ?? saved;
  const mutation = useMutation({
    mutationFn: (next: NativeAlertOptions) => saveNotificationOptions(userId, next, saved),
    onSuccess: (ok, next) => {
      if (ok) {
        queryClient.setQueryData(queryKey, next);
        setOptions(null);
        setNotice({ text: "Upozornenia Androidu sú uložené." });
      } else {
        setNotice({ error: true, text: "Povoľ upozornenia pre Antidote v nastaveniach Androidu." });
      }
    },
    onError: () =>
      setNotice({ error: true, text: "Nastavenia sa nepodarilo uložiť. Skús to znova." }),
  });

  if (savedQuery.isPending) return null;
  if (savedQuery.isError) {
    return (
      <>
        <Feedback
          notice={{ text: "Nastavenia Android upozornení sa nepodarilo načítať.", error: true }}
        />
        <SaveButton label="Skúsiť znova" onPress={() => void savedQuery.refetch()} />
      </>
    );
  }
  const changed =
    current.chat_messages !== saved.chat_messages || current.voice_replies !== saved.voice_replies;
  const edit = (name: keyof NativeAlertOptions, checked: boolean) => {
    setOptions({ ...current, [name]: checked });
    setNotice(null);
  };
  return (
    <View
      style={{
        gap: 10,
        paddingTop: 16,
        marginTop: 8,
        borderTopColor: palette.border,
        borderTopWidth: 1,
      }}
    >
      <Text accessibilityRole="header" style={{ color: palette.foreground, fontWeight: "700" }}>
        Upozornenia Androidu
      </Text>
      <ToggleRow
        label="Nové správy"
        checked={current.chat_messages}
        disabled={mutation.isPending}
        onChange={(value) => edit("chat_messages", value)}
      />
      <ToggleRow
        label="Odpovede na spoločnú otázku"
        checked={current.voice_replies}
        disabled={mutation.isPending}
        onChange={(value) => edit("voice_replies", value)}
      />
      <Feedback notice={notice} />
      <SaveButton
        label={mutation.isPending ? "Ukladám…" : "Uložiť upozornenia Androidu"}
        disabled={!changed || mutation.isPending}
        onPress={() => mutation.mutate(current)}
      />
    </View>
  );
}
