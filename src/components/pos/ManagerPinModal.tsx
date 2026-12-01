'use client'

import React, { useEffect, useState } from 'react'
import { X, ShieldCheck, ArrowRight, Loader2 } from 'lucide-react'
import { usePosStore } from '@/stores/posStore'
import { toast } from 'sonner'
import {
  SUPERVISOR_PIN_MAX_LENGTH,
  SUPERVISOR_PIN_MIN_LENGTH,
  isValidSupervisorPinFormat,
  storeHasSupervisorPin,
  verifySupervisorPin,
} from './supervisorPin'

interface ManagerPinModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  actionDisplayName: string
}

export function ManagerPinModal({ isOpen, onClose, onSuccess, actionDisplayName }: ManagerPinModalProps) {
  const { logEvent } = usePosStore()
  const [pin, setPin] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // `null` = todavía no se consultó. `false` = la tienda no tiene PIN configurado.
  const [pinConfigured, setPinConfigured] = useState<boolean | null>(null)

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    // Solo se consulta el estado del PIN en la base (sistema externo); el
    // reset de los campos ocurre en los handlers, no en el efecto.
    storeHasSupervisorPin().then((hasPin) => {
      if (!cancelled) setPinConfigured(hasPin)
    })
    return () => {
      cancelled = true
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleClose = () => {
    setPin('')
    setError(null)
    setIsVerifying(false)
    onClose()
  }

  const handleKeyPress = (num: string) => {
    if (!isVerifying && pin.length < SUPERVISOR_PIN_MAX_LENGTH) {
      setPin(pin + num)
      setError(null)
    }
  }

  const handleDelete = () => {
    if (isVerifying) return
    setPin(pin.slice(0, -1))
    setError(null)
  }

  const handleSubmit = async () => {
    if (isVerifying) return

    if (!isValidSupervisorPinFormat(pin)) {
      setError(`El PIN debe tener entre ${SUPERVISOR_PIN_MIN_LENGTH} y ${SUPERVISOR_PIN_MAX_LENGTH} dígitos`)
      return
    }

    setIsVerifying(true)
    setError(null)
    try {
      const result = await verifySupervisorPin(pin)

      if (result === 'valid') {
        logEvent({ type: 'AUTH_SUCCESS', details: `Autorización exitosa para: ${actionDisplayName}` })
        toast.success('Autorización concedida')
        setPin('')
        onSuccess()
        return
      }

      // El PIN ingresado nunca se registra en la auditoría.
      logEvent({ type: 'AUTH_FAIL', details: `Fallo de PIN para: ${actionDisplayName}` })
      setPin('')
      if (result === 'unavailable') {
        setError('No se pudo verificar el PIN del supervisor. Revisá la configuración de la tienda.')
        toast.error('PIN de supervisor no disponible')
      } else {
        setError('PIN de Supervisor incorrecto')
        toast.error('PIN de Supervisor incorrecto')
      }
    } finally {
      setIsVerifying(false)
    }
  }

  // Cantidad de bolitas visibles: mínimo 4, crece mientras se escribe.
  const pinSlots = Math.max(SUPERVISOR_PIN_MIN_LENGTH, pin.length)

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-gray-900/95 backdrop-blur-xl p-4">
      <div className="bg-white w-full max-w-sm rounded-[3rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 border border-white flex flex-col">
        
        {/* Header */}
        <div className="p-10 pb-6 text-center">
          <div className="w-20 h-20 bg-orange-100 rounded-[2.5rem] flex items-center justify-center mx-auto mb-6 shadow-inner shadow-orange-200">
            <ShieldCheck className="w-10 h-10 text-orange-500" />
          </div>
          <h2 className="text-3xl font-black text-gray-900 tracking-tight">Autorización</h2>
          <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest mt-2">Supervisor Requerido para:</p>
          <p className="text-orange-500 font-black text-sm mt-1 uppercase">{actionDisplayName}</p>
          {pinConfigured === false && (
            <p className="mt-4 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[10px] font-bold uppercase tracking-tight text-amber-700">
              Esta tienda no tiene un PIN de supervisor configurado. Pedile a un encargado que lo defina en Configuración → Seguridad.
            </p>
          )}
        </div>

        {/* PIN Display */}
        <div className="px-10 mb-8">
            <div className="flex justify-center gap-4" aria-label={`PIN ingresado: ${pin.length} dígitos`}>
               {[...Array(pinSlots)].map((_, i) => (
                  <div 
                    key={i} 
                    className={`w-4 h-4 rounded-full transition-all duration-300 ${pin.length > i ? 'bg-orange-500 scale-125' : 'bg-gray-200'}`} 
                  />
               ))}
            </div>
            {error && (
              <p role="alert" className="mt-4 text-center text-[10px] font-black uppercase tracking-widest text-rose-500">
                {error}
              </p>
            )}
        </div>

        {/* Keypad */}
        <div className="px-10 pb-10 grid grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(val => (
            <button 
              key={val}
              onClick={() => handleKeyPress(val.toString())}
              disabled={isVerifying}
              className="h-16 rounded-2xl bg-gray-50 hover:bg-gray-100 active:scale-95 transition-all text-2xl font-black text-gray-700 active:bg-orange-50 shadow-sm disabled:opacity-50"
            >
              {val}
            </button>
          ))}
          <button 
            onClick={handleClose}
            disabled={isVerifying}
            aria-label="Cerrar"
            className="h-16 rounded-2xl bg-red-50 hover:bg-red-100 active:scale-95 transition-all text-red-500 flex items-center justify-center border border-red-100 disabled:opacity-50"
          >
            <X className="w-8 h-8" />
          </button>
          <button 
            onClick={() => handleKeyPress('0')}
            disabled={isVerifying}
            className="h-16 rounded-2xl bg-gray-50 hover:bg-gray-100 active:scale-95 transition-all text-2xl font-black text-gray-700 shadow-sm disabled:opacity-50"
          >
            0
          </button>
          <button 
            onClick={handleSubmit}
            disabled={isVerifying}
            aria-label="Verificar PIN"
            className="h-16 rounded-2xl bg-orange-500 hover:bg-orange-600 active:scale-95 transition-all text-white flex items-center justify-center shadow-lg shadow-orange-500/20 disabled:opacity-50"
          >
            {isVerifying ? <Loader2 className="w-8 h-8 animate-spin" /> : <ArrowRight className="w-8 h-8" />}
          </button>
        </div>

        {/* Footer */}
        <div className="pb-10 px-10">
             <button onClick={handleDelete} className="w-full h-12 rounded-xl text-gray-400 font-bold text-sm hover:text-gray-600 transition-colors uppercase tracking-widest">
                Borrar último dígito
             </button>
        </div>
      </div>
    </div>
  )
}
