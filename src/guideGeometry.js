import { stripReserve } from './geometry.js'

// The artboard is one finished face in millimetres. No bleed or press marks are implied.
export function guideSvg({ w, h, top, radius, holes, slot, pocket }) {
  const outline = (inset) => {
    const t = Math.max(0, top - inset)
    const r = Math.max(0, radius - inset)
    const right = w - inset
    const bottom = h - inset
    const arc = (size, x, y) => (size ? `a${size} ${size} 0 0 1 ${x} ${y}` : '')
    return [
      `M${inset + t} ${inset} H${right - t}`,
      arc(t, t, t),
      `V${bottom - r}`,
      arc(r, -r, r),
      `H${inset + r}`,
      arc(r, -r, -r),
      `V${inset + t}`,
      arc(t, t, -t),
      'Z',
    ].join(' ')
  }
  const reserve = (id, [x, y, width, height, rx = 0]) =>
    `<rect id="${id}" x="${x}" y="${y}" width="${width}" height="${Math.min(height, h - y)}" rx="${rx}"/>`
  const reserved = [
    ...(slot ? [reserve('strip', stripReserve(slot))] : []),
    ...(pocket ? [reserve('pocket', pocket)] : []),
    ...holes.map((shape, i) => reserve('cutout-' + i, shape)),
  ].join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
    <title>Layout guide · ${w} × ${h} mm</title>
    <desc>Keep lettering inside the dashed 3 mm margin and clear of shaded areas. Remove guides before printing. Confirm bleed with your printer.</desc>
    <defs>
      <pattern id="hatch" width="3" height="3" patternUnits="userSpaceOnUse">
        <rect width="3" height="3" fill="#fae9d6"/>
        <path d="M0 3L3 0" stroke="#dbab76" stroke-width=".4"/>
      </pattern>
    </defs>
    <g id="reserved" fill="url(#hatch)" stroke="#ae6932" stroke-width=".36">${reserved}</g>
    <path id="trim" d="${outline(0)}" fill="none" stroke="#214435" stroke-width=".8"/>
    <path id="safe" d="${outline(3)}" fill="none" stroke="#227364" stroke-width=".45" stroke-dasharray="2 1.4"/>
  </svg>`
}
