// Ordre 4258: afsendernavnet i coachens åbne samtale følger Indbakkens regel (coachModel: trimmet navn), og falder tilbage til "Atlet".
export const afsenderNavn = athlete => (typeof athlete?.name === 'string' && athlete.name.trim() ? athlete.name.trim() : 'Atlet')
