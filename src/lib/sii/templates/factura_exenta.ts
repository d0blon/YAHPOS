import { DteDetail, DtePayload, SiiConfig } from '../types';
import { xmlText } from '../xml-text';
import { timestampChile } from '../fecha-chile';
import { referenciasParaPlantilla } from './referencias';

/**
 * DTE 34 — Factura Electrónica Exenta.
 *
 * Diferencias con la factura 33 (`factura.ts`), todas exigidas por el SII:
 *  - `Totales` lleva **sólo** `MntExe` y `MntTotal`. Sin `MntNeto`, sin `TasaIVA`, sin `IVA`.
 *  - Cada línea debe declarar `<IndExe>1</IndExe>`: en una exenta no hay línea afecta.
 *  - `Acteco` sigue siendo obligatorio (no es boleta), igual que en la 33.
 *
 * El orden de los hijos dentro de `<Detalle>` lo impone `DTE_v10.xsd`:
 * `NroLinDet`, (`CdgItem`)*, `IndExe`, `NmbItem`, (`Unmd`), `PrcItem`, `MontoItem`.
 * Mover `IndExe` después de `NmbItem` invalida el documento contra el XSD.
 */

export interface TotalesExenta {
  MntExe: number;
  MntTotal: number;
}

/**
 * Calcula los totales de una factura exenta a partir de las líneas.
 *
 * Función pura: no toca el payload recibido. Falla cerrado cuando la línea trae
 * `IndExe` distinto de 1 — un ítem afecto en un DTE 34 es un documento mal armado
 * que el SII rechaza con reparo, así que conviene saberlo antes de timbrar.
 */
export function totalesExenta(detalles: DteDetail[]): TotalesExenta {
  if (!Array.isArray(detalles) || detalles.length === 0) {
    throw new Error('DTE 34 exige al menos una línea en Detalles');
  }
  if (detalles.length > 60) {
    throw new Error(`DTE 34 admite hasta 60 líneas (recibidas ${detalles.length})`);
  }

  let mntExe = 0;
  detalles.forEach((item, index) => {
    if (item.IndExe !== undefined && item.IndExe !== 1) {
      throw new Error(
        `Línea ${index + 1}: DTE 34 es exento, IndExe debe ser 1 (recibido ${item.IndExe})`,
      );
    }
    const monto = Math.round(item.MontoItem ?? item.QtyItem * item.PrcItem);
    if (!Number.isFinite(monto) || monto < 0) {
      throw new Error(`Línea ${index + 1}: MontoItem inválido (${item.MontoItem})`);
    }
    mntExe += monto;
  });

  return { MntExe: mntExe, MntTotal: mntExe };
}

export function generateFacturaExentaXml(
  payload: DtePayload,
  config: SiiConfig,
  tedXml?: string,
): string {
  const { Encabezado, Detalles } = payload;
  const totales = totalesExenta(Detalles);

  const detallesXml = Detalles.map(
    (item, index) => `
    <Detalle>
        <NroLinDet>${index + 1}</NroLinDet>
        <IndExe>1</IndExe>
        <NmbItem>${xmlText(item.NmbItem, 80)}</NmbItem>
        ${item.Unmd ? `<Unmd>${xmlText(item.Unmd, 4)}</Unmd>` : ''}
        <QtyItem>${item.QtyItem}</QtyItem>
        <PrcItem>${item.PrcItem}</PrcItem>
        <MontoItem>${Math.round(item.MontoItem ?? item.QtyItem * item.PrcItem)}</MontoItem>
    </Detalle>`,
  ).join('');

  // El marcador del set de certificación va como primera <Referencia>, igual que en la
  // factura afecta: el DTE 34 también se emite dentro del set de pruebas del SII.
  const referencias = referenciasParaPlantilla(Encabezado, { formato: 'dte' });

  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<DTE xmlns="http://www.sii.cl/SiiDte" version="1.0">
    <Documento ID="F${Encabezado.Folio}T${Encabezado.TipoDTE}">
        <Encabezado>
            <IdDoc>
                <TipoDTE>${Encabezado.TipoDTE}</TipoDTE>
                <Folio>${Encabezado.Folio}</Folio>
                <FchEmis>${Encabezado.FchEmis}</FchEmis>
                ${Encabezado.FchVenc ? `<FchVenc>${Encabezado.FchVenc}</FchVenc>` : ''}
            </IdDoc>
            <Emisor>
                <RUTEmisor>${xmlText(config.rutEmisor)}</RUTEmisor>
                <RznSoc>${xmlText(config.razonSocial, 100)}</RznSoc>
                <GiroEmis>${xmlText(config.giro, 80)}</GiroEmis>
                ${config.acteco ? `<Acteco>${config.acteco}</Acteco>` : ''}
                <DirOrigen>${xmlText(config.direccion, 70)}</DirOrigen>
                <CmnaOrigen>${xmlText(config.comuna, 20)}</CmnaOrigen>
                <CiudadOrigen>${xmlText(config.ciudad, 20)}</CiudadOrigen>
            </Emisor>
            <Receptor>
                <RUTRecep>${xmlText(Encabezado.RUTRecep || '66666666-6')}</RUTRecep>
                <RznSocRecep>${xmlText(Encabezado.RznSocRecep || 'CLIENTE FACTURA', 40)}</RznSocRecep>
                <GiroRecep>${xmlText(Encabezado.GiroRecep || 'GIRO CLIENTE', 40)}</GiroRecep>
                <DirRecep>${xmlText(Encabezado.DirRecep || 'DIRECCION CLIENTE', 70)}</DirRecep>
                <CmnaRecep>${xmlText(Encabezado.CmnaRecep || 'SANTIAGO', 20)}</CmnaRecep>
                <CiudadRecep>${xmlText(Encabezado.CiudadRecep || 'SANTIAGO', 20)}</CiudadRecep>
            </Receptor>
            <Totales>
                <MntExe>${totales.MntExe}</MntExe>
                <MntTotal>${totales.MntTotal}</MntTotal>
            </Totales>
        </Encabezado>
        ${detallesXml}
        ${referencias.length > 0 ? '\n' + referencias : ''}
        ${tedXml || ''}
        <TmstFirma>${timestampChile()}</TmstFirma>
    </Documento>
</DTE>`.trim();
}
