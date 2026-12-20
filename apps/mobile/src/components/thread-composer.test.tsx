import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { ThreadComposer } from "./thread-composer";

const mocks = vi.hoisted(() => ({
  dismissKeyboard: vi.fn(),
  animateWidth: vi.fn((width: number) => width),
}));

vi.mock("expo-image", () => ({ Image: () => null }));
vi.mock("react-native-keyboard-controller", () => ({ KeyboardController: { dismiss: mocks.dismissKeyboard } }));
vi.mock("lucide-react-native", () => {
  const Icon = () => null;
  return {
    Image: () => <span data-testid="photo-image-icon" />,
    Mic: Icon,
    Reply: Icon,
    Send: Icon,
    X: Icon,
  };
});
vi.mock("react-native", () => ({
  ActivityIndicator: () => <div data-testid="loading" />,
  ScrollView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  TextInput: React.forwardRef(function MockInput(
    {
      value,
      onChangeText,
      placeholder,
      accessibilityLabel,
    }: {
      value?: string;
      onChangeText?: (v: string) => void;
      placeholder?: string;
      accessibilityLabel?: string;
    },
    _ref,
  ) {
    return (
      <input
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChangeText?.(e.target.value)}
      />
    );
  }),
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => {
  const makeBuilder = () => {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    builder.duration = chain;
    builder.easing = chain;
    builder.springify = chain;
    builder.damping = chain;
    builder.stiffness = chain;
    builder.mass = chain;
    builder.reduceMotion = () => ({});
    return builder;
  };
  return {
    default: {
      View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    },
    Easing: { bezier: () => () => 0 },
    FadeIn: makeBuilder(),
    FadeInDown: makeBuilder(),
    FadeOut: makeBuilder(),
    FadeOutDown: makeBuilder(),
    LinearTransition: makeBuilder(),
    ReduceMotion: { System: "system" },
    useAnimatedStyle: () => ({}),
    useSharedValue: () => React.useMemo(() => ({ set: vi.fn() }), []),
    withTiming: mocks.animateWidth,
  };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@antidote/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@antidote/shared")>();
  return {
    ...actual,
    FEATURED_GIFS: [],
    getFeaturedGifs: () => [],
    isKlipyGif: () => false,
    matchFeaturedGifs: () => [],
  };
});
vi.mock("@/components/motion-pressable", () => ({
  MotionPressable: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/thread-shared-question", () => ({
  ThreadAction: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress}>{label}</button>
  ),
}));
vi.mock("@/components/voice-recorder-box", () => ({
  VoiceRecorderBox: () => <div data-testid="voice-recorder" />,
}));
vi.mock("@/lib/haptics", () => ({ useHaptic: () => vi.fn() }));
vi.mock("@/lib/storage", () => ({
  deleteLocalVoiceDraft: vi.fn(),
  saveLocalVoiceDraft: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/theme-context", () => ({
  useAppTheme: () => ({
    palette: {
      glassBgStrong: "#fff",
      border: "#ddd",
      muted: "#eee",
      mutedForeground: "#666",
      surface: "#fff",
      foreground: "#111",
      accent: "#b83436",
      accentInk: "#b83436",
      accentForeground: "#fff",
      destructive: "#c72121",
    },
  }),
}));
vi.mock("@/lib/uuid", () => ({ createUuid: () => "uuid-1" }));

function renderComposer(
  overrides: Partial<React.ComponentProps<typeof ThreadComposer>> = {},
) {
  const onSendTextOrGif = vi.fn();
  const onBroadcastActivity = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ThreadComposer
        userId="user-1"
        matchId="match-1"
        reply={null}
        sending={false}
        photoError={null}
        voiceFailed={false}
        savedMsgDraft={null}
        initialShowVoiceRecorder={false}
        onClearReply={vi.fn()}
        onSendTextOrGif={onSendTextOrGif}
        onSendPhoto={vi.fn()}
        onSendVoice={vi.fn()}
        onDraftChange={vi.fn()}
        onVoiceCancel={vi.fn()}
        onBroadcastActivity={onBroadcastActivity}
        {...overrides}
      />
    </QueryClientProvider>,
  );
  return { onSendTextOrGif, onBroadcastActivity };
}

describe("ThreadComposer", () => {
  it("keeps the input and action slots mounted when typing starts", () => {
    const { onSendTextOrGif, onBroadcastActivity } = renderComposer();

    expect(screen.getByLabelText("Poslať fotku")).toBeTruthy();
    expect(screen.getByTestId("photo-image-icon")).toBeTruthy();
    expect(screen.getByLabelText("Nahrať hlasovú správu")).toBeTruthy();
    expect(screen.getByLabelText("GIFy")).toBeTruthy();
    expect(screen.getByText("GIF")).toBeTruthy();
    expect(screen.queryByLabelText("Odoslať správu")).toBeNull();

    const input = screen.getByLabelText<HTMLInputElement>("Správa");
    const photoAction = screen.getByLabelText("Poslať fotku");
    const trailingActions = screen.getByLabelText("GIFy").parentElement?.parentElement;
    fireEvent.click(screen.getByLabelText("GIFy"));
    expect(screen.getByLabelText("Hľadať GIFy")).toBeTruthy();
    fireEvent.change(input, { target: { value: "A" } });

    expect(screen.queryByLabelText("Hľadať GIFy")).toBeNull();
    expect(screen.getByLabelText("Správa")).toBe(input);
    expect(screen.getByLabelText("Poslať fotku")).toBe(photoAction);
    expect(screen.getByLabelText("Odoslať správu").parentElement?.parentElement).toBe(trailingActions);
    expect(mocks.animateWidth).toHaveBeenLastCalledWith(72, expect.objectContaining({ duration: 200 }));

    fireEvent.change(input, { target: { value: "  Ahoj svet  " } });

    expect(screen.queryByLabelText("Nahrať hlasovú správu")).toBeNull();
    expect(screen.queryByLabelText("GIFy")).toBeNull();
    expect(onBroadcastActivity).toHaveBeenCalledWith("typing");

    fireEvent.click(screen.getByLabelText("Odoslať správu"));

    expect(onSendTextOrGif).toHaveBeenCalledWith("Ahoj svet");
    expect(input.value).toBe("");
    expect(mocks.animateWidth).toHaveBeenLastCalledWith(90, expect.objectContaining({ duration: 200 }));
    expect(screen.getByLabelText("Poslať fotku")).toBeTruthy();
  });

  it("dismisses the keyboard and keeps recording reachable from an empty draft", () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText("Nahrať hlasovú správu"));
    expect(mocks.dismissKeyboard).toHaveBeenCalledOnce();
    expect(screen.getByTestId("voice-recorder")).toBeTruthy();
  });
});
