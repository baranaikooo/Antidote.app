import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import React, { useMemo } from "react";
import { useSharedValue } from "react-native-reanimated";
import { GlassDock } from "@/components/glass-dock";
import { useAuth } from "@/lib/auth-context";
import { fetchConversationInbox } from "@/lib/conversation-inbox";
import { DockScrollContext } from "@/lib/dock-scroll";

export default function TabsLayout() {
  const { user, profile, profileLoaded, profileLoadFailed, ready } = useAuth();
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

  if (user && profileLoadFailed && !profileLoaded) return <Redirect href="/" />;
  if (!ready || !profileLoaded) return null;
  if (!user) return <Redirect href="/landing" />;
  if (!profile?.topPriority) return <Redirect href="/onboarding" />;

  const unread = inboxQuery.data?.conversations.filter((conversation) => conversation.unread).length ?? 0;

  return (
    <DockScrollContext value={dockProgress}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassDock {...props} unread={unread} />}>
        <Tabs.Screen name="index" options={{ title: "Spojenia" }} />
        <Tabs.Screen name="messages" options={{ title: "Správy" }} />
        <Tabs.Screen name="profile" options={{ title: "Profil" }} />
      </Tabs>
    </DockScrollContext>
  );
}
