import { useDeferredValue, useMemo, useRef, useState } from 'react'
import More from './components/More'
import Painter from './components/Painter'
import { LANGS, useI18n, type Key, type Lang } from './i18n'
import { COLORS, drawTangle, KINDS, PALETTE, type Kind } from './lib/draw'
import { arrange, MOST } from './lib/drawn'
import { exportPdf, exportPng, exportSvg } from './lib/export'
import { fromFile, fromText, sketch, trim, type Picture } from './lib/images'
import { DUDS, pieces, PRIZES, THEMES } from './lib/marks'
import { guessGap, silhouette } from './lib/mask'
import { rng } from './lib/random'
import { fill } from './lib/room'
import { SHAPE_IDS, SHAPES, type ShapeId } from './lib/shapes'
import { facesFor, frameFor, gridFor, layout, PAPERS, toSvg, type Design, type Mark, type Page, type Paper } from './lib/sheet'
import { clearPlan, tangle, THICKEST, type Pt } from './lib/tangle'
import { track } from './lib/track'

type Step = 'rope' | 'level' | 'ends' | 'print' | 'more'
const STEPS: [Step, Key][] = [['rope', 'stepRope'], ['level', 'stepLevel'], ['ends', 'stepEnds'], ['print', 'stepPrint']]
type Level = 'easy' | 'medium' | 'hard' | 'expert'
const LEVELS: Record<Level, { n: number; tangled: number; coils: number }> = { easy: { n: 3, tangled: 1, coils: 1 }, medium: { n: 5, tangled: 2.5, coils: 3 }, hard: { n: 7, tangled: 3, coils: 4 }, expert: { n: 10, tangled: 3, coils: 6 } }
type Colors = 'same' | 'each' | 'blank'
type Mode = 'pairs' | 'prize' | 'labels'
const MODES: [Mode, Key][] = [['pairs', 'pairsHint'], ['prize', 'prizeHint'], ['labels', 'labelsHint']]
type Side = 'start' | 'goal'
/** What the ropes fill: the whole page, a ready-made shape or a drawing of the user. */
type Shape = 'page' | 'own' | ShapeId

/** What the user typed: names stay as text, emojis become pictures. */
const mark = (s: string): Mark => (/[\p{L}\p{N}]/u.test(s) ? s : fromText(s))

/** Ropes settle into curves; pipes keep their straight lines. */
const settled = (kind: Kind) => (kind === 'pipe' ? 0 : 60)

/** A short rope with a corkscrew, to show what each kind looks like. */
const SAMPLES = Object.fromEntries(KINDS.map((kind) => {
  const way = { from: 0, to: 0, nodes: Array.from({ length: 4 }, (_, j): [number, number] => [1, j]), coils: [{ a: 0, b: 3, hand: 1 as const }] }
  const t = tangle({ n: 1, cols: 2, rows: 3, ways: [way] }, 23, 40, 0.34, 0, 1)
  const strands = t.strands.map((r) => ({ ...r, pts: r.pts.map((p) => ({ x: p.y, y: p.x - 1.5 })), dir: r.dir.map((d) => ({ x: d.y, y: d.x })) }))
  return [kind, toSvg({ w: 40, h: 20, items: drawTangle({ ...t, strands }, kind, [COLORS[kind]]) })]
})) as Record<Kind, string>

function Slider(p: { label: string; value: number; min: number; max: number; step: number; show?: string; onChange: (v: number) => void }) {
  return (
    <label className="row">
      <span>{p.label}<b>{p.show}</b></span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.onChange(+e.target.value)} />
    </label>
  )
}
function Seg<V extends string>(p: { label: string; value: V | null; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className="row" role="group" aria-label={p.label}>
      <span>{p.label}</span>
      <div className="seg">{p.options.map(([v, text]) => <button key={v} className={v === p.value ? 'on' : ''} aria-pressed={v === p.value} onClick={() => p.onChange(v)}>{text}</button>)}</div>
    </div>
  )
}

