import crypto from 'crypto'
import { verifySync } from 'otplib'

/**
 * Verificación del Secreto Maestro (TOTP) del panel developer.
 *
 * El cifrado de datos persistidos (PFX/CAF, settings) vive en `src/lib/crypto.ts`
 * y usa `SII_ENCRYPTION_KEY`. Acá solo se descifra el secreto maestro con la
 * contraseña que ingresa el operador: no se exporta un `encrypt` local para que
 * no existan dos implementaciones con claves distintas bajo el mismo nombre.
 */

const ALGORITHM = 'aes-256-cbc'

// Un único getter para el salt: antes encrypt y decrypt podían discrepar
// (salt hardcodeado vs env) y con SECURITY_SALT seteado todo fallaba.
function getSecuritySalt(): string {
  return process.env.SECURITY_SALT || 'patagonia-salt'
}

/**
 * Desencripta un texto usando una contraseña.
 */
function decrypt(encryptedText: string, password: string): string {
  try {
    const textParts = encryptedText.split(':')
    const ivRaw = textParts.shift()
    if (!ivRaw) throw new Error('Invalid format')
    
    const iv = Buffer.from(ivRaw, 'hex')
    const encryptedData = textParts.join(':')
    
    const salt = crypto.scryptSync(password, getSecuritySalt(), 32)
    const decipher = crypto.createDecipheriv(ALGORITHM, salt, iv)
    
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    
    return decrypted
  } catch {
    throw new Error('Contraseña maestra incorrecta o datos corruptos.')
  }
}

/**
 * Verifica si un código de Authy es válido contra el secreto encriptado.
 */
export async function verifyMasterTOTP(code: string, encryptedSecret: string, password: string): Promise<boolean> {
  try {
    const secret = decrypt(encryptedSecret, password)
    const result = verifySync({ token: code, secret: secret })
    return result.valid
  } catch {
    return false
  }
}
