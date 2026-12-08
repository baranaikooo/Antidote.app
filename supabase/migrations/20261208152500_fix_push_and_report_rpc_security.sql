alter function public.report_discovered_profile(uuid, text) security definer;
alter function public.register_push_device(text, text, boolean, boolean, boolean, uuid) security definer;
alter function public.notification_options() security definer;
alter function public.set_notification_options(boolean, boolean, boolean) security definer;

notify pgrst, 'reload schema';
