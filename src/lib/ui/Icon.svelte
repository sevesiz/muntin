<script lang="ts" module>
  export const icons = {
    needs: 'M8 1.5 14.5 13.5h-13zM8 6v3.6M8 11.4v.4', reply: 'M2 3h12v8H7.5L4.5 13.8V11H2z', done: 'M2.5 8.5 6.3 12.2 13.5 4',
    failed: 'M3.5 3.5l9 9M12.5 3.5l-9 9', conflict: 'M4 2v5l4 3 4-3V2M8 10v4', limit: 'M2 12a6 6 0 1 1 12 0M8 12l3-4',
    bell: 'M4 11V7a4 4 0 0 1 8 0v4l1.2 1.2H2.8zM6.6 14h2.8', gear: 'M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7M10.5 3v3M5.5 10v3',
    grid: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z', expand: 'M9.5 2H14v4.5M6.5 14H2V9.5M14 2 9.5 6.5M2 14l4.5-4.5', close: 'M4 4l8 8M12 4l-8 8',
    terminal: 'M2 3h12v10H2zM4.5 6l2 2-2 2M8.5 10.2h3',
    note: 'M8 2l1.5 4.5L14 8l-4.5 1.500L8 14l-1.500-4.500L2 8l4.500-1.500z',
    more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
    pin: 'M5.5 2h5l-.7 5 2.2 2.2H4L6.2 7zM8 9.2V14',
    overview: 'M2 3.5h2M6.5 3.5H14M2 8h2M6.5 8H14M2 12.5h2M6.5 12.5H14',
    plus: 'M8 3v10M3 8h10',
  }
  export type IconName = keyof typeof icons
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props()
</script>

<svg viewBox="0 0 16 16" aria-hidden="true"><path d={icons[name]} /></svg>

<style>
  svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; flex: none; display: block; }
</style>
