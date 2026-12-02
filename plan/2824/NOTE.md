# 2824 note: atletens trackervisning (2820) paa main, afbryder slukket

DEFAULT_ATLET_VIDEO_TRACKER = false (src/athlete/videoFeedbackPlayback.mjs:9). Marc tester med ?vat2820=1 paa testversionen.
Migrationen ligger nu i supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql (Dhurva koerte den live 2. dec.). Rollback staar i supabase/sql/udkast/.

## Fund til Dhurva: funktionerne kraever status = 'shared'
- get_my_video_playback_v1 og may_play_my_video_v1 kraever begge va.status = 'shared'
  (supabase/migrations/20261202210000_video_atlet_afspilning_2820.sql:20 og :33).
- Coachens svar (video_talesvar og video_coachsvar i supabase/sql/udkast/20261202200000_video_svar_samlet_DRAFT.sql:57 og :174)
  kraever kun at analysen findes og tilhoerer atleten. Svaret aendrer ikke video_analyses.status.
- Coachen kan svare paa analyser med status 'coach_approved' (src/dashboard/useVideoCoachBro.js:129 og :166 henter coach_approved og shared).
- Status bliver kun 'shared', naar coachen selv trykker "Del feedback med atlet" (src/dashboard/reviewBaseline.jsx:238, reviewVideoAnalysis(analysis, 'shared')).
- Konsekvens: svarer coachen paa en video, der staar som 'coach_approved', kan atleten ikke se sin video med stangbane efter svaret.
  Live er de fleste raekker 'coach_approved'.
- Forslag (ny migration, IKKE koert): enten (a) lad begge funktioner acceptere status in ('shared','coach_approved')
  og gem athlete_feedback kun naar den findes, eller (b) lad et coachsvar (insert i video_talesvar/video_coachsvar) saette
  video_analyses.status til 'shared' i en security definer trigger. (a) er den mindste aendring, men viser analysen foer coachen har delt den; Marc afgoer.
