<script lang="ts" module>
  import type { SideTab } from '../types'
  export const icons = {
    needs: 'M8 1.5 14.5 13.5h-13zM8 6v3.6M8 11.4v.4', reply: 'M2 3h12v8H7.5L4.5 13.8V11H2z', done: 'M2.5 8.5 6.3 12.2 13.5 4',
    failed: 'M3.5 3.5l9 9M12.5 3.5l-9 9', conflict: 'M4 2v5l4 3 4-3V2M8 10v4', limit: 'M2 12a6 6 0 1 1 12 0M8 12l3-4',
    picture: 'M2 3h12v10H2zM2 11.5l3.5-3.500 2.800 2.800 2-2L14 12M10.500 5.700v.4', bell: 'M4 11V7a4 4 0 0 1 8 0v4l1.2 1.2H2.8zM6.6 14h2.8', gear: 'M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7M10.5 3v3M5.5 10v3',
    grid: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z', expand: 'M9.5 2H14v4.5M6.5 14H2V9.5M14 2 9.5 6.5M2 14l4.5-4.5', close: 'M4 4l8 8M12 4l-8 8',
    terminal: 'M2 3h12v10H2zM4.5 6l2 2-2 2M8.5 10.2h3',
    note: 'M8 2l1.5 4.5L14 8l-4.5 1.500L8 14l-1.500-4.500L2 8l4.500-1.500z',
    panes: 'M2 2.5h12v11H2zM9.5 2.500v11M9.500 8.500H14', swap: 'M3 5.500h9.500L10 3M13 10.500H3.500L6 13', sleep: 'M13.500 9.500A6 6 0 0 1 6.500 2.500a6 6 0 1 0 7 7z',
    agents: 'M5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM1.700 13c0-2 1.500-3.500 3.300-3.500S8.300 11 8.300 13M11 8.300a1.600 1.600 0 1 0 0-3.200 1.600 1.600 0 0 0 0 3.200zM10.800 10.500c2-.1 3.500 1 3.500 2.500',
    todo: 'M2 4.200l1.200 1.200L5.500 3M8 4.200h6M2 11.200l1.200 1.200 2.300-2.400M8 11.200h6', files: 'M3.500 1.800H9l3.500 3.500v8.900h-9zM9 1.800v3.500h3.500M6 8.500h4M6 11h4',
    history: 'M2.500 13.500V9M6.200 13.500V5M9.800 13.500V7.500M13.500 13.500V2.500', processes: 'M4.500 4.500h7v7h-7zM6.500 2v2.500M9.500 2v2.500M6.500 11.500V14M9.500 11.500V14M2 6.500h2.500M2 9.500h2.500M11.500 6.500H14M11.500 9.500H14',
    manager: 'M8 5.8a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8zM8 5.8v3M3 11.5V10.300a1.500 1.500 0 0 1 1.500-1.500h7a1.500 1.500 0 0 1 1.500 1.500v1.200M1.800 11.500h2.400v2.400H1.800zM6.800 11.500h2.400v2.400H6.800zM8 8.800v2.700M11.800 11.500h2.400v2.400h-2.400z',
    copy: 'M5.5 5.5h8v8h-8zM10.500 5.500v-3h-8v8h3',
    cloud: 'M4.4 12.500h7.200a2.900 2.900 0 0 0 .4-5.800A4.200 4.200 0 0 0 4 6.300a3.100 3.100 0 0 0 .4 6.200z',
    more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
    pin: 'M5.5 2h5l-.7 5 2.2 2.2H4L6.2 7zM8 9.2V14',
    overview: 'M2 3.5h2M6.5 3.5H14M2 8h2M6.5 8H14M2 12.5h2M6.5 12.5H14',
    plus: 'M8 3v10M3 8h10', check: 'M3.500 8.500l3 3 6-7', search: 'M7 2.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM10.300 10.300l3.200 3.200', phone: 'M5 1.800h6v12.400H5zM7.300 12h1.400', left: 'M10 3.500 5.500 8 10 12.500', right: 'M6 3.500 10.500 8 6 12.500', down: 'M3.500 6 8 10.500 12.500 6',
  }
  export type IconName = keyof typeof icons
  export const tabIcon: Record<SideTab, IconName> = { open: 'panes', chat: 'reply', manager: 'manager', overview: 'overview', agents: 'agents', todo: 'todo', files: 'files', usage: 'limit', history: 'history', processes: 'processes', activity: 'bell' }
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props()
</script>

<svg viewBox="0 0 16 16" aria-hidden="true"><path d={icons[name]} /></svg>

<style>
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; flex: none; display: block; }
</style>
