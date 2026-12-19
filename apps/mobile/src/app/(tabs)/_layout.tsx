import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import React, { useMemo } from "react";
import { useSharedValue } from "react-native-reanimated";
import { GlassDock } from "@/components/glass-dock";
import { useAuth } from "@/lib/auth-context";
import { fetchConversationInbox } from "@/lib/conversation-inbox";
import { DockScrollContext } from "@/lib/dock-scroll";
import { useInboxVideos } from "@/lib/inbox-videos";
import { useAppLocale } from "@/lib/locale-context";
import { useWarmClip } from "@/lib/use-warm-clip";

export default function TabsLayout() {
  const { user, profile, profileLoaded, profileLoadFailed, ready } = useAuth();
  const { t } = useAppLocale();
  const index = useSharedValue(0);
  const messages = useSharedValue(0);
  const profileDock = useSharedValue(0);
  const dockProgress = useMemo(() => ({ index, messages, profile: profileDock }), [index, messages, profileDock]);

  const inboxQuery = useQuery({
    queryKey: ["inbox", user?.id],
    enabled: Boolean(user?.id && profile?.topPriority),
    queryFn: () => fetchConversationInbox(user!.id),
    refetchInterval: 20_000,
  });

  const conversations = inboxQuery.data?.conversations;
  const covers = useInboxVideos(user?.id, conversations);
  const slots = profile?.customization?.videoOrder ?? [0, 1, 2, 3];
  useWarmClip(slots.map((slot) => profile?.videoUrls?.[slot]).find(Boolean));
  useWarmClip(conversations?.slice(0, 4).map((item) => covers.data?.[item.matchId]).find(Boolean));

  if (user && profileLoadFailed && !profileLoaded) return <Redirect href="/" />;
  if (!ready || !profileLoaded) return null;
  if (!user) return <Redirect href="/landing" />;
  if (!profile?.topPriority) return <Redirect href="/onboarding" />;

  const unread = inboxQuery.data?.conversations.filter((conversation) => conversation.unread).length ?? 0;

  return (
    <DockScrollContext value={dockProgress}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassDock {...props} unread={unread} />}>
        <Tabs.Screen name="index" options={{ title: t("Spojenia", "Spojení", "Matches") }} />
        <Tabs.Screen name="messages" options={{ title: t("Správy", "Zprávy", "Messages") }} />
        <Tabs.Screen name="profile" options={{ title: t("Profil", "Profil", "Profile") }} />
      </Tabs>
    </DockScrollContext>
  );
}
