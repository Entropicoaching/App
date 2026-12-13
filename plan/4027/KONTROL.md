# Kontrol af ordre 4027 (gren e2e-claim-rpc-4027, commit 6f751f1f)

KONTROL PASS

- Diff ecfaf493..HEAD rammer kun e2e/mock-supabase.mjs, e2e/ny-atlet-ikke-koblet-4027.spec.mjs, package.json og to billeder i plan/4027. Ingen src-aendringer, ingen noegler, ingen rigtige atletnavne (kun Testatlet Fire og e2e.test-mails).
- Mocken claim_athlete_profile_v3 kobler kun en raekke med samme mail (case-uafhaengigt) og user_id null, og raiser ellers P0001 med teksten "No unclaimed athlete profile matches this login".
- Ny e2e paa egne porte (5437/8937): OK. Kendt pageerror "Traeningskonteksten kan ikke laengere gemme" under andet login er src-adfaerd, ikke rettet her.
- ny-klient-2059.spec.mjs (5438/8938) fejler paa "+ Tilfoej traening" (timeout). Samme fejl paa basiscommit ecfaf493 (5439/8939), saa den er allerede-eksisterende og ikke skyldes denne ordre.
- Egne processer afsluttet, ingen vinduer aabnet, ikke hele suiten koert.
