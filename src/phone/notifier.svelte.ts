/** Notifications on this phone. The computer sends them through the service of this browser's maker. */
export type Alerts = 'http' | 'home' | 'none' | 'denied' | 'off' | 'on'
type Wishes = { key: string; on: boolean; done: boolean }
const iPhone = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const app = () => matchMedia('(display-mode: standalone)').matches
async function tell(method: string, body?: unknown, path = '/api/push'): Promise<Response> {
  const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).catch(() => { throw 'The computer doesn’t answer.' })
  if (!r.ok) throw (await r.text().catch(() => '')) || 'The computer refused it.'
  return r
}
class Notifier {
  state = $state<Alerts>('off'); done = $state(false); busy = $state(false); problem = $state('')
  private key = ''
  /** Looks at what is possible here, and reads the key ahead: the browser asks the user only right after a tap. */
  async look() {
    this.problem = ''
    if (!isSecureContext) { this.state = 'http'; return }
    if (iPhone && !app()) { this.state = 'home'; return }
    if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) { this.state = 'none'; return }
    if (Notification.permission === 'denied') { this.state = 'denied'; return }
    await this.run(async () => {
      const w = (await (await tell('GET')).json()) as Wishes, reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      this.key = w.key; this.done = w.done
      this.state = w.on && sub && Notification.permission === 'granted' ? 'on' : 'off'
    })
  }
  private async run(work: () => Promise<void>) {
    this.busy = true; this.problem = ''
    try { await work() } catch (e) { this.problem = typeof e === 'string' ? e : `This browser refused it. ${e instanceof Error ? e.message : ''}`.trim() }
    this.busy = false
  }
  private async wish(sub: PushSubscription) {
    const { endpoint, keys } = sub.toJSON()
    await tell('POST', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth, done: this.done })
  }
  turnOn() {
    return this.run(async () => {
      const said = await Notification.requestPermission()
      if (said !== 'granted') { if (said === 'denied') { this.state = 'denied'; return } throw 'The phone hasn’t allowed it yet. Tap Turn on again, and choose Allow when the browser asks. If it doesn’t ask, allow notifications for the browser in the settings of the phone.' }
      await navigator.serviceWorker.register('/sw.js')
      const { pushManager } = await navigator.serviceWorker.ready
      // One from before can be for another key.
      await (await pushManager.getSubscription())?.unsubscribe()
      await this.wish(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this.key }))
      this.state = 'on'
    })
  }
  turnOff() {
    return this.run(async () => {
      await tell('DELETE')
      this.state = 'off'
      await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe()
    })
  }
  alsoDone(on: boolean) {
    return this.run(async () => {
      const was = this.done, sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
      this.done = on
      try { if (!sub) throw 'Turn notifications on again.'; await this.wish(sub) } catch (e) { this.done = was; throw e }
    })
  }
  test() { return this.run(async () => { await tell('POST', undefined, '/api/push/test') }) }
}
export const alerts = new Notifier()
// A tapped notification says where to go.
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.go === 'string') location.hash = e.data.go })
