'use client'

import React, { useState } from 'react'
import { Check, Delete } from 'lucide-react'
import { Button, Modal } from '@/components/ui'
import { Product } from '@/types'

/**
 * POS weight entry (scale) keypad.
 *
 * PILOT MIGRATION: the hand-rolled `fixed inset-0` overlay, the raw <button>
 * grid and the ad-hoc gray palette are replaced by <Modal> (overlay, focus
 * trap, Escape, scroll lock) and <Button size="touch-lg"> targets, so the
 * scale flow matches every other POS dialog and meets the 44/56px touch rules.
 *
 * Logic is unchanged: keypad string build, delete, +1.0kg / +100g shortcuts and
 * the confirm guard (value > 0).
 */
interface WeightInputModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (weight: number) => void
  product: Product | null
}

export function WeightInputModal({ isOpen, onClose, onConfirm, product }: WeightInputModalProps) {
  const [weight, setWeight] = useState('0')

  if (!product) return null

  const handleKeyPress = (num: string) => {
    if (weight === '0' && num !== '.') {
      setWeight(num)
    } else {
      setWeight(weight + num)
    }
  }

  const handleDelete = () => {
    if (weight.length > 1) {
      setWeight(weight.slice(0, -1))
    } else {
      setWeight('0')
    }
  }

  const handleConfirm = () => {
    const val = parseFloat(weight)
    if (val > 0) {
      onConfirm(val)
      setWeight('0')
    }
  }

  const handleClose = () => {
    setWeight('0')
    onClose()
  }

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      size="sm"
      className="max-w-md"
      bodyClassName="space-y-4 p-6"
      title="Entrada de Pesaje (Balanza)"
      description={product.name}
      footer={
        <Button type="button" size="touch" fullWidth onClick={handleConfirm} className="gap-2">
          <Check className="size-5" /> LISTO
        </Button>
      }
    >
      <p className="font-bold text-brand-primary">
        Precio x kg: ${product.price.toLocaleString('es-CL')}
      </p>

      {/* Display */}
      <div className="rounded-panel border-2 border-transparent bg-muted p-5 transition-colors focus-within:border-brand-primary">
        <div className="flex items-baseline justify-center gap-2">
          <span className="text-6xl font-black tabular-nums text-brand-primary">{weight}</span>
          <span className="text-2xl font-bold text-muted-foreground">kg</span>
        </div>
        <div className="mt-4 w-full border-t border-border pt-3 text-center">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Subtotal Estimado</p>
          <p className="text-2xl font-black tabular-nums text-foreground">
            ${(parseFloat(weight) * product.price).toLocaleString('es-CL')}
          </p>
        </div>
      </div>

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-2.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, '.', 0].map((val) => (
          <Button
            key={val}
            type="button"
            variant="outline"
            size="touch-lg"
            onClick={() => handleKeyPress(val.toString())}
            className="text-2xl font-bold"
          >
            {val}
          </Button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="touch-lg"
          onClick={handleDelete}
          aria-label="Borrar último dígito"
          className="text-destructive-subtle-foreground hover:bg-destructive-subtle"
        >
          <Delete className="size-7" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="touch"
          onClick={() => setWeight('1.0')}
          className="text-sm font-bold"
        >
          +1.0 kg
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="touch"
          onClick={() => setWeight((prev) => (parseFloat(prev || '0') + 0.1).toFixed(3))}
          className="text-sm font-bold"
        >
          +100g
        </Button>
        <Button type="button" variant="ghost" size="touch" onClick={() => setWeight('0')} className="text-sm font-bold">
          C
        </Button>
      </div>
    </Modal>
  )
}
