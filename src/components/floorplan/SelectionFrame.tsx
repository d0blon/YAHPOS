'use client'

/**
 * Marco de selección con los 8 handles del AABB.
 *
 * Los handles no escalan el nodo: al arrastrarlos el canvas calcula un `deltaCm` y llama
 * a `resize()` del módulo de geometría (mínimo 10 cm, esquina opuesta fija). La rotación
 * es discreta (90°) y se dispara con el botón o la tecla R, nunca con un handle.
 */
import type { KonvaEventObject } from 'konva/lib/Node'
import { Group, Line, Rect, Text } from 'react-konva'

import type { Fixture, Handle } from '@/lib/floorplan'

import { PLAN_COLORS, aabbPx } from './planRender'

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const HANDLE_FACTOR: Record<Handle, [number, number]> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
}

const HANDLE_CURSOR: Record<Handle, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
}

const HANDLE_SIZE = 8

interface SelectionFrameProps {
  fixture: Fixture
  zoom: number
  invalid: boolean
  canEdit: boolean
  onHandlePointerDown: (handle: Handle, event: KonvaEventObject<PointerEvent>) => void
}

export function SelectionFrame({ fixture, zoom, invalid, canEdit, onHandlePointerDown }: SelectionFrameProps) {
  const box = aabbPx(fixture, zoom)
  const stroke = invalid ? PLAN_COLORS.invalid : PLAN_COLORS.selection

  return (
    <Group x={box.x} y={box.y} listening={canEdit}>
      <Rect
        x={0}
        y={0}
        width={box.w}
        height={box.h}
        stroke={stroke}
        strokeWidth={1.5}
        dash={[5, 4]}
        fill={invalid ? 'rgba(220, 38, 38, 0.05)' : 'rgba(124, 58, 237, 0.04)'}
        listening={false}
      />

      <Line
        points={[0, -10, box.w, -10]}
        stroke={stroke}
        strokeWidth={1}
        dash={[2, 3]}
        listening={false}
      />
      <Text
        x={0}
        y={-26}
        width={Math.max(box.w, 90)}
        text={`${box.wCmLl} × ${box.hCmLl} cm · ${fixture.rotacion_deg}°`}
        fontSize={10}
        fontFamily="system-ui, sans-serif"
        fill={invalid ? PLAN_COLORS.invalid : PLAN_COLORS.selection}
        listening={false}
      />

      {HANDLES.map((handle) => {
        const [fx, fy] = HANDLE_FACTOR[handle]
        const cx = box.w * fx
        const cy = box.h * fy
        return (
          <Rect
            key={handle}
            name={`handle-${handle}`}
            x={cx - HANDLE_SIZE / 2}
            y={cy - HANDLE_SIZE / 2}
            width={HANDLE_SIZE}
            height={HANDLE_SIZE}
            fill={PLAN_COLORS.handleFill}
            stroke={stroke}
            strokeWidth={1.5}
            cornerRadius={1}
            onPointerDown={(event) => onHandlePointerDown(handle, event)}
            onMouseEnter={(event) => {
              const stage = event.target.getStage()
              if (stage) stage.container().style.cursor = HANDLE_CURSOR[handle]
            }}
            onMouseLeave={(event) => {
              const stage = event.target.getStage()
              if (stage) stage.container().style.cursor = 'default'
            }}
          />
        )
      })}
    </Group>
  )
}
