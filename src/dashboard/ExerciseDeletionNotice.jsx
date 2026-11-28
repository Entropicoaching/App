import { useSyncExternalStore } from 'react'
import { exerciseDeletion } from './exerciseDeletion.js'
import { s } from '../dashboardShared.js'

export default function ExerciseDeletionNotice() {
  const entries = useSyncExternalStore(exerciseDeletion.subscribe, exerciseDeletion.getSnapshot, exerciseDeletion.getSnapshot)
  if (!entries.length) return null
  return (
    <div aria-label="Øvelser til sletning" style={{ position: 'fixed', bottom: '5rem', left: '50%', transform: 'translateX(-50%)', width: 'min(90vw, 480px)', zIndex: 10000 }}>
      {entries.map(entry => (
        <div key={entry.id} style={{ background: '#1c1c18', color: '#edeae2', border: '1px solid #c8923a', padding: '0.6rem 0.8rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <span role="status">Øvelse slettet{entry.name ? `: ${entry.name}` : ''}.</span>
          <button style={{ ...s.btnGhost, minHeight: 44 }} disabled={entry.deleting} aria-label={`Fortryd sletning af ${entry.name}`} onClick={() => exerciseDeletion.undo(entry.id)}>Fortryd</button>
        </div>
      ))}
    </div>
  )
}
