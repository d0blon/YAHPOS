'use client'

/**
 * Grilla de 10 cm + regla en centímetros.
 *
 * Capa no interactiva (`listening={false}` en el `Layer` que la contiene): nunca
 * intercepta clicks ni se incluye en el PNG exportado.
 */
import { memo, useMemo } from 'react'
import { Line, Text } from 'react-konva'

import { GRID_CM, type Room } from '@/lib/floorplan'

import { PLAN_COLORS, cmToPx } from './planRender'

export interface VisibleWindowCm {
  x0: number
  y0: number
  x1: number
  y1: number
}

interface GridLayerProps {
  room: Room
  zoom: number
  visible: VisibleWindowCm
}

const LABEL_STEPS = [100, 200, 500, 1000, 2000, 5000, 10000]
const MIN_LABEL_SPACING_PX = 48
/** Cada cuántas líneas menores se dibuja una mayor (10 × 10 cm = 1 m). */
const MAJOR_EVERY = 10

function labelStepFor(zoom: number): number {
  return LABEL_STEPS.find((step) => cmToPx(step, zoom) >= MIN_LABEL_SPACING_PX) ?? LABEL_STEPS[LABEL_STEPS.length - 1]
}

function GridLayerImpl({ room, zoom, visible }: GridLayerProps) {
  const { verticals, horizontals, labelStep } = useMemo(() => {
    const x0 = Math.max(0, Math.floor(visible.x0 / GRID_CM) * GRID_CM)
    const x1 = Math.min(room.ancho_cm, Math.ceil(visible.x1 / GRID_CM) * GRID_CM)
    const y0 = Math.max(0, Math.floor(visible.y0 / GRID_CM) * GRID_CM)
    const y1 = Math.min(room.alto_cm, Math.ceil(visible.y1 / GRID_CM) * GRID_CM)

    const top = cmToPx(Math.max(0, visible.y0), zoom)
    const bottom = cmToPx(Math.min(room.alto_cm, visible.y1), zoom)
    const left = cmToPx(Math.max(0, visible.x0), zoom)
    const right = cmToPx(Math.min(room.ancho_cm, visible.x1), zoom)

    const verts: { key: string; points: number[]; major: boolean }[] = []
    for (let cm = x0; cm <= x1; cm += GRID_CM) {
      const px = cmToPx(cm, zoom)
      verts.push({
        key: `v${cm}`,
        points: [px, top, px, bottom],
        major: Math.round(cm / GRID_CM) % MAJOR_EVERY === 0,
      })
    }

    const horis: { key: string; points: number[]; major: boolean }[] = []
    for (let cm = y0; cm <= y1; cm += GRID_CM) {
      const px = cmToPx(cm, zoom)
      horis.push({
        key: `h${cm}`,
        points: [left, px, right, px],
        major: Math.round(cm / GRID_CM) % MAJOR_EVERY === 0,
      })
    }

    return { verticals: verts, horizontals: horis, labelStep: labelStepFor(zoom) }
  }, [room.ancho_cm, room.alto_cm, zoom, visible])

  const roomWidthPx = cmToPx(room.ancho_cm, zoom)
  const roomHeightPx = cmToPx(room.alto_cm, zoom)

  const ticks = useMemo(() => {
    const out: { key: string; cm: number; label: string | null }[] = []
    for (let cm = 0; cm <= room.ancho_cm; cm += 100) {
      out.push({ key: `t${cm}`, cm, label: cm % labelStep === 0 ? formatMeters(cm) : null })
    }
    return out
  }, [room.ancho_cm, labelStep])

  const sideTicks = useMemo(() => {
    const out: { key: string; cm: number; label: string | null }[] = []
    for (let cm = 0; cm <= room.alto_cm; cm += 100) {
      out.push({ key: `s${cm}`, cm, label: cm % labelStep === 0 ? formatMeters(cm) : null })
    }
    return out
  }, [room.alto_cm, labelStep])

  return (
    <>
      {verticals.map((line) => (
        <Line
          key={line.key}
          points={line.points}
          stroke={line.major ? PLAN_COLORS.gridMajor : PLAN_COLORS.gridMinor}
          strokeWidth={line.major ? 1 : 0.5}
          perfectDrawEnabled={false}
          listening={false}
        />
      ))}
      {horizontals.map((line) => (
        <Line
          key={line.key}
          points={line.points}
          stroke={line.major ? PLAN_COLORS.gridMajor : PLAN_COLORS.gridMinor}
          strokeWidth={line.major ? 1 : 0.5}
          perfectDrawEnabled={false}
          listening={false}
        />
      ))}

      {/* Regla horizontal, pegada al borde superior del local */}
      <Line
        points={[0, -12, roomWidthPx, -12]}
        stroke={PLAN_COLORS.ruler}
        strokeWidth={1}
        perfectDrawEnabled={false}
        listening={false}
      />
      {ticks.map((tick) => {
        const px = cmToPx(tick.cm, zoom)
        return (
          <Line
            key={tick.key}
            points={[px, -12, px, -12 + (tick.label ? 7 : 4)]}
            stroke={PLAN_COLORS.ruler}
            strokeWidth={1}
            perfectDrawEnabled={false}
            listening={false}
          />
        )
      })}
      {ticks
        .filter((tick) => tick.label !== null)
        .map((tick) => (
          <Text
            key={`${tick.key}-label`}
            x={cmToPx(tick.cm, zoom) - 20}
            y={-28}
            width={40}
            align="center"
            text={tick.label ?? ''}
            fontSize={10}
            fontFamily="system-ui, sans-serif"
            fill={PLAN_COLORS.rulerText}
            listening={false}
          />
        ))}

      {/* Regla vertical, pegada al borde izquierdo del local */}
      <Line
        points={[-12, 0, -12, roomHeightPx]}
        stroke={PLAN_COLORS.ruler}
        strokeWidth={1}
        perfectDrawEnabled={false}
        listening={false}
      />
      {sideTicks.map((tick) => {
        const px = cmToPx(tick.cm, zoom)
        return (
          <Line
            key={tick.key}
            points={[-12, px, -12 + (tick.label ? 7 : 4), px]}
            stroke={PLAN_COLORS.ruler}
            strokeWidth={1}
            perfectDrawEnabled={false}
            listening={false}
          />
        )
      })}
      {sideTicks
        .filter((tick) => tick.label !== null)
        .map((tick) => (
          <Text
            key={`${tick.key}-label`}
            x={-40}
            y={cmToPx(tick.cm, zoom) + 3}
            width={26}
            align="right"
            text={tick.label ?? ''}
            fontSize={10}
            fontFamily="system-ui, sans-serif"
            fill={PLAN_COLORS.rulerText}
            listening={false}
          />
        ))}
    </>
  )
}

function formatMeters(cm: number): string {
  if (cm === 0) return '0'
  const meters = cm / 100
  return `${Number.isInteger(meters) ? meters : meters.toFixed(1)}m`
}

export const GridLayer = memo(GridLayerImpl)
