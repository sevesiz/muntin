import type { Found } from './links.svelte'

/** What a conversation needs from the place it is shown in: the window, or the page on the phone. `folder` is what the place knows the session's files by. */
export type Opener = {
  link(url: string): void
  /** The files that names mean, for each name. `seen` are files that its session worked on. */
  find(folder: string, names: string[], seen: string[]): Promise<Found[][]>
  open(file: Found, name: string, line?: number): void
  /** An address that an image can be shown from. */
  picture(file: Found, name: string): Promise<string>
  say(text: string): void
}
export const opener: Opener = { link() {}, find: async () => [], open() {}, picture: async () => '', say() {} }
export const isPicture = (name: string) => /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i.test(name)
