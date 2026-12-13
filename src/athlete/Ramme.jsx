import { createElement } from 'react'
import * as React from 'react'
import { renderVideoSetPicker } from './videoSetSelection.mjs'
// Atlet-visningens faste ramme: VideoCoach-iframen, RPE-guiden, fortryd-toasten,
// bekraeftelses-modalen og topbaren med kontomenuen — JSX'en flyttet uaendret
// ud af AthleteView.jsx (ordre 373). Ingen egen tilstand; alt kommer ind som
// props med samme navne som i AthleteView.
import { signOutHard } from '../supabase'
import { countOfflineSets } from '../offlineSetQueue'
import { guessRoleFromStorage } from '../roleCache'
import { s, today } from '../athleteShared'
import { ATHLETE_VIDEOCOACH_URL } from './videoCoachBro'

// ORDRE 406 (O3 i docs/kritik-403): usendte sæt sendes kun, når samme atlet
// logger ind igen på denne telefon. Det skal atleten vide, før de logger ud.
// Ordre 4016: "Skift til coach-visning" vises kun for en coach (rollehukommelsen for brugeren siger coach, eller role er coach).
// En almindelig atlet ser punktet ikke; rolletjekket ved genindlæsning i App.jsx er uændret.
export function visSkiftTilCoach(role, storage) {
  if (role === 'coach') return true
  try { return guessRoleFromStorage(storage ?? globalThis.localStorage) === 'coach' } catch { return false }
}

function logOutQuestion(unsent) {
  if (!unsent) return 'Log ud af Entropi? Du skal logge ind igen for at fortsætte.'
  return `Log ud af Entropi? Du har ${unsent} sæt, der ikke er sendt endnu. De sendes først, når du logger ind igen på denne telefon med net. Annuller, hvis du vil vente, til de er sendt.`
}

// Ordre 1542 (Marc 16. nov.): datoen i toppen skrives som "man. 16. nov." i stedet for 2026-11-16.
// Kun i den nye visning (entropi2): AthleteView er kildelåst og den gamle vært låst byte for byte
// (previewInitialPresentation), så Ramme ser efter montering, om den står i [data-entropi2-athlete].
const UGEDAGE = ['søn.', 'man.', 'tirs.', 'ons.', 'tors.', 'fre.', 'lør.']
const MAANEDER = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
// Lukkede prøveharnesser erstatter 'react' med kun createElement; så vises datoen som før.
const harHooks = ['useEffect', 'useRef', 'useState'].every(navn => typeof React[navn] === 'function')
function useDanskDatoMedHooks() {
  const ref = React.useRef(null)
  const [dansk, setDansk] = React.useState(false)
  React.useEffect(() => { setDansk(Boolean(ref.current?.closest?.('[data-entropi2-athlete]'))) }, [])
  return [ref, dansk]
}
const useDanskDato = harHooks ? useDanskDatoMedHooks : () => [null, false]
function dagTekst(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso))
  if (!m) return String(iso ?? '')
  const ugedag = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
  return `${UGEDAGE[ugedag]} ${Number(m[3])}. ${MAANEDER[Number(m[2]) - 1]}`
}

