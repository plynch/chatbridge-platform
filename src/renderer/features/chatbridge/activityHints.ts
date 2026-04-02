import type { ApprovedAppCatalogEntry } from './approvedCatalog'

export type ActivityTone = 'play' | 'study' | 'practice' | 'explore'

export type ActivityHint = {
  tone: ActivityTone
  label: string
  apps: ApprovedAppCatalogEntry[]
}

const TONE_ORDER: ActivityTone[] = ['play', 'study', 'practice', 'explore']

export function getActivityTone(app: ApprovedAppCatalogEntry): ActivityTone {
  const haystack = `${app.name} ${app.description}`.toLowerCase()

  if (haystack.includes('chess') || haystack.includes('game')) {
    return 'play'
  }
  if (haystack.includes('vocab') || haystack.includes('study') || haystack.includes('word')) {
    return 'study'
  }
  if (haystack.includes('math') || haystack.includes('practice') || haystack.includes('defender')) {
    return 'practice'
  }
  return 'explore'
}

export function getActivityLabel(tone: ActivityTone) {
  switch (tone) {
    case 'play':
      return 'Play'
    case 'study':
      return 'Study'
    case 'practice':
      return 'Practice'
    default:
      return 'Explore'
  }
}

export function getActivityHints(apps: ApprovedAppCatalogEntry[]) {
  const grouped = new Map<ActivityTone, ApprovedAppCatalogEntry[]>()

  for (const app of apps) {
    const tone = getActivityTone(app)
    grouped.set(tone, [...(grouped.get(tone) || []), app])
  }

  return TONE_ORDER.flatMap((tone) => {
    const items = grouped.get(tone)
    if (!items?.length) {
      return []
    }

    return [
      {
        tone,
        label: getActivityLabel(tone),
        apps: items,
      },
    ]
  })
}
