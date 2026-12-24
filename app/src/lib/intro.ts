// The Dream Slides (req #18): the first-run introduction, shown once before the start screen.
// Only a "seen" flag is stored; nothing about the user.

const KEY = 'xcape.intro.v1'

export function introSeen(): boolean {
  try {
    return localStorage.getItem(KEY) === 'seen'
  } catch {
    return true // no storage: don't trap the user in the intro
  }
}

export function markIntroSeen(): void {
  try {
    localStorage.setItem(KEY, 'seen')
  } catch {
    /* shown again next time; harmless */
  }
}
