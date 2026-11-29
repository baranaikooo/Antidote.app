import { onlineManager, useMutation, type MutationStatus } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { featuredProfileAnswer, type ProfileCustomization } from "@/lib/profile-customization";
import type { UserProfile } from "@/lib/resonance";
import { saveProfileCustomization } from "@/lib/supabase";

const SAVE_DELAY_MS = 400;

type ProfileChange = { userId: string | undefined; customization: ProfileCustomization };

export function useProfileCustomizationAutosave(
  userId: string | undefined,
  onUpdateUser: Dispatch<SetStateAction<UserProfile | null>>,
) {
  const pending = useRef<ProfileChange | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [queued, setQueued] = useState<ProfileChange | null>(null);
  const mutation = useMutation({
    scope: { id: `profile-customization:${userId ?? ""}` },
    mutationFn: async ({ userId: id, customization }: ProfileChange) => {
      if (id && id !== "00000000-0000-0000-0000-000000000001") {
        await saveProfileCustomization(id, customization);
      }
    },
  });
  const { mutate, reset } = mutation;

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const change = pending.current;
    if (!change) return;
    pending.current = null;
    setQueued(null);
    mutate(change);
  }, [mutate]);

  useEffect(() => {
    setQueued(null);
    reset();
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.clearTimeout(timer.current);
      pending.current = null;
    };
  }, [flush, reset, userId]);

  function schedule(customization: ProfileCustomization) {
    const change = { userId, customization };
    onUpdateUser((current) =>
      current && current.id === userId
        ? { ...current, customization, sharedReflection: featuredProfileAnswer(customization) }
        : current,
    );
    pending.current = change;
    setQueued(change);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
  }

  function retry() {
    if (mutation.isError && mutation.variables?.userId === userId && mutation.variables) {
      mutate(mutation.variables);
    }
  }

  const status: MutationStatus | "waiting" =
    queued && queued.userId === userId
      ? "pending"
      : mutation.variables?.userId !== userId
        ? "idle"
        : mutation.isPaused && !onlineManager.isOnline()
          ? "waiting"
          : mutation.status;

  return { schedule, flush, retry, status };
}

export type ProfileCustomizationAutosave = ReturnType<typeof useProfileCustomizationAutosave>;
