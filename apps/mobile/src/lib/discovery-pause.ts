import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "./supabase";

export const pauseNotice =
  "Pozastavujem objavovanie nových ľudí. Chcem ti venovať viac času a lepšie ťa spoznať.";
export const resumeNotice = "Obnovujem objavovanie nových ľudí.";

export function useDiscoveryPause(userId: string | undefined, enabled = true) {
  const client = useQueryClient();
  const key = ["discovery-pause", userId];
  const status = useQuery({
    queryKey: key,
    enabled: Boolean(userId && enabled),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("discovery_paused");
      if (error) throw error;
      return data === true;
    },
  });
  const change = useMutation({
    mutationFn: async (matchId: string | null) => {
      const { data, error } = await supabase.rpc("set_discovery_pause", { p_match_id: matchId });
      if (error) throw error;
      return data === true;
    },
    onMutate: async () => {
      await client.cancelQueries({ queryKey: key });
    },
    onSuccess: (paused) => {
      client.setQueryData(key, paused);
      void client.invalidateQueries({ queryKey: ["inbox", userId] });
      void client.invalidateQueries({ queryKey: ["thread-messages"] });
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ["discover", userId] });
    },
  });
  return { status, change };
}
