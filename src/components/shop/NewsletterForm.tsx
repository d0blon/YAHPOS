"use client"

import { useState } from 'react'
import { Award } from 'lucide-react'
import { Badge, Button, Card, Field, FieldLabel, Input, toast } from '@/components/ui'

/**
 * Shop newsletter capture.
 *
 * PILOT MIGRATION: raw <input>/<label>/<button> + gray-* palette replaced by
 * <Field>/<Input>/<Button> and the semantic tokens, so the form inherits the
 * shared focus ring, error treatment and dark-mode contrast.
 */
export default function NewsletterForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name || !email) {
      toast.error('Por favor, ingresa tu nombre y correo electrónico.')
      return
    }

    setSubmitted(true)
    toast.success('¡Suscripción exitosa!', {
      description: 'Te hemos enviado el cupón de $2.000 a tu correo.',
      duration: 3000,
    })
  }

  if (submitted) {
    return (
      <Card variant="elevated" className="space-y-4 p-8 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-pill bg-success-subtle text-success-subtle-foreground">
          <Award className="size-8" />
        </div>
        <h3 className="font-heading text-xl font-black text-foreground">¡Felicidades {name}!</h3>
        <p className="text-sm text-muted-foreground">
          Tu suscripción ha sido confirmada. Aquí tienes tu cupón de bienvenida:
        </p>
        <div className="rounded-surface border-2 border-dashed border-success/60 bg-success-subtle p-4">
          <span className="font-heading text-2xl font-black tracking-wider text-success-subtle-foreground">
            YAHPOS2000
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Usa este código al finalizar tu compra para obtener $2.000 de descuento.
        </p>
      </Card>
    )
  }

  return (
    <Card variant="elevated" className="p-8">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field>
          <FieldLabel htmlFor="newsletter-name" className="text-label uppercase tracking-wider text-muted-foreground">
            Tu Nombre
          </FieldLabel>
          <Input
            id="newsletter-name"
            type="text"
            placeholder="Tu nombre"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="newsletter-email" className="text-label uppercase tracking-wider text-muted-foreground">
            Correo Electrónico
          </FieldLabel>
          <Input
            id="newsletter-email"
            type="email"
            placeholder="tucorreo@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>

        <Button type="submit" variant="default" size="lg" fullWidth className="font-heading">
          Quiero mi descuento
        </Button>

        <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
          Al suscribirte aceptas el envío de catálogos y nuestras políticas de privacidad.
        </p>
      </form>
      <Badge variant="info-subtle" size="sm" className="mt-4">
        Cupón $2.000
      </Badge>
    </Card>
  )
}
