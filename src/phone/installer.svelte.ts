/** Muntin on the Home Screen: it opens as an app of its own there, and the browser stays free for other pages. */
type Offer = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
const KEY = 'muntin.phone.install'
export const iPhone = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const inApp = () => matchMedia('(display-mode: standalone)').matches
class Install {
  /** The browser's own question, on browsers that let a page ask it. It works once. */
  offer = $state.raw<Offer | null>(null)
  /** The user closed the note, or installed it. */
  over = $state(false)
  readonly possible = !inApp() && (iPhone || /Android/.test(navigator.userAgent))
  constructor() {
    try { this.over = !!localStorage.getItem(KEY) } catch { /* Then the note comes back. */ }
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.offer = e as Offer })
    addEventListener('appinstalled', () => { this.offer = null; this.close() })
  }
  close() { this.over = true; try { localStorage.setItem(KEY, '1') } catch { /* As above. */ } }
  /** True when the user agreed. */
  async ask(): Promise<boolean> {
    const o = this.offer
    if (!o) return false
    this.offer = null
    await o.prompt()
    return (await o.userChoice).outcome === 'accepted'
  }
}
export const install = new Install()
