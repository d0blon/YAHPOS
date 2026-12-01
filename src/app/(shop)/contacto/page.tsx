"use client";

import { useState } from 'react';
import { Building2, Mail, Send, MessageCircle, Check, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  PLATFORM_LEGAL_NAME,
  PLATFORM_LEGAL_RUT,
  getSupportEmail,
  getSupportWhatsAppUrl,
} from '@/components/layout/supportContact';

export default function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: '',
  });
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Canales reales: el correo publicado en las políticas legales y WhatsApp
  // solo si está configurado. Antes esta página mostraba dirección, teléfonos
  // y correos de un tercero, y simulaba el envío del formulario.
  const supportEmail = getSupportEmail();
  const whatsappUrl = getSupportWhatsAppUrl('Hola! Te escribo desde la página de contacto de YAHPOS!');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = `[Contacto web] ${formData.subject}`.trim();
    const body = [
      `Nombre: ${formData.name}`,
      `Correo: ${formData.email}`,
      formData.phone.trim().length > 0 ? `Teléfono: ${formData.phone}` : null,
      '',
      formData.message,
    ]
      .filter((line) => line !== null)
      .join('\n');

    // No existe backend de contacto: el envío abre el cliente de correo del
    // visitante con el mensaje redactado. Antes se mostraba "¡Mensaje enviado!"
    // sin enviar nada.
    window.location.href = `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setIsSubmitted(true);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 pt-20">
      {/* Hero */}
      <div className="bg-gradient-to-r from-red-600 to-red-700 text-white py-16">
        <div className="container mx-auto px-4 text-center">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">
            Contáctanos
          </h1>
          <p className="text-xl text-red-100 max-w-2xl mx-auto">
            Estamos aquí para ayudarte. Escríbenos y te responderemos a la brevedad.
          </p>
        </div>
      </div>

      <div className="container mx-auto px-4 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Contact Info */}
          <div className="lg:col-span-1 space-y-6">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center flex-shrink-0">
                    <Building2 className="h-6 w-6 text-red-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg dark:text-white">Titular de la plataforma</h3>
                    <p className="text-gray-600 dark:text-gray-400">
                      {PLATFORM_LEGAL_NAME}<br />
                      RUT {PLATFORM_LEGAL_RUT}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center flex-shrink-0">
                    <Mail className="h-6 w-6 text-red-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg dark:text-white">Correo</h3>
                    <p className="text-gray-600 dark:text-gray-400">
                      <a href={`mailto:${supportEmail}`} className="hover:text-red-600 underline underline-offset-2">
                        {supportEmail}
                      </a>
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* CTA de WhatsApp: solo se renderiza si hay número configurado */}
            {whatsappUrl !== null && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Card className="bg-green-600 text-white hover:bg-green-700 transition-colors cursor-pointer">
                  <CardContent className="p-6 flex items-center gap-4">
                    <MessageCircle className="h-8 w-8" />
                    <div>
                      <h3 className="font-semibold text-lg">Escríbenos por WhatsApp</h3>
                      <p className="text-green-100">Respuesta inmediata</p>
                    </div>
                  </CardContent>
                </Card>
              </a>
            )}
          </div>

          {/* Contact Form */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Envíanos un Mensaje</CardTitle>
              </CardHeader>
              <CardContent>
                {isSubmitted ? (
                  <div className="text-center py-12">
                    <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Check className="h-8 w-8 text-green-600" />
                    </div>
                    <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                      Se abrió tu cliente de correo
                    </h3>
                    <p className="text-gray-600 dark:text-gray-400">
                      Revisa el borrador y envíalo a {supportEmail}. Si no se abrió, escríbenos directo a ese correo.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-6"
                      onClick={() => setIsSubmitted(false)}
                    >
                      <MailCheck className="h-4 w-4 mr-2" />
                      Volver al formulario
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <Label htmlFor="name">Nombre Completo *</Label>
                        <Input
                          id="name"
                          name="name"
                          value={formData.name}
                          onChange={handleChange}
                          placeholder="Juan Pérez"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="email">Correo Electrónico *</Label>
                        <Input
                          id="email"
                          name="email"
                          type="email"
                          value={formData.email}
                          onChange={handleChange}
                          placeholder="tu@email.com"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <Label htmlFor="phone">Teléfono</Label>
                        <Input
                          id="phone"
                          name="phone"
                          type="tel"
                          value={formData.phone}
                          onChange={handleChange}
                          placeholder="+56 9 1234 5678"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="subject">Asunto *</Label>
                        <Input
                          id="subject"
                          name="subject"
                          value={formData.subject}
                          onChange={handleChange}
                          placeholder="Consulta sobre producto"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="message">Mensaje *</Label>
                      <Textarea
                        id="message"
                        name="message"
                        value={formData.message}
                        onChange={handleChange}
                        placeholder="Escribe tu mensaje aquí..."
                        rows={6}
                        required
                      />
                    </div>

                    <Button type="submit" className="w-full bg-red-600 hover:bg-red-700">
                      <Send className="h-4 w-4 mr-2" />
                      Enviar Mensaje
                    </Button>
                    <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
                      El mensaje se envía desde tu cliente de correo a {supportEmail}.
                    </p>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