function Ramme({
  coachOwnTraining = false, coachNavigation = false,
  videoSetEnabled = false, videoSetReady = false, videoSetPicker,
  accountMenuOpen, askConfirm, athleteId, athleteVideoCoachFrameRef, athleteVideoCoachInstant, athleteVideoCoachOpen, backBtn, confirmDialog, handleRecheckRole,
  onExitPreview, onRecheckRole, openRpePicker, recheckingRole, restartOnboardingGuide, role, setAccountMenuOpen, setConfirmDialog,
  setOpenRpePicker, setShowRpeGuide, showRpeGuide, undoDelete, undoPending, undoToast,
}) {
  const [datoRef, danskDato] = useDanskDato()
  const skiftTilCoach = coachOwnTraining === true || visSkiftTilCoach(role)
  return (
    <>
      {/* Ordre 1610v: en coach, der træner på sin egen profil, filmer som atleten (Marc 17. nov.). */}
      {(role === 'athlete' || coachOwnTraining) && athleteVideoCoachOpen && (
        <div
          role="dialog"
          aria-label="VideoCoach"
          style={{ position: 'fixed', inset: 0, zIndex: 12000, background: '#0f0e0b' }}
        >
          {videoSetEnabled && !videoSetReady ? renderVideoSetPicker(createElement, videoSetPicker) : <iframe
            ref={athleteVideoCoachFrameRef}
            src={athleteVideoCoachInstant ? `${ATHLETE_VIDEOCOACH_URL}&instant=1` : ATHLETE_VIDEOCOACH_URL}
            title="VideoCoach"
            allow="fullscreen"
            allowFullScreen
            style={{ display: 'block', width: '100%', height: '100%', border: 0, background: '#0f0e0b' }}
          />}
        </div>
      )}
      {openRpePicker && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 199 }} onClick={() => setOpenRpePicker(null)} />
      )}
      {showRpeGuide && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9000, background: 'rgba(0,0,0,0.72)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={() => setShowRpeGuide(false)}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#1c1c18', border: '1px solid rgba(237,234,226,0.13)', borderRadius: '12px 12px 0 0', width: '100%', maxWidth: '480px', padding: '1.5rem 1.25rem 2rem', fontFamily: "'IBM Plex Mono', monospace" }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
              <span style={{ fontSize: '0.62rem', letterSpacing: '0.12em', color: '#c8923a', textTransform: 'uppercase' }}>RPE-skala (RTS)</span>
              <button onClick={() => setShowRpeGuide(false)} style={{ background: 'none', border: 'none', color: '#4a4844', cursor: 'pointer', fontSize: '1rem', lineHeight: 1 }}>✕</button>
            </div>
            {[
              { rpe: '10',  label: 'Ingen gentagelser tilbage' },
              { rpe: '9.5', label: 'Muligvis 1 tilbage' },
              { rpe: '9',   label: '1 tilbage' },
              { rpe: '8.5', label: '1 til 2 tilbage' },
              { rpe: '8',   label: '2 tilbage' },
              { rpe: '7.5', label: '2 til 3 tilbage' },
              { rpe: '7',   label: '3 tilbage' },
              { rpe: '6.5', label: '3 til 4 tilbage' },
              { rpe: '6',   label: '4 tilbage' },
              { rpe: '5.5', label: '4 til 5 tilbage' },
            ].map(({ rpe, label }) => (
              <div key={rpe} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.45rem 0', borderBottom: '1px solid rgba(237,234,226,0.06)' }}>
                <span style={{ fontSize: '0.82rem', color: '#c8923a', minWidth: '36px', textAlign: 'right' }}>{rpe}</span>
                <span style={{ fontSize: '0.72rem', color: '#edeae2', letterSpacing: '0.02em' }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Fortryd-toast */}
      {undoToast && (
        <div style={{
          position: 'fixed', bottom: '1.5rem', left: '50%', transform: 'translateX(-50%)',
          background: '#1c1c18', border: '1px solid rgba(237,234,226,0.18)',
          padding: '0.6rem 0.75rem 0.6rem 1.1rem', zIndex: 9999, whiteSpace: 'nowrap',
          display: 'flex', alignItems: 'center', gap: '0.9rem',
          boxShadow: '0 4px 24px rgba(0,0,0,0.55)',
        }}>
          <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.62rem', color: '#b8b4a8', letterSpacing: '0.06em' }}>{undoToast.label}</span>
          <button onClick={undoDelete} disabled={undoPending} style={{ ...s.btnGhost, fontSize: '0.58rem', padding: '0.3rem 0.7rem', color: '#c8923a', borderColor: 'rgba(200,146,58,0.45)', opacity: undoPending ? 0.6 : 1 }}>{undoPending ? '...' : 'Fortryd'}</button>
        </div>
      )}
      {/* Bekræftelses-modal */}
      {confirmDialog && (
        <div onClick={() => setConfirmDialog(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(10,10,8,0.6)', zIndex: 10001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#1c1c18', border: '1px solid rgba(237,234,226,0.13)', padding: '1.5rem', maxWidth: '360px', width: '100%', boxShadow: '0 8px 40px rgba(0,0,0,0.6)' }}>
            <div style={{ fontSize: '0.95rem', color: '#edeae2', lineHeight: 1.5, marginBottom: '1.25rem' }}>{confirmDialog.message}</div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button style={s.btnGhost} onClick={() => setConfirmDialog(null)}>Annuller</button>
              <button style={s.btnPrimary} onClick={() => { const fn = confirmDialog.onConfirm; setConfirmDialog(null); fn && fn() }}>Bekræft</button>
            </div>
          </div>
        </div>
      )}
      {/* Topbar */}
      <div style={coachNavigation === true ? { ...s.topbar, height: 'auto', minHeight: 52, boxSizing: 'border-box', padding: '4px 16px', flexWrap: 'wrap', gap: 8 } : s.topbar}>
        <div style={s.logo}>Entropi<span style={{ color: '#c8923a' }}>.</span>
          {coachOwnTraining === true && <span style={{ display: 'block', fontFamily: 'sans-serif', fontSize: 12, lineHeight: 1.4, letterSpacing: 0, textTransform: 'none', color: '#b8b4a8' }}>Min træning</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', position: 'relative', ...(coachNavigation === true ? { flexWrap: 'wrap', gap: 8, minWidth: 0, maxWidth: '100%' } : {}) }}>
          {backBtn}
          <div ref={datoRef ?? undefined} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', ...(danskDato === true ? { letterSpacing: '0.05em' } : { letterSpacing: '0.1em', textTransform: 'uppercase' }), color: '#a8a498' }}>{danskDato === true ? dagTekst(today()) : today()}</div>
          {/* BUG (ORDRE 20): denne konto-menu fandtes slet ikke før — en atlet
              (eller en coach der ved en fejl var havnet her) havde ingen vej ud
              af appen uden at rydde browser-data manuelt. Log ud skal ALTID
              kunne nås; "Skift til coach-visning" dækker det Marc oplevede: en
              coach-konto der (fx pga. et cachet rolle-opslag, se App.jsx)
              stod fast i atlet-visningen uden at skulle logge helt ud og ind. */}
          {!onExitPreview && (
            <div data-konto-topbar="" style={{ position: 'relative' }}>
              {/* Ordre 2849: i Entropi 2 ligger kontopunkterne under bundnavens Mere. Skjulte knapper bærer de samme handlinger,
                  så BundNav kan trykke på dem uden at AthleteView ændres; topbjælken viser kun dato og titel. */}
              {onRecheckRole && skiftTilCoach && <button type="button" data-konto-proxy="coach" tabIndex={-1} style={{ display: 'none' }}
                onClick={() => { setAccountMenuOpen(false); handleRecheckRole() }} disabled={recheckingRole}>Skift til coach-visning</button>}
              <button type="button" data-konto-proxy="guide" tabIndex={-1} style={{ display: 'none' }}
                onClick={() => { setAccountMenuOpen(false); restartOnboardingGuide() }}>Se guiden igen</button>
              <button type="button" data-konto-proxy="logud" tabIndex={-1} style={{ display: 'none' }}
                onClick={() => { setAccountMenuOpen(false); askConfirm(logOutQuestion(countOfflineSets(athleteId)), () => signOutHard()) }}>Log ud</button>
              <button
                onClick={() => setAccountMenuOpen(o => !o)}
                aria-label="Konto"
                style={{ background: 'transparent', border: 'none', color: '#a8a498', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem', letterSpacing: '0.1em', cursor: 'pointer', minWidth: '44px', minHeight: '44px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              >⋯</button>
              {accountMenuOpen && (
                <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '0.4rem', background: '#1c1c18', border: '1px solid rgba(237,234,226,0.1)', borderRadius: 6, padding: '0.35rem', minWidth: '190px', zIndex: 100, boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
                  {onRecheckRole && skiftTilCoach && (
                    <button
                      onClick={() => { setAccountMenuOpen(false); handleRecheckRole() }}
                      disabled={recheckingRole}
                      style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: '#b8b4a8', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.56rem', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '0.5rem 0.5rem', cursor: recheckingRole ? 'default' : 'pointer' }}
                    >{recheckingRole ? 'Tjekker…' : 'Skift til coach-visning'}</button>
                  )}
                  <button
                    onClick={() => { setAccountMenuOpen(false); restartOnboardingGuide() }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: '#b8b4a8', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.56rem', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '0.5rem 0.5rem', cursor: 'pointer' }}
                  >Se guiden igen</button>
                  <button
                    onClick={() => { setAccountMenuOpen(false); askConfirm(logOutQuestion(countOfflineSets(athleteId)), () => signOutHard()) }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', color: '#e05555', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.56rem', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '0.5rem 0.5rem', cursor: 'pointer' }}
                  >Log ud</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

export default Ramme
