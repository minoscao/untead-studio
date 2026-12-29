export const targetPpi = 300

// Image layers use width in millimetres and scale proportionally, even when rotated.
export function imageResolution(file, widthMm) {
  if (!file?.data?.startsWith('data:image/') || !Number.isFinite(widthMm) || widthMm <= 0) return null
  // Older drafts only have a reliable source size when the preview is the original.
  const width = file.originalWidth ?? (file.src === file.data ? file.width : null)
  if (!width) return { unknown: true }
  const height = file.originalHeight ?? file.height
  const inches = widthMm / 25.4
  const ppi = Math.floor(width / inches + 1e-8)
  const targetWidth = Math.ceil(targetPpi * inches - 1e-8)
  return { width, height, ppi, targetWidth, low: width < targetWidth }
}

export function resolutionWarnings({ faces, files }) {
  const low = [],
    unknown = []
  faces.forEach((face, i) => {
    const images = face.layers
      .filter((a) => a.type === 'image')
      .map((a) =>
        imageResolution(
          files.find((file) => file.name === a.file),
          a.size,
        ),
      )
    if (images.some((image) => image?.low)) low.push(i)
    if (images.some((image) => image?.unknown)) unknown.push(i)
  })
  return { low, unknown }
}
