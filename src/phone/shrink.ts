/** Claude sees no more detail than this, and a photo of a phone can be many times as large. */
const SIDE = 2000, LARGE = 3_000_000
/** Drawing it anew also leaves out what a photo says about itself, such as where it was taken. */
export async function shrink(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw 'This phone can’t read that picture.' })
  const by = Math.min(1, SIDE / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * by)); c.height = Math.max(1, Math.round(img.height * by))
  const draw = c.getContext('2d')!, as = (type: string) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no('This phone can’t read that picture.')), type, 0.88))
  draw.imageSmoothingQuality = 'high'
  draw.drawImage(img, 0, 0, c.width, c.height)
  // Screenshots stay sharp as PNG. Photos get far too large that way.
  if (file.type === 'image/png') { const png = await as('image/png'); if (png.size < LARGE) { img.close(); return png } }
  // A JPEG has nothing to see through, and would be black there.
  draw.fillStyle = '#fff'; draw.fillRect(0, 0, c.width, c.height); draw.drawImage(img, 0, 0, c.width, c.height)
  img.close()
  return as('image/jpeg')
}
