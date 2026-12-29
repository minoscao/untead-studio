const database = 'untead-studio'
const storeName = 'drafts'
const maxEdge = 2000
const maxSize = 12 * 1024 * 1024

function openDrafts(owner) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(owner ? database + '-' + owner : database, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function drafts(owner, mode, operation) {
  let db
  try {
    db = await openDrafts(owner)
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode)
      const request = operation(tx.objectStore(storeName))
      // Only report a saved draft after IndexedDB commits the transaction.
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } catch (error) {
    if (error?.name === 'QuotaExceededError') {
      throw new Error('Browser storage is full. Delete an older draft or free up space and try again.')
    }
    throw new Error('Cannot access drafts. Allow site storage in this browser and try again.')
  } finally {
    db?.close()
  }
}

export function getDraft(id, owner) {
  return drafts(owner, 'readonly', (store) => store.get(id))
}

export async function listDrafts(owner) {
  const list = await drafts(owner, 'readonly', (store) => store.getAll())
  return list.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveDraft(design, owner) {
  if (!design?.id) throw new Error('The draft needs an ID before it can be saved.')
  const draft = { ...design, updatedAt: Date.now() }
  await drafts(owner, 'readwrite', (store) => store.put(draft))
  return draft
}

export async function deleteDraft(id, owner, expectedUpdate) {
  await drafts(owner, 'readwrite', (store) => {
    if (expectedUpdate == null) return store.delete(id)
    // Moving an open guest draft must not discard a newer edit from another tab.
    const previous = store.get(id)
    previous.onsuccess = () => {
      if (previous.result?.updatedAt === expectedUpdate) store.delete(id)
    }
    return previous
  })
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reader.onabort = () =>
      reject(new Error('Could not read this file. Try selecting it again.'))
    reader.readAsDataURL(blob)
  })
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(maxEdge, Math.max(1, Math.round(width)))
  canvas.height = Math.min(maxEdge, Math.max(1, Math.round(height)))
  return canvas
}

function checkPage(page, pages) {
  if (!Number.isInteger(page) || page < 1 || page > pages) {
    throw new RangeError(pages === 1 ? 'This file only has one page.' : `Choose a page from 1 to ${pages}.`)
  }
}

async function renderImage(data) {
  try {
    const image = new Image()
    image.src = data
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    if (!w || !h) throw new Error()
    const original = { originalWidth: w, originalHeight: h }
    const scale = maxEdge / Math.max(w, h)
    if (scale >= 1) return { src: data, width: w, height: h, ...original }
    const canvas = makeCanvas(w * scale, h * scale)
    const { width, height } = canvas
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    return { src: canvas.toDataURL('image/webp', 0.96), width, height, ...original }
  } catch {
    throw new Error('This image could not be opened. Export it again as a PNG or JPEG and retry.')
  }
}

async function renderPdf(data, page) {
  let task
  try {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist/build/pdf.mjs'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ])
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    const binary = atob(data.slice(data.indexOf(',') + 1))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
    task = pdfjs.getDocument({ data: bytes, isEvalSupported: false })
    const pdf = await task.promise
    checkPage(page, pdf.numPages)
    const sheet = await pdf.getPage(page)
    const size = sheet.getViewport({ scale: 1 })
    const viewport = sheet.getViewport({ scale: maxEdge / Math.max(size.width, size.height) })
    const canvas = makeCanvas(viewport.width, viewport.height)
    await sheet.render({ canvas, viewport }).promise
    return {
      src: canvas.toDataURL('image/webp', 0.96),
      width: canvas.width,
      height: canvas.height,
      pages: pdf.numPages,
      page,
    }
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('Select a PDF without password protection.')
    if (error instanceof RangeError) throw error
    throw new Error('This PDF could not be previewed. Export it again as a PDF, PNG or JPEG and retry.')
  } finally {
    await task?.destroy()
  }
}

export async function readArtwork(file, page = 1) {
  if (!file?.size) throw new Error('Choose a non-empty artwork file.')
  if (file.size > maxSize) throw new Error('Please select a file no larger than 12 MB.')
  // Match the actual file signature even if the operating system supplied no MIME type.
  const header = await file.slice(0, 8).arrayBuffer()
  const signature = String.fromCharCode(...new Uint8Array(header))
  let mime
  if (signature.startsWith('%PDF-')) mime = 'application/pdf'
  else if (signature === '\x89PNG\r\n\x1a\n') mime = 'image/png'
  else if (signature.startsWith('\xff\xd8\xff')) mime = 'image/jpeg'
  else throw new Error('Choose a valid PNG, JPEG or PDF file.')
  const data = await dataUrl(file.slice(0, file.size, mime))
  const name = file.name
  if (mime === 'application/pdf') return { name, data, ...(await renderPdf(data, page)) }
  checkPage(page, 1)
  return { name, data, ...(await renderImage(data)), pages: 1, page: 1 }
}

export async function changePage(fileObj, page) {
  checkPage(page, fileObj.pages)
  if (page === fileObj.page) return { ...fileObj }
  return { ...fileObj, ...(await renderPdf(fileObj.data, page)) }
}
