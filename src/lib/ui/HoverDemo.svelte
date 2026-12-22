<!-- Shows with the values in use when a pane is enlarged and when it goes back. The pointer can take over. -->
<script lang="ts">
  import { within, zoneOf, type Box } from '../hover'
  import { still } from '../motion'
  import { prefs } from '../settings.svelte'

  let W = $state(0), H = $state(0), mine = $state(false)
  let p = $state({ x: 30, y: 30 }), open = $state(-1), wait = $state(0), step = $state(''), clicked = $state(0)
  /** One pixel of the window is this much here. */
  const k = $derived(W / Math.max(innerWidth, 900))
  const top = 16
  const panes = $derived([0, 1, 2, 3].map((i): Box => { const w = W / 2, h = (H - top) / 2, x = (i % 2) * w, y = top + (i >> 1) * h; return { left: x, top: y, right: x + w, bottom: y + h } }))
  const zones = $derived(panes.map((b) => zoneOf(b, prefs.hoverZone, prefs.hoverSize, 13)))
  const panel = $derived({ left: W * 0.19, top: top + (H - top) * 0.07, right: W * 0.81, bottom: H - (H - top) * 0.07 })
  const edge = $derived(Math.max(0, prefs.leaveMargin * k))
  const on = $derived(prefs.hover !== 'off')
  const s = (ms: number) => `${ms / 1000} s`

  /** What Muntin does with a pointer at `p`, `dt` ms after the last time. */
  function run(dt: number, moved: boolean) {
    if (open < 0) {
      const i = zones.findIndex((z) => within(z, p.x, p.y))
      if (i < 0 || !on) { wait = 0; step = on ? 'Outside the area, nothing happens' : 'Panes stay as they are'; return }
      if (moved) wait = 0
      wait += dt
      step = `Rests in the area for ${s(prefs.hoverDelay)}`
      if (wait >= prefs.hoverDelay) { open = i; wait = 0 }
    } else if (within(panel, p.x, p.y, edge)) { wait = 0; step = 'Stays open here' }
    else if (prefs.leaveDelay < 0) { wait = 0; step = 'Closes with Esc or a click' }
    else { wait += dt; step = prefs.leaveDelay ? `Closes after ${s(prefs.leaveDelay)} outside` : 'Closes right away'; if (wait >= prefs.leaveDelay) { open = -1; wait = 0 } }
  }

  /** The pointer's own round: past an edge, to a pane, and out again. */
  let round = 0, leg = 0, since = 0, from = { x: 30, y: 30 }
  function guide(dt: number): boolean {
    const i = [1, 2, 0, 3][round % 4]!, b = panes[i]!, z = zones[i]!
    const stops = [
      { x: i % 2 ? b.right - 6 : b.left + 6, y: b.bottom - 8, stay: 350 },
      { x: (z.left + z.right) / 2 + 6, y: (z.top + z.bottom) / 2, stay: prefs.hoverDelay + 900 },
      { x: W * 0.5, y: H * 0.6, stay: 500 },
      { x: i % 2 ? W - 7 : 7, y: H * 0.72, stay: Math.max(prefs.leaveDelay, 0) + 900 },
    ]
    const to = stops[leg]!, go = 620
    since += dt
    const t = Math.min(since / go, 1), f = t * t * (3 - 2 * t)
    if (t < 1) p = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f }
    else if (since - dt < go) p = { x: to.x, y: to.y }
    if (since > go + to.stay) {
      if (leg === 3 && open >= 0) { open = -1; clicked++ }
      from = { x: to.x, y: to.y }
      since = 0
      leg = (leg + 1) % 4
      if (!leg) round++
    }
    return t < 1
  }

  let resting = 0
  $effect(() => {
    let id = 0, last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(now - last, 60)
      last = now
      if (W && !document.hidden) { if (mine) run(dt, (resting += dt) < 40); else if (!still()) run(dt, guide(dt)) }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  })
  function take(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), q = { x: e.clientX - r.left, y: e.clientY - r.top }
    if (Math.hypot(q.x - p.x, q.y - p.y) > 3) resting = 0
    p = q
    mine = true
  }
  function leave() { mine = false; from = { ...p }; since = 0; leg = 0 }
  const part = $derived(open < 0 ? wait / Math.max(prefs.hoverDelay, 1) : wait / Math.max(prefs.leaveDelay, 1))
  const px = (b: Box, by = 0) => `left:${b.left - by}px;top:${b.top - by}px;width:${b.right - b.left + by * 2}px;height:${b.bottom - b.top + by * 2}px`
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<figure>
  <div class={['stage', { mine }]} bind:clientWidth={W} bind:clientHeight={H} onpointermove={take} onpointerleave={leave} onpointerdown={() => { if (open >= 0 && !within(panel, p.x, p.y)) { open = -1; clicked++ } }} aria-hidden="true">
    <div class="head"><i></i><i></i><i></i></div>
    {#each panes as b, i}<div class="pane" style={px(b)}><b></b>{#each [70, 88, 52] as w}<u style:width="{w}%"></u>{/each}</div>{#if on}<div class={['zone', { hot: open < 0 && within(zones[i]!, p.x, p.y) }]} style={px(zones[i]!)}></div>{/if}{/each}
    <div class={['veil', { up: open >= 0 }]}>
      <div class="keep" style="{px(panel, edge)};border-radius:{8 + edge}px"></div>
      <div class="panel" style="{px(panel)};transform-origin:{open % 2 > 0 ? 100 : 0}% {open > 1 ? 100 : 0}%"><b></b>{#each [64, 90, 78, 40, 84, 56] as w}<u style:width="{w}%"></u>{/each}</div>
    </div>
    <svg class="hand" style:transform="translate({p.x}px, {p.y}px)" viewBox="-16 -16 40 40">
      {#key clicked}{#if clicked}<circle class="click" r="9" />{/if}{/key}
      {#if wait > 30}<circle class="track" r="11" /><circle class="ring" r="11" pathLength="1" stroke-dasharray="{Math.min(part, 1)} 1" transform="rotate(-90)" />{/if}
      {#if !mine}<path d="M0 0v14l3.8-3.4 2.6 5.9 2.3-1-2.6-5.8h5z" />{/if}
    </svg>
  </div>
  <figcaption><b>{step}</b><span>{mine ? 'You have the pointer' : 'Move in here to try it'}</span></figcaption>
</figure>

<style>
  figure { margin: 26px 0 10px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .stage { position: relative; height: 236px; overflow: hidden; background: var(--bg); } .mine { cursor: default; }
  .head { height: 16px; display: flex; justify-content: center; align-items: center; gap: 4px; background: var(--panel); border-bottom: 1px solid var(--line); } .head i { width: 12px; height: 3px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 18%, transparent); } .head i:nth-child(2) { width: 22px; background: var(--dim); }
  .pane, .panel { position: absolute; padding: 9px 12px; display: grid; gap: 7px; align-content: start; } .pane { box-shadow: 0 0 0 .5px var(--line); }
  .stage b { width: 34%; height: 5px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 48%, transparent); margin-bottom: 4px; } u { height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 13%, transparent); }
  .zone { position: absolute; border: 1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent); border-radius: 7px; background: color-mix(in srgb, var(--accent) 7%, transparent); transition: background .15s, border-color .15s; } .hot { background: color-mix(in srgb, var(--accent) 20%, transparent); border-color: var(--accent); }
  .veil { position: absolute; inset: 16px 0 0; background: color-mix(in srgb, var(--bg) 62%, transparent); opacity: 0; transition: opacity .15s; margin-top: -16px; clip-path: inset(16px 0 0); } .up { opacity: 1; }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 14px 34px rgb(0 0 0 / .3); transform: scale(.6); opacity: 0; transition: transform .2s cubic-bezier(.2,.8,.2,1), opacity .12s; } .up .panel { transform: none; opacity: 1; }
  .keep { position: absolute; border: 1.5px dashed color-mix(in srgb, var(--wait) 60%, transparent); background: color-mix(in srgb, var(--wait) 9%, transparent); }
  .hand { position: absolute; left: -16px; top: -16px; width: 40px; height: 40px; pointer-events: none; overflow: visible; } path { fill: var(--ink); stroke: var(--panel); stroke-width: 1; }
  circle { fill: none; stroke-width: 2.5; } .track { stroke: color-mix(in srgb, var(--ink) 14%, transparent); } .ring { stroke: var(--accent); stroke-linecap: round; } .click { stroke: var(--accent); animation: click .4s ease-out forwards; }
  @keyframes click { from { opacity: 1; transform: scale(.4); } to { opacity: 0; transform: scale(1.7); } }
  figcaption { display: flex; justify-content: space-between; gap: 12px; padding: 9px 14px; border-top: 1px solid var(--line); background: var(--soft); font-size: 13.5px; } figcaption b { font-weight: 600; } figcaption span { color: var(--dim); }
</style>
