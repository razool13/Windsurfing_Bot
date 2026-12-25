export const MAX_SIDE = 1600

/** Shrinks a photo and drops its metadata (including location). Throws if the browser cannot read the format. */
export async function toJpeg(file: Blob, max = MAX_SIDE): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close()
  return new Promise((yes, no) => c.toBlob(b => (b ? yes(b) : no(new Error('image'))), 'image/jpeg', 0.85))
}
