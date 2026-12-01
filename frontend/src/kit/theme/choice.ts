import { SYSTEM_CHOICE, themes } from './registry.ts'

export const CHOICE_KEY = 'theme-choice'

const safeStorage = (): Storage | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

/** The remembered choice id; System when nothing valid is stored or storage is unavailable. */
export function loadChoice(storage: Storage | undefined = safeStorage()): string {
  try {
    const v = storage?.getItem(CHOICE_KEY)
    return v && themes.some((t) => t.id === v) ? v : SYSTEM_CHOICE
  } catch {
    return SYSTEM_CHOICE
  }
}

export function saveChoice(choice: string, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(CHOICE_KEY, choice)
  } catch {
    // Storage blocked: the choice just won't persist.
  }
}
