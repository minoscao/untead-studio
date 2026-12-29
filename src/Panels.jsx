import { useMemo, useState, useRef } from 'react'
import {
  Plus,
  Trash,
  Copy,
  UploadSimple,
  TextB,
  ArrowRight,
  PaintBucket,
  ArrowUp,
  ArrowDown,
  ArrowsInSimple,
  CircleNotch,
  TextT,
  Square,
  Circle,
  Sparkle,
  Flower,
  Minus,
  ImageSquare,
  ArrowsOutSimple,
} from '@phosphor-icons/react'
import {
  colours,
  motifs,
  flavours,
  products,
  productIds,
  templates,
  makeDesign,
  panelSize,
  faceLabels,
  maxSize,
  designCentre,
  typeLayer,
} from './data'
import { Artwork, fonts, imageView, shapePaint } from './Artwork'
import { OrderOptions } from './OrderOptions'
import { IconButton } from './ui'
import { readArtwork, changePage } from './storage'
import { GuideLink } from './PrintGuide.jsx'
import { imageResolution, targetPpi } from './resolution'
import './resolution.css'

const palette = [
  '#fffdf7',
  '#efd6b7',
  '#df9e87',
  '#ad5141',
  '#601f31',
  '#d0dbca',
  '#476758',
  '#153628',
  '#afc9e8',
  '#192e51',
  '#181919',
  '#ecc47d',
]
function Swatches({ label, ink, onChange, l, clearLabel, canClear }) {
  return (
    <div className={clearLabel ? 'shape-paint' : 'field'} role="group" aria-label={label}>
      {!clearLabel && <span>{label}</span>}
      <div className="ink-row">
        {palette.map((c) => (
          <button
            key={c}
            title={c}
            aria-label={c}
            aria-pressed={ink === c}
            style={{ background: c }}
            onClick={() => onChange(c)}
          />
        ))}
        {clearLabel && (
          <button
            className="no-paint"
            aria-label={clearLabel}
            title={canClear ? clearLabel : l('Keep a fill or an outline visible', '至少保留填色或描边')}
            disabled={!canClear}
            aria-pressed={!ink}
            onClick={() => onChange(null)}
          />
        )}
        <label className="paint-input">
          <input
            type="color"
            value={ink || '#ffffff'}
            aria-label={label}
            onChange={(e) => onChange(e.target.value, true)}
          />
          <Plus size={14} />
        </label>
      </div>
      <div className="hex">
        <span className={ink ? '' : 'no-paint'} style={{ background: ink || undefined }} />
        <input
          aria-label={label + ' HEX'}
          key={label + ink}
          defaultValue={ink || ''}
          placeholder={l('None', '无')}
          maxLength={7}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur()
          }}
          onBlur={(e) => {
            let val = e.target.value.trim().replace(/^#/, '')
            if (val.length === 3)
              val = val
                .split('')
                .map((c) => c + c)
                .join('')
            if (/^[0-9a-fA-F]{6}$/.test(val)) {
              const next = '#' + val.toLowerCase()
              e.target.value = next
              if (next !== ink) onChange(next)
            } else e.target.value = ink || ''
          }}
        />
        <small>{l('Custom colour', '自定义颜色')}</small>
      </div>
    </div>
  )
}
function Product({ d, i, l, commit, chooseProduct }) {
  const gift = d.product === 'gift',
    p = products[d.product]
  return (
    <>
      <div className="format-grid">
        {productIds.map((id) => (
          <button
            key={id}
            className={'product-' + id}
            aria-pressed={d.product === id}
            onClick={() => chooseProduct(id)}
          >
            <img src={'/images/' + products[id].image + '.jpg'} alt="" />
            {l(...products[id].title)}
          </button>
        ))}
      </div>
      <div className="stock">
        <div>
          {l('Finished', '成品')}
          <b>{p.size} mm</b>
        </div>
        <div>
          {l('Flat size', '展开')}
          <b>{p.flat} mm</b>
        </div>
        <div>
          {l('Tea strip', '胶囊条')}
          <b>90 × 40 × 10.6 mm</b>
        </div>
        <GuideLink product={d.product} face={i} l={l} compact />
      </div>
      <OrderOptions {...{ d, l, commit }} />
      <label className="field">
        <span>{l('Tea flavour', '茶味')}</span>
        <select value={d.flavour} onChange={(e) => commit({ flavour: e.target.value })}>
          {!Object.hasOwn(flavours, d.flavour) && (
            <option disabled value={d.flavour}>
              {l('Choose a tea for this saved draft', '旧草稿，请重新选择茶味')}
            </option>
          )}
          {Object.entries(flavours).map(([k, a]) => (
            <option key={k} value={k}>
              {l(...a)}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span>
          {l('Capsule colour', '胶囊颜色')} · {l(...colours[d.colour])}
        </span>
        <div className="colour-row">
          {Object.entries(colours).map(([id, a]) => (
            <button
              aria-label={l(...a)}
              title={l(...a)}
              key={id}
              onClick={() => commit({ colour: id })}
              aria-pressed={id === d.colour}
              style={{ background: a[2] }}
            />
          ))}
        </div>
        <p>
          {gift
            ? l(
                'Five strips per box. Each strip contains three matching capsules.',
                '每盒五条，每条三颗胶囊同色。',
              )
            : l('Three capsules per strip, all in one colour.', '每条三颗胶囊，整条同色。')}
        </p>
      </div>
    </>
  )
}
function BackgroundLink({ f, l, switchTab }) {
  return (
    <button className="panel-btn background-link" onClick={() => switchTab('background')}>
      <span style={{ background: f.bg }} />
      {l('Edit background', '编辑背景')}
      <ArrowRight />
    </button>
  )
}
function TemplatePanel({ d, l, commit, switchFace, f, switchTab }) {
  const choices = useMemo(
    () => templates.map((_, i) => ({ ...makeDesign(d.product, i), colour: d.colour })),
    [d.product, d.colour],
  )
  function apply(i) {
    const t = choices[i] ?? makeDesign(d.product, 0, true)
    commit({ template: t.template, faces: t.faces })
    switchFace(0)
  }
  return (
    <>
      <BackgroundLink {...{ f, l, switchTab }} />
      <p>
        {l(
          'Replace the artwork on all sides. Undo to restore your last design.',
          '替换全部面的设计，使用撤销可恢复。',
        )}
      </p>
      <div className="mini-grid">
        {choices.map((t, i) => (
          <button key={i} aria-pressed={i === d.template} onClick={() => apply(i)}>
            <div>
              <Artwork design={t} res={3} />
            </div>
            {l(...templates[i].name)}
          </button>
        ))}
      </div>
      <button className="panel-btn" onClick={() => apply(null)}>
        <Plus />
        {l('Start with a blank', '使用空白稿')}
      </button>
    </>
  )
}
function Layers({ s, filter }) {
  const { l, f, sel, select } = s
  return (
    <div className="layers">
      {[...f.layers]
        .reverse()
        .filter((a) => !filter || a.type === filter)
        .map((a) => {
          const Icon =
            a.type === 'text' ? TextT : a.type === 'image' ? ImageSquare : (symbols[a.shape] ?? Square)
          return (
            <button aria-pressed={a.id === sel?.id} key={a.id} onClick={() => select(a)}>
              <Icon />
              <span>
                {a.type === 'text'
                  ? a.text || l('Empty text', '空文字')
                  : a.type === 'image'
                    ? a.file
                    : shapeName(a.shape, l)}
              </span>
            </button>
          )
        })}
    </div>
  )
}
function freePoint(s) {
  return designCentre(s.d.product, s.i)
}
function TextPanel({ s }) {
  const { l, sel, update, f, add } = s
  const active = sel?.type === 'text'
  return (
    <>
      <button
        className="panel-btn solid"
        onClick={() => add(typeLayer(l('Your text', '品牌文字'), ...freePoint(s), 6, f.accent, 'Editorial'))}
      >
        <Plus />
        {l('Add text', '添加文字')}
      </button>
      <Layers s={s} filter="text" />
      {active && (
        <>
          <label className="field">
            <span>{l('Text', '文字内容')}</span>
            <textarea
              key={sel.id}
              rows={3}
              maxLength={280}
              value={sel.text}
              onChange={(e) => update({ text: e.target.value })}
            />
          </label>
          <div className="field">
            <span>{l('Typeface', '字体')}</span>
            <div className="font-row">
              <select
                aria-label={l('Typeface', '字体')}
                value={sel.font}
                onChange={(e) => update({ font: e.target.value })}
              >
                {fonts.map((a, i) => (
                  <option key={a} value={a}>
                    {l(a, ['经典衬线', '现代无衬线', '书刊体', '斜体', '简约体', '等宽体'][i])}
                  </option>
                ))}
              </select>
              <IconButton
                label={l('Bold', '加粗')}
                aria-pressed={!!sel.bold}
                action={() => update({ bold: !sel.bold })}
              >
                <TextB />
              </IconButton>
            </div>
          </div>
          <Transform s={s} />
          <Swatches
            l={l}
            label={l('Text colour', '文字颜色')}
            ink={sel.ink}
            onChange={(ink, merge = false) => update({ ink }, merge)}
          />
        </>
      )}
    </>
  )
}
function Transform({ s }) {
  const { sel, l, update, f, patch, duplicate, remove } = s
  const idx = f.layers.indexOf(sel)
  function move(dir) {
    const a = f.layers.slice()
    a.splice(idx, 1)
    a.splice(idx + dir, 0, sel)
    patch({ layers: a })
  }
  const min = sel.type === 'image' ? 2 : 1
  return (
    <>
      <div className="transform">
        <label>
          {l('Size', '尺寸')} <b>{+sel.size.toFixed(1)} mm</b>
          <input
            type="range"
            aria-label={l('Size', '尺寸')}
            min={min}
            step={0.1}
            max={maxSize(sel.type)}
            value={sel.size}
            onChange={(e) => update({ size: +e.target.value })}
          />
        </label>
        <label>
          {l('Rotation', '旋转')} <b>{sel.angle}°</b>
          <input
            type="range"
            aria-label={l('Rotation', '旋转')}
            min="-180"
            max="180"
            value={sel.angle}
            onChange={(e) => update({ angle: +e.target.value })}
          />
        </label>
      </div>
      <div className="layer-actions">
        <IconButton
          label={l('Bring forward', '上移一层')}
          disabled={idx === f.layers.length - 1}
          action={() => move(1)}
        >
          <ArrowUp />
        </IconButton>
        <IconButton label={l('Send backward', '下移一层')} disabled={idx === 0} action={() => move(-1)}>
          <ArrowDown />
        </IconButton>
        <IconButton label={l('Duplicate', '复制图层')} action={duplicate}>
          <Copy />
        </IconButton>
        <IconButton label={l('Delete layer', '删除图层')} action={remove}>
          <Trash />
        </IconButton>
      </div>
    </>
  )
}
const symbols = { star: Sparkle, flower: Flower, circle: Circle, box: Square, line: Minus }
function shapeName(k, l) {
  return l(k, { star: '星形', flower: '花朵', circle: '圆形', box: '方框', line: '直线' }[k])
}
function ShapePaint({ sel, update, l }) {
  const [outline, setOutline] = useState(false)
  if (sel.shape === 'line') {
    return (
      <Swatches
        l={l}
        label={l('Line colour', '线条颜色')}
        ink={sel.ink}
        onChange={(ink, merge = false) => update({ ink }, merge)}
      />
    )
  }
  const { fill, stroke } = shapePaint(sel)
  const fillLabel = l('Fill', '填色')
  const strokeLabel = l('Outline', '描边')
  return (
    <>
      <div className="choice paint-choice">
        <button aria-pressed={!outline} onClick={() => setOutline(false)}>
          <span className={fill ? '' : 'no-paint'} style={{ background: fill || undefined }} />
          {fillLabel}
        </button>
        <button aria-pressed={outline} onClick={() => setOutline(true)}>
          <span className={stroke ? 'paint-stroke' : 'no-paint'} style={{ color: stroke || undefined }} />
          {strokeLabel}
        </button>
      </div>
      <Swatches
        l={l}
        label={outline ? strokeLabel : fillLabel}
        ink={outline ? stroke : fill}
        clearLabel={outline ? l('No outline', '无描边') : l('No fill', '无填色')}
        canClear={!!(outline ? fill : stroke)}
        onChange={(value, merge = false) =>
          update(outline ? { ink: value, fill } : { fill: value, ink: stroke }, merge)
        }
      />
    </>
  )
}
function Graphics({ s }) {
  const { sel, f, add, l, update } = s
  return (
    <>
      <div className="symbol-grid">
        {Object.entries(symbols).map(([shape, Icon]) => (
          <IconButton
            key={shape}
            label={shapeName(shape, l)}
            action={() => {
              const [x, y] = freePoint(s)
              add({ type: 'shape', shape, x, y, size: 12, angle: 0, ink: f.accent, id: crypto.randomUUID() })
            }}
          >
            <Icon />
          </IconButton>
        ))}
      </div>
      {sel?.type === 'shape' && (
        <>
          <ShapePaint key={sel.id} {...{ sel, update, l }} />
          <Transform s={s} />
        </>
      )}
      <Layers s={s} filter="shape" />
    </>
  )
}
function Background({ s }) {
  const { d, i, l, f, patch, commit, toast, switchTab } = s
  const { bg, motif, accent } = f
  const original = templates[d.template]?.bg ?? '#fffdf7'
  const colour = (bg) => ({ bg, customBackground: bg !== original })
  const same = d.faces.every((face) => face.bg === bg && face.motif === motif && face.accent === accent)
  const applyAll = () => {
    commit({ faces: d.faces.map((face) => ({ ...face, ...colour(bg), motif, accent })) })
    toast(l('Background applied to all sides.', '背景已应用到所有面。'))
  }
  return (
    <>
      <div className="background-head">
        <strong>{faceLabels(d.product, l)[i]}</strong>
        <button className="panel-btn solid" disabled={same} onClick={applyAll}>
          <PaintBucket />
          {l('Apply to all sides', '应用到所有面')}
        </button>
      </div>
      <p>
        {l(
          'Copy the colour and illustration, keeping text and images in place.',
          '复制底色和插画，保留各面原有文字和图片。',
        )}
      </p>
      <Swatches
        l={l}
        label={l('Paper colour', '底色')}
        ink={bg}
        onChange={(value, merge) => patch(colour(value), merge)}
      />
      {f.layers.some((a) => a.type === 'image') && (
        <p className="notice">
          {l('Images can cover the paper colour.', '图片可能遮住底色。')}{' '}
          <button className="image-link" onClick={() => switchTab('uploads')}>
            {l('Edit images', '编辑图片')}
          </button>
        </p>
      )}
      <label className="field">
        <span>{l('Illustration', '装饰插画')}</span>
        <select value={f.motif} onChange={(e) => patch({ motif: e.target.value })}>
          {motifs.map((m, i) => (
            <option key={m} value={m}>
              {l(
                [
                  'None',
                  'Coast',
                  'Olive branches',
                  'Waves',
                  'Alps',
                  'Sunset',
                  'Blossoms',
                  'Fine lines',
                  'Frame',
                ][i],
                ['无', '海岸日落', '橄榄枝', '波浪', '远山', '夕阳', '花枝', '细线', '边框'][i],
              )}
            </option>
          ))}
        </select>
      </label>
      {f.motif !== 'none' && (
        <>
          <Swatches
            l={l}
            label={l('Illustration colour', '插画颜色')}
            ink={f.accent}
            onChange={(accent, merge) => patch({ accent }, merge)}
          />
          <button className="panel-btn remove-motif" onClick={() => patch({ motif: 'none' })}>
            <Trash />
            {l('Remove illustration', '移除插画')}
          </button>
        </>
      )}
      <button className="panel-btn image-background" onClick={() => switchTab('uploads')}>
        <ImageSquare />
        {l('Choose a background image', '选择背景图片')}
      </button>
      <p>
        {l(
          'Select a file in Uploads, then choose “Use as background”.',
          '在上传面板中选择文件，再点击“设为背景图”。',
        )}
      </p>
    </>
  )
}
function Uploads({ s }) {
  const { d, f, i, l, add, sel, commit, update, busy, markBusy, patch } = s
  const input = useRef()
  const [error, fail] = useState('')
  const file = d.files.find((a) => a.name === sel?.file)
  const view = imageView(file, sel?.page)
  const resolution = imageResolution(file, sel?.size)
  const [w, h] = panelSize(d.product, i)
  function imageLayer(file, index = 0, count = 1) {
    const [x, y] = freePoint(s)
    const ratio = file.width / file.height
    const fit = Math.min(w, h * ratio)
    // A narrow logo centred on an empty card could sit entirely underneath the capsules.
    const full = !f.layers.length && count === 1 && fit / ratio >= h * 0.7
    const areaHeight = Math.min(h * 0.35, y * 1.4)
    return {
      type: 'image',
      id: crypto.randomUUID(),
      file: file.name,
      page: file.page,
      angle: 0,
      x: count === 1 ? x : ((index + 0.5) * w) / count,
      y: full ? h / 2 : y,
      size: full ? fit : Math.min(w * 0.4, (w * 0.8) / count, areaHeight * ratio),
    }
  }
  async function load(list) {
    const incoming = Array.from(list)
    if (!incoming.length || busy) return
    if (d.files.length + incoming.length > 3)
      return fail(
        l(
          'Choose up to three files in total. Remove a file to make space.',
          '文件总数不能超过 3 份，请减少选择或移除已有文件。',
        ),
      )
    const names = [...d.files, ...incoming].map((a) => a.name)
    if (new Set(names).size !== names.length)
      return fail(
        l(
          'File names must be unique. Reuse a file below or rename the new one.',
          '文件名重复，请使用下方已有文件或为新文件重命名。',
        ),
      )
    if (
      incoming.some(
        (a) =>
          !a.name.trim() ||
          a.name.length > 255 ||
          /[\\/:\x00-\x1f]/.test(a.name) ||
          ['.', '..'].includes(a.name),
      )
    )
      return fail(l('Use a shorter, valid file name.', '请修改文件名并确保长度不超过 255 个字符。'))
    markBusy(true)
    fail('')
    try {
      const files = []
      for (const source of incoming) files.push(await readArtwork(source))
      add(
        files.map((art, index) => imageLayer(art, index, files.length)),
        { files: [...d.files, ...files] },
      )
    } catch (e) {
      fail(l(e.message, '上传失败，请检查文件名、格式与大小，PDF 请先解密。'))
    } finally {
      markBusy(false)
    }
  }
  async function page(num) {
    markBusy(true)
    fail('')
    try {
      const original = { src: file.src, width: file.width, height: file.height }
      const next = file.views?.[num] ?? (await changePage(file, num))
      const { width, height, src } = next
      const faces = d.faces.map((face, j) =>
        i === j
          ? { ...face, layers: face.layers.map((layer) => (layer === sel ? { ...layer, page: num } : layer)) }
          : face,
      )
      const used = new Set(
        faces.flatMap((face) =>
          face.layers.filter((a) => a.file === file.name).map((a) => a.page ?? file.page),
        ),
      )
      const views = { ...file.views, [file.page]: original, [num]: { width, height, src } }
      for (const key in views) if (!used.has(Number(key))) delete views[key]
      const other = { ...file, page: num, width, height, src, views }
      commit({ faces, files: d.files.map((a) => (a === file ? other : a)) })
    } catch (e) {
      fail(l(e.message, '该页无法读取，请重试。'))
    } finally {
      markBusy(false)
    }
  }
  function deleteFile(a) {
    fail('')
    commit({
      files: d.files.filter((b) => b !== a),
      faces: d.faces.map((face) => ({ ...face, layers: face.layers.filter((b) => b.file !== a.name) })),
    })
  }
  function fillBackground() {
    const background = {
      ...sel,
      x: w / 2,
      y: h / 2,
      angle: 0,
      size: Math.max(w, (h * view.width) / view.height),
    }
    patch({ layers: [background, ...f.layers.filter((layer) => layer !== sel)] })
  }
  return (
    <>
      <input
        type="file"
        style={{ display: 'none' }}
        hidden
        ref={input}
        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
        multiple
        onChange={(e) => {
          load(e.target.files)
          e.target.value = ''
        }}
      />
      <div className="upload-face">
        <div>
          <strong>{faceLabels(d.product, l)[i]}</strong>
          <span>
            {w} × {h} mm
          </span>
        </div>
        <GuideLink product={d.product} face={i} l={l} compact />
      </div>
      <button
        className="drop"
        aria-label={l('Choose files', '选择文件')}
        type="button"
        disabled={busy}
        onClick={() => input.current.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          load(e.dataTransfer.files)
        }}
      >
        <span className="panel-btn solid">
          {busy ? <CircleNotch className="spin" /> : <UploadSimple />}
          {busy ? l('Preparing preview…', '正在生成预览…') : l('Choose files', '选择文件')}
        </span>
        <small>
          {l('Or drop files here to add them to this side', '也可以拖放文件到此处，添加到当前面')}
        </small>
        <small>
          {l('PNG, JPG or PDF · 12 MB each · 3 files', 'PNG、JPG 或 PDF · 每份 12 MB · 最多 3 份')}
        </small>
      </button>
      {error && <p role="alert">{error}</p>}
      {d.files.map((a) => (
        <div key={a.name} className="upload-row">
          <button disabled={busy} onClick={() => add(imageLayer(a))}>
            <img src={a.src} alt="" />
            <span>{a.name}</span>
            <Plus />
          </button>
          <IconButton
            disabled={busy}
            label={l('Remove file from all sides', '从全部页面移除文件')}
            action={() => deleteFile(a)}
          >
            <Trash />
          </IconButton>
        </div>
      ))}
      {file && (
        <fieldset disabled={busy} className="image-tools">
          {resolution && (
            <div className="image-resolution" data-low={resolution.low} role="status">
              {resolution.unknown ? (
                l('Check the original image size before printing.', '请在印前核对这张图片的原始尺寸。')
              ) : (
                <>
                  <div>
                    <span>
                      {resolution.width} × {resolution.height} px
                    </span>
                    <strong>{resolution.ppi || '<1'} ppi</strong>
                  </div>
                  {resolution.low &&
                    l(
                      `For ${targetPpi} ppi, reduce the print size or use an original at least ${resolution.targetWidth} px wide.`,
                      `建议缩小图片，或使用宽度至少 ${resolution.targetWidth} 像素的原图，达到 ${targetPpi} ppi。`,
                    )}
                </>
              )}
            </div>
          )}
          {file.pages > 1 && (
            <label className="field">
              <span>{l('PDF page for this layer', '此图层的 PDF 页码')}</span>
              <select disabled={busy} value={sel.page ?? file.page} onChange={(e) => page(+e.target.value)}>
                {Array.from({ length: file.pages }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1} / {file.pages}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="choice fit">
            {[Math.min, Math.max].map((fn, id) => (
              <button
                key={id}
                onClick={() =>
                  update({ x: w / 2, y: h / 2, angle: 0, size: fn(w, (h * view.width) / view.height) })
                }
              >
                {id ? <ArrowsOutSimple /> : <ArrowsInSimple />} {id ? l('Fill', '铺满') : l('Fit', '适应')}
              </button>
            ))}
          </div>
          <button className="panel-btn image-background" onClick={fillBackground}>
            <ImageSquare />
            {l('Use as background', '设为背景图')}
          </button>
          <Transform s={s} />
        </fieldset>
      )}
      <p>
        {l(
          'Only placed files are sent. Each PDF is attached in full, including unused pages.',
          '只提交画布上使用的文件。PDF 会提交完整原稿，包含未选用的页面。',
        )}
      </p>
    </>
  )
}
export default function Panels({ s }) {
  switch (s.tab) {
    case 'product':
      return <Product {...s} />
    case 'templates':
      return <TemplatePanel {...s} />
    case 'text':
      return <TextPanel s={s} />
    case 'uploads':
      return <Uploads s={s} />
    case 'graphics':
      return <Graphics s={s} />
    case 'background':
      return <Background s={s} />
    case 'layers':
      return (
        <>
          <Layers s={s} />
          <BackgroundLink {...s} />
        </>
      )
  }
}
