-- ORDRE 2820 ROLLBACK: fjerner de to læse-funktioner igen. Ingen data røres.
drop function if exists public.may_play_my_video_v1(text);
drop function if exists public.get_my_video_playback_v1(uuid);
