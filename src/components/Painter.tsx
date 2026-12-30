import { useEffect, useRef, useState } from 'react'
import type { T } from '../i18n'

/** A canvas to paint the shape by hand, from scratch or on top of the current one. */
export default function Painter({ t, from, onDone, onCancel }: { t: T; from: ImageData | null; onDone: (d: ImageData) => void; onCancel: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [size, setSize] = useState(60)
  const [erasing, setErasing] = useState(false)
  const [history, setHistory] = useState<ImageData[]>([])
  const W = from?.width ?? 800, H = from?.height ?? 800
  const pen = () => ref.current!.getContext('2d', { willReadFrequently: true })!

  useEffect(() => { if (from) pen().putImageData(from, 0, 0) }, [from])

  const remember = () => { const now = pen().getImageData(0, 0, W, H); setHistory((h) => [...h.slice(-19), now]) }
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H } }
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const g = pen()
    g.globalCompositeOperation = erasing ? 'destination-out' : 'source-over'
    g.strokeStyle = '#111827'
    g.lineWidth = size * (Math.max(W, H) / 800)
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
    g.stroke()
    g.globalCompositeOperation = 'source-over'
  }

  return (
    <div className="painter">
      <div className="tools">
        <button className={erasing ? '' : 'on'} aria-pressed={!erasing} onClick={() => setErasing(false)}>{t('brush')}</button>
        <button className={erasing ? 'on' : ''} aria-pressed={erasing} onClick={() => setErasing(true)}>{t('eraser')}</button>
        <input type="range" aria-label={t('brushSize')} title={t('brushSize')} min={6} max={160} value={size} onChange={(e) => setSize(+e.target.value)} />
        <button disabled={!history.length} onClick={() => { pen().putImageData(history[history.length - 1], 0, 0); setHistory((h) => h.slice(0, -1)) }}>{t('undo')}</button>
        <button onClick={() => { remember(); pen().clearRect(0, 0, W, H) }}>{t('clear')}</button>
      </div>
      <canvas ref={ref} width={W} height={H} aria-label={t('paint')}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); remember(); last.current = at(e); stroke(last.current, last.current) }}
        onPointerMove={(e) => { if (!last.current) return; const p = at(e); stroke(last.current, p); last.current = p }}
        onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }} />
      <p className="hint">{t('paintHint')}</p>
      <div className="tools">
        <button onClick={onCancel}>{t('cancel')}</button>
        <button className="primary" disabled={!history.length && !from} onClick={() => onDone(pen().getImageData(0, 0, W, H))}>{t('done')}</button>
      </div>
    </div>
  )
}