export default function App() {
  const { lang, setLang, t } = useI18n()
  const [step, setStep] = useState<Step>('rope')
  const [kind, setKind] = useState<Kind>('rope')
  const [colors, setColors] = useState<Colors>('same')
  const [color, setColor] = useState(COLORS.rope)
  const [shape, setShape] = useState<Shape>('page')
  const [own, setOwn] = useState<ImageData | null>(null)
  const [tint, setTint] = useState('#e5e7eb')
  const [tinted, setTinted] = useState(true)
  const [painting, setPainting] = useState(false)
  const [thick, setThick] = useState(0.3)
  const [level, setLevel] = useState(LEVELS.medium)
  const [tightness, setTightness] = useState({ auto: 0.8, hand: 0 })
  const [way, setWay] = useState<'auto' | 'hand'>('auto')
  // what was drawn after each stroke, to be able to go back
  const [drawn, setDrawn] = useState<Pt[][][]>([[]])
  const [stroke, setStroke] = useState<Pt[]>([])
  const [seed, setSeed] = useState(1)
  const [mode, setMode] = useState<Mode>('pairs')
  const [text, setText] = useState<Record<Side, string>>({ start: THEMES[0][0], goal: THEMES[0][1] })
  const [added, setAdded] = useState<Record<Side, Picture[]>>({ start: [], goal: [] })
  const [numbered, setNumbered] = useState(true)
  const [prize, setPrize] = useState<Mark>(() => mark(PRIZES[0]))
  const [dud, setDud] = useState<Mark>(null)
  const [markSize, setMarkSize] = useState(20)
  const [answers, setAnswers] = useState(true)
  const [page, setPage] = useState<Page>({ paper: 'a4', landscape: false, margin: 12, title: '', text: '' })
  const [withSolution, setWithSolution] = useState(true)
  const [solved, setSolved] = useState(false)
  const [status, setStatus] = useState('')

  // ---------- from the settings to the sheet ----------
  // big tangles take a moment, so the controls do not wait for them
  const lines = drawn[drawn.length - 1], tight = tightness[way]
  const withAnswers = mode === 'labels' && answers
  const source = useMemo(() => (shape === 'own' ? own : shape === 'page' ? null : sketch((g) => g.fill(new Path2D(SHAPES[shape])))), [shape, own])
  const mask = useMemo(() => source && silhouette(source, 40, shape === 'own' ? guessGap(source, 40) : 0), [source, shape])
  // straight pipes leave no room for thicker corkscrews
  const thickest = kind === 'pipe' && way === 'auto' && !mask ? 0.3 : THICKEST
  const wanted = useMemo(() => {
    const n = way === 'hand' ? lines.length : level.n
    return { n, page, text, mask, faces: facesFor(page, n, level.tangled, tight), ...gridFor(page, n, level.tangled, tight), coils: level.coils, thick: Math.min(thick, thickest), tight, wavy: mask ? 60 : settled(kind), seed, lines: way === 'hand' ? lines : null, markSize, withAnswers }
  }, [way, lines, level, page, text, mask, tight, thick, thickest, kind, seed, markSize, withAnswers])
  const set = useDeferredValue(wanted)
  const { n, cols, rows, faces, coils, wavy } = set
  // titles and margins do not change the puzzle, nor does thickness up to 0.3
  const firm = Math.max(0.3, set.thick)
  const filled = useMemo(() => set.mask && fill(set.mask, faces, { n, coils, wavy, thick: firm, tight: set.tight, seed: set.seed }), [set.mask, faces, n, coils, wavy, firm, set.tight, set.seed])
  const paged = useMemo(() => (set.lines || filled ? null : clearPlan({ n, cols, rows, coils, wavy, thick: firm, tight: set.tight, seed: set.seed })), [set.lines, filled, n, cols, rows, coils, wavy, firm, set.tight, set.seed])
  const plan = filled ?? paged, room = filled?.room
  const frame = useMemo(() => frameFor(set.page, Math.max(1, n), set.markSize, set.withAnswers, room), [set.page, n, set.markSize, set.withAnswers, room]), { across, along } = frame
  const ropes = useMemo(() => (plan ? tangle(plan.plan, across, along, set.thick, wavy, set.seed, plan.tight, room) : arrange(set.lines ?? [], across, along, set.thick, set.tight, set.seed)), [plan, room, across, along, wavy, set.lines, set.thick, set.tight, set.seed])

  const design = useMemo((): Design => {
    const numbers = Array.from({ length: n }, (_, k) => String(k + 1))
    // what is missing is taken from the first set
    const list = (side: Side): Mark[] => {
      const mine = [...added[side], ...pieces(set.text[side]).map(mark)]
      return [...mine, ...pieces(THEMES[0][side === 'start' ? 0 : 1]).map(mark).filter((p) => !mine.includes(p))].slice(0, n)
    }
    const place = Math.floor(rng(set.seed * 31 + n)() * n)
    return {
      kind, page: set.page, frame, answers: set.withAnswers, tint: tinted ? tint : null,
      // the ones drawn by hand keep their colour when others come between them
      colors: numbers.map((_, k) => (colors === 'blank' ? null : colors === 'each' ? PALETTE[!plan ? ropes.strands.findIndex((r) => r.from === k) : k] : color)),
      starts: mode === 'labels' || (mode === 'prize' && numbered) ? numbers : list('start'),
      ends: mode === 'labels' ? numbers.map((_, k) => String.fromCharCode(65 + k)) : mode === 'prize' ? numbers.map((_, k) => (k === place ? prize : dud)) : list('goal'),
      prize: mode === 'prize' ? place : null,
    }
  }, [n, added, set.text, set.seed, plan, ropes, kind, set.page, frame, set.withAnswers, tinted, tint, colors, color, mode, numbered, prize, dud])
  const sheet = useMemo(() => layout(design, ropes, solved), [design, ropes, solved])
  const svg = useMemo(() => toSvg(sheet), [sheet])

  // ---------- drawing by hand ----------
  const paper = useRef<HTMLDivElement>(null)
  const drawing = way === 'hand' && step === 'level' && !solved
  const point = (e: React.PointerEvent): Pt => {
    const box = paper.current!.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * sheet.w, y: ((e.clientY - box.top) / box.height) * sheet.h }
  }
  /** From the paper to the room of the ropes, where both sides go from 0 to 1. */
  const inside = (p: Pt): Pt => {
    const [x, y] = frame.sideways ? [p.y - frame.y, p.x - frame.x] : [p.x - frame.x, p.y - frame.y], fit = (v: number) => Math.max(0, Math.min(1, v))
    return { x: fit(x / frame.across), y: fit(y / frame.along) }
  }
  const lift = () => {
    const long = stroke.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - stroke[i].x, p.y - stroke[i].y), 0)
    // the new one goes over the others as they are seen now, not as they were drawn
    if (long > 15 && lines.length < MOST) setDrawn([...drawn, [...ropes.strands.map((r) => r.pts.map((p) => ({ x: p.x / ropes.w, y: p.y / ropes.h }))), stroke.map(inside)]])
    setStroke([])
  }

  // ---------- changes ----------
  const go = (s: Step) => { setStep(s); setPainting(false); scrollTo(0, 0) }
  // shapes are filled by the app, not by hand
  const pick = (s: Shape) => { setShape(s); setWay('auto'); setPainting(false) }
  const openShape = async (f?: File) => {
    if (!f) return
    try { setOwn(await fromFile(f, 800)); pick('own'); setStatus('') } catch { setStatus(t('readErr')) }
  }
  const open = async (files: FileList | null, take: (p: Picture[]) => void) => {
    if (!files?.length) return
    try { take(await Promise.all([...files].map(async (f) => trim(await fromFile(f, 600))))); setStatus('') } catch { setStatus(t('readErr')) }
  }
  const save = async (type: 'pdf' | 'png' | 'svg') => {
    const name = page.title.trim().replace(/[^\p{L}\p{N}-]+/gu, ' ').trim().replaceAll(' ', '_') || 'tangle'
    const sheets = [layout(design, ropes, false), ...(withSolution ? [layout(design, ropes, true)] : [])]
    setStatus(t('working'))
    try {
      if (type === 'pdf') await exportPdf(sheets, name)
      else for (const [i, s] of sheets.entries()) await (type === 'png' ? exportPng : exportSvg)(s, i ? `${name}-solution` : name)
      track(`export_${type}`, { kind, ropes: n, mode, shape })
      setStatus('')
    } catch {
      setStatus(t('exportErr'))
    }
  }

  const next = STEPS[STEPS.findIndex(([s]) => s === step) + 1]
  const current = (Object.keys(LEVELS) as Level[]).find((k) => LEVELS[k].n === level.n && LEVELS[k].tangled === level.tangled && LEVELS[k].coils === level.coils) ?? null
  /** What goes at one side of the ropes: written in a row, or as pictures. */
  const side = (which: Side) => (
    <fieldset className="things" key={which}>
      <legend>{t(which)}</legend>
      <input type="text" value={text[which]} placeholder={t('emojis')} aria-label={`${t(which)}: ${t('emojis')}`} onChange={(e) => setText({ ...text, [which]: e.target.value })} />
      <label className="btn">{t('pictures')}<input type="file" accept="image/*" multiple onChange={(e) => { void open(e.target.files, (p) => setAdded((o) => ({ ...o, [which]: [...o[which], ...p] }))); e.target.value = '' }} /></label>
      {added[which].length > 0 && <button onClick={() => setAdded({ ...added, [which]: [] })}>{t('removePictures')}</button>}
    </fieldset>
  )
  /** One picture: some ready to pick, an emoji or a file. */
  const single = (label: Key, options: string[], take: (m: Mark) => void) => (
    <fieldset className="things">
      <legend>{t(label)}</legend>
      <div className="pairs">
        {label === 'others' && <button className={dud ? 'word' : 'word on'} aria-pressed={!dud} onClick={() => setDud(null)}>{t('nothing')}</button>}
        {options.map((e) => <button key={e} onClick={() => take(mark(e))}>{e}</button>)}
      </div>
      <input type="text" maxLength={12} placeholder={t('emoji')} aria-label={`${t(label)}: ${t('emoji')}`} onChange={(e) => { const v = e.target.value.trim(); if (v) take(mark(v)) }} />
      <label className="btn">{t('picture')}<input type="file" accept="image/*" onChange={(e) => { void open(e.target.files, ([p]) => take(p)); e.target.value = '' }} /></label>
    </fieldset>
  )

  return (
    <div className="app">
      <header>
        <strong className="logo"><img src="/logo.svg" alt="" width="30" height="30" />Tanglets</strong>
        <nav>{STEPS.map(([s, key]) => <button key={s} className={step === s ? 'on' : ''} aria-current={step === s ? 'step' : undefined} onClick={() => go(s)}>{t(key)}</button>)}</nav>
        <span className="spacer" />
        <button className={step === 'more' ? 'on' : ''} onClick={() => go('more')}>{t('moreTab')}</button>
        <select className="lang" aria-label={t('language')} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
          {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
        </select>
      </header>

      {step === 'more' && <main className="others"><More here="tanglets" lang={lang} place="home" /></main>}
      <div className="body" hidden={step === 'more'}>
        <aside>
          {step === 'rope' && (
            <>
              <h1 className="hint">{t('tagline')}</h1>
              <div className="row" role="group" aria-label={t('kind')}>
                <span>{t('kind')}</span>
                <div className="tiles">
                  {KINDS.map((k) => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => { setKind(k); setColor(COLORS[k]) }}><span className="sample" dangerouslySetInnerHTML={{ __html: SAMPLES[k] }} />{t(k)}</button>)}
                </div>
              </div>
              <Seg label={t('colors')} value={colors} options={[['same', t('same')], ['each', t('each')], ['blank', t('blank')]]} onChange={setColors} />
              {colors === 'same' ? <label className="check"><input type="color" value={color} onChange={(e) => setColor(e.target.value)} />{t('color')}</label> : <p className="hint">{t(colors === 'each' ? 'eachHint' : 'blankHint')}</p>}
              <div className="row" role="group" aria-label={t('shape')}>
                <span>{t('shape')}</span>
                <div className="tiles">
                  <button className={shape === 'page' ? 'on' : ''} aria-pressed={shape === 'page'} onClick={() => pick('page')}><svg viewBox="0 0 800 800"><path d="M170 60H630V740H170Z" /></svg>{t('wholePage')}</button>
                  {SHAPE_IDS.map((id) => <button key={id} className={shape === id ? 'on' : ''} aria-pressed={shape === id} onClick={() => pick(id)}><svg viewBox="0 0 800 800"><path d={SHAPES[id]} /></svg>{t(id)}</button>)}
                  {own && <button className={shape === 'own' ? 'on' : ''} aria-pressed={shape === 'own'} onClick={() => pick('own')}><span className="mine">★</span>{t('mine')}</button>}
                </div>
              </div>
              <div className="btns">
                <label className="btn">{t('uploadShape')}<input type="file" accept="image/*" onChange={(e) => { void openShape(e.target.files?.[0]); e.target.value = '' }} /></label>
                <button onClick={() => { setPainting(true); scrollTo(0, 0) }}>{t(source ? 'retouch' : 'paint')}</button>
              </div>
              {source && !mask && <p className="err">{t('shapeNone')}</p>}
              {set.mask && !filled && <p className="err">{t('shapeFull')}</p>}
              {mask && <label className="check"><input type="checkbox" checked={tinted} onChange={(e) => setTinted(e.target.checked)} />{t('tint')}{tinted && <input type="color" aria-label={t('tint')} value={tint} onChange={(e) => setTint(e.target.value)} />}</label>}
            </>
          )}

          {step === 'level' && (
            <>
              <Seg label={t('how')} value={way} options={[['auto', t('auto')], ['hand', t('hand')]]} onChange={(v) => { if (v === 'hand') setShape('page'); setWay(v); setSolved(false) }} />
              {way === 'hand' ? (
                <>
                  <p className="hint">{t(lines.length < MOST ? 'handHint' : 'handFull')}</p>
                  <div className="btns">
                    <button disabled={drawn.length < 2} onClick={() => setDrawn(drawn.slice(0, -1))}>{t('undo')}</button>
                    <button disabled={!lines.length} onClick={() => setDrawn([...drawn, []])}>{t('clear')}</button>
                  </div>
                </>
              ) : (
                <>
                  <Seg label={t('level')} value={current} options={(Object.keys(LEVELS) as Level[]).map((k) => [k, t(k)])} onChange={(k) => setLevel(LEVELS[k])} />
                  <Slider label={t('count')} value={level.n} min={2} max={10} step={1} show={String(level.n)} onChange={(v) => setLevel({ ...level, n: v })} />
                  <Slider label={t('tangled')} value={level.tangled} min={1} max={5} step={0.5} onChange={(tangled) => setLevel({ ...level, tangled })} />
                  <Slider label={t('coils')} value={level.coils} min={0} max={8} step={1} show={String(level.coils)} onChange={(coils) => setLevel({ ...level, coils })} />
                </>
              )}
              <Slider label={t('tight')} value={tight} min={0} max={1} step={0.05} show={`${Math.round(tight * 100)} %`} onChange={(v) => setTightness({ ...tightness, [way]: v })} />
              <Slider label={t('thick')} value={Math.min(thick, thickest)} min={0.14} max={thickest} step={0.01} onChange={setThick} />
              <p className={ropes.width < 1.8 ? 'err' : 'hint'}>{t('thickMm', { mm: ropes.width.toLocaleString(lang, { maximumFractionDigits: 1 }) })}{ropes.width < 1.8 && ` ${t('thin')}`}</p>
            </>
          )}

          {step === 'ends' && (
            <>
              <div className="row" role="group" aria-label={t('challenge')}>
                <span>{t('challenge')}</span>
                <div className="choices">{MODES.map(([m, hint]) => <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}><b>{t(m)}</b><small>{t(hint)}</small></button>)}</div>
              </div>
              {mode === 'pairs' && (
                <div className="row" role="group" aria-label={t('sets')}>
                  <span>{t('sets')}</span>
                  <div className="sets">{THEMES.map(([start, goal]) => <button key={start} onClick={() => { setText({ start, goal }); setAdded({ start: [], goal: [] }) }}>{pieces(start).slice(0, 2).join('')} → {pieces(goal).slice(0, 2).join('')}</button>)}</div>
                </div>
              )}
              {mode === 'prize' && (
                <>
                  {single('thePrize', PRIZES, setPrize)}
                  {single('others', DUDS, setDud)}
                  <label className="check"><input type="checkbox" checked={numbered} onChange={(e) => setNumbered(e.target.checked)} />{t('numbered')}</label>
                </>
              )}
              {(mode === 'pairs' || (mode === 'prize' && !numbered)) && (
                <>
                  {side('start')}
                  {mode === 'pairs' && side('goal')}
                  <p className="hint">{t('listHint')} {t('privacy')}</p>
                </>
              )}
              {mode === 'labels' && <label className="check"><input type="checkbox" checked={answers} onChange={(e) => setAnswers(e.target.checked)} />{t('answers')}</label>}
              <Slider label={t('markSize')} value={markSize} min={8} max={34} step={1} show={`${Math.round(frame.mark)} mm`} onChange={setMarkSize} />
            </>
          )}

          {step === 'print' && (
            <>
              <label className="row"><span>{t('title')}</span><input type="text" value={page.title} maxLength={60} onChange={(e) => setPage({ ...page, title: e.target.value })} /></label>
              <label className="row"><span>{t('text')}</span><input type="text" value={page.text} maxLength={100} placeholder={t('textEg')} onChange={(e) => setPage({ ...page, text: e.target.value })} /></label>
              <label className="row"><span>{t('paper')}</span>
                <select value={page.paper} onChange={(e) => setPage({ ...page, paper: e.target.value as Paper })}>
                  {(Object.keys(PAPERS) as Paper[]).map((p) => <option key={p} value={p}>{t(p)}</option>)}
                </select>
              </label>
              {page.paper !== 'square' && <Seg label={t('orientation')} value={page.landscape ? 'landscape' : 'portrait'} options={[['portrait', t('portrait')], ['landscape', t('landscape')]]} onChange={(v) => setPage({ ...page, landscape: v === 'landscape' })} />}
              <Slider label={t('margin')} value={page.margin} min={5} max={35} step={1} show={`${page.margin} mm`} onChange={(margin) => setPage({ ...page, margin })} />
              <label className="check"><input type="checkbox" checked={withSolution} onChange={(e) => setWithSolution(e.target.checked)} />{t('withSolution')}</label>
              {withSolution && <p className="hint">{t('solutionHint')}</p>}
              <button className="primary" onClick={() => void save('pdf')}>{t('pdf')}</button>
              <div className="btns">
                <button onClick={() => void save('png')}>{t('png')}</button>
                <button onClick={() => void save('svg')}>{t('svg')}</button>
              </div>
            </>
          )}

          {status && <p className="busy" role="status">{status}</p>}
          {next && <button className="primary" onClick={() => go(next[0])}>{t('next')}: {t(next[1])} →</button>}
        </aside>

        <main className="work">
          {painting ? <Painter t={t} from={source} onCancel={() => setPainting(false)} onDone={(d) => { setOwn(d); pick('own') }} /> : <>
          <div className="bar">
            <button onClick={() => setSeed((s) => s + 1)}>↻ {t(way === 'hand' ? 'overs' : 'again')}</button>
            <label className="check"><input type="checkbox" checked={solved} onChange={(e) => setSolved(e.target.checked)} />{t('showSolution')}</label>
          </div>
          <div ref={paper} className={set === wanted ? 'paper' : 'paper waiting'} style={{ aspectRatio: `${sheet.w} / ${sheet.h}`, '--ratio': sheet.w / sheet.h } as React.CSSProperties}>
            <div className="ink" dangerouslySetInnerHTML={{ __html: svg }} />
            {way === 'hand' && !lines.length && !stroke.length && <p className="empty">{t('drawHere')}</p>}
            {drawing && (
              <svg className="pad" viewBox={`0 0 ${sheet.w} ${sheet.h}`}
                onPointerDown={(e) => { if (!e.isPrimary || lines.length >= MOST) return; e.currentTarget.setPointerCapture(e.pointerId); setStroke([point(e)]) }}
                onPointerMove={(e) => { if (stroke.length && e.isPrimary) setStroke([...stroke, point(e)]) }}
                onPointerUp={lift} onPointerCancel={() => setStroke([])}>
                {stroke.length > 0 && <polyline points={stroke.map((p) => `${p.x},${p.y}`).join(' ')} stroke={colors === 'each' ? PALETTE[lines.length] : color} />}
              </svg>
            )}
          </div>
          </>}
        </main>
      </div>
      <footer>
        <small><a href="https://ko-fi.com/marabunta" target="_blank" rel="noopener noreferrer"
          onClick={() => track('kofi_click', { project: 'tanglets', link_url: 'https://ko-fi.com/marabunta' })}>{t('kofiText')}</a> · <a href="https://marabunta-labs.vercel.app">Marabunta Labs</a> · <a href="/privacy.html">{t('privacyLink')}</a></small>
      </footer>
    </div>
  )
}
