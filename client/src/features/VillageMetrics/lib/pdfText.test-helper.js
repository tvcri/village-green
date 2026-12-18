import { PDFDocument, PDFArray, decodePDFRawStream } from 'pdf-lib'

// Text drawn on each page, one entry per drawText call, in drawing order.
// pdf-lib writes standard-font text as hex WinAnsi strings: `<4142> Tj`.
const winAnsiDecoder = new TextDecoder('windows-1252')
export async function pageTexts (bytes) {
  const doc = await PDFDocument.load(bytes)
  return doc.getPages().map((page) => {
    const contents = page.node.Contents()
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents]
    const tokens = []
    for (const ref of refs) {
      const stream = doc.context.lookup(ref)
      const raw = stream.dict.get(stream.dict.context.obj('Filter')) ? decodePDFRawStream(stream).decode() : stream.contents
      const ops = new TextDecoder('latin1').decode(raw)
      for (const m of ops.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)) {
        const hex = m[1]
        const bytesOut = new Uint8Array(hex.length / 2)
        for (let i = 0; i < bytesOut.length; i++) bytesOut[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
        tokens.push(winAnsiDecoder.decode(bytesOut))
      }
    }
    return tokens
  })
}
