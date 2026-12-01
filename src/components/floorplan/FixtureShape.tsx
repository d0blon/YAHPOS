'use client'

/**
 * Un fixture dentro del local: rectángulo rotado, etiqueta y estado inválido.
 *
 * Geometría: el `Group` se ancla en la esquina del **AABB** (`x_cm`, `y_cm`) y el `Rect`
 * se dibuja con sus dimensiones **locales** (`ancho_cm` × `alto_cm`) rotadas alrededor del
 * centro del AABB. Rotar no cambia las dimensiones locales (§2.6 / C-03): acá solo se
 * aplica `rotation` de Konva sobre el centro, nunca un swap de ancho/alto.
 */
import { memo } from 'react'
import type { KonvaEventObject } from 'konva/lib/Node'
import { Group, Rect, Text } from 'react-konva'

import { FIXTURE_CATALOG, type Fixture } from '@/lib/floorplan'

import { FIXTURE_PALETTE, PLAN_COLORS, aabbPx, cmToPx, fixtureLabel } from './planRender'

interface FixtureShapeProps {
  fixture: Fixture
  zoom: number
  selected: boolean
  invalid: boolean
  canEdit: boolean
  onPointerDown: (event: KonvaEventObject<PointerEvent>, id: string) => void
}

function FixtureShapeImpl({ fixture, zoom, selected, invalid, canEdit, onPointerDown }: FixtureShapeProps) {
  const palette = FIXTURE_PALETTE[fixture.tipo] ?? FIXTURE_PALETTE.otro
  const box = aabbPx(fixture, zoom)
  const { ancho_cm } = fixture
  const localWidthPx = cmToPx(ancho_cm, zoom)
  const localHeightPx = cmToPx(fixture.alto_cm, zoom)
  const label = fixtureLabel(fixture, FIXTURE_CATALOG[fixture.tipo]?.etiqueta ?? fixture.tipo)
  const showLabel = box.w > 46 && box.h > 18

  return (
    <Group
      x={box.x}
      y={box.y}
      onPointerDown={(event) => onPointerDown(event, fixture.id)}
      onMouseEnter={(event) => {
        const stage = event.target.getStage()
        if (stage && canEdit) stage.container().style.cursor = 'move'
      }}
      onMouseLeave={(event) => {
        const stage = event.target.getStage()
        if (stage) stage.container().style.cursor = 'default'
      }}
    >
      <Rect
        x={box.w / 2}
        y={box.h / 2}
        offsetX={localWidthPx / 2}
        offsetY={localHeightPx / 2}
        width={localWidthPx}
        height={localHeightPx}
        rotation={fixture.rotacion_deg}
        fill={invalid ? PLAN_COLORS.invalidFill : palette.fill}
        stroke={invalid ? PLAN_COLORS.invalid : palette.stroke}
        strokeWidth={invalid || selected ? 2.5 : 1.5}
        dash={fixture.tipo === 'otro' && !invalid ? [6, 4] : undefined}
        cornerRadius={2}
        perfectDrawEnabled={false}
      />
      {showLabel && (
        <Text
          x={0}
          y={box.h / 2 - 6}
          width={box.w}
          height={14}
          align="center"
          verticalAlign="middle"
          text={label}
          fontSize={11}
          fontStyle="600"
          fontFamily="system-ui, sans-serif"
          fill={invalid ? PLAN_COLORS.invalid : palette.label}
          ellipsis
          wrap="none"
          listening={false}
        />
      )}
      {invalid && showLabel && (
        <Text
          x={0}
          y={box.h / 2 + 8}
          width={box.w}
          align="center"
          text="solape"
          fontSize={9}
          fontFamily="system-ui, sans-serif"
          fill={PLAN_COLORS.invalid}
          listening={false}
        />
      )}
      {selected && !invalid && (
        <Rect
          x={0}
          y={0}
          width={box.w}
          height={box.h}
          stroke={PLAN_COLORS.selection}
          strokeWidth={1}
          dash={[4, 3]}
          listening={false}
        />
      )}
    </Group>
  )
}

export const FixtureShape = memo(FixtureShapeImpl)
