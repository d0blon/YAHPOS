import { DtePayload, SiiConfig } from '../types';
import { xmlText } from '../xml-text';
import { timestampChile } from '../fecha-chile';
import { referenciasParaPlantilla } from './referencias';

/**
 * Monto de `<Totales>`: entero en pesos. Un `NaN`/`Infinity` en el XML se firmaría
 * como documento ilegal (el esquema del SII exige `MontoType`), así que se corta acá.
 */
function pesoXml(valor: number, campo: string): number {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new Error(`${campo} inválido (${valor}): el DTE exige montos CLP enteros y no negativos`);
  }
  return valor;
}

export function generateBoletaXml(payload: DtePayload, config: SiiConfig, tedXml?: string): string {
  const { Encabezado, Detalles } = payload;
  
  const detallesXml = Detalles.map((item, index) => `
    <Detalle>
        <NroLinDet>${index + 1}</NroLinDet>
        ${item.IndExe ? `<IndExe>${item.IndExe}</IndExe>` : ''}
        <NmbItem>${xmlText(item.NmbItem, 80)}</NmbItem>
        <QtyItem>${item.QtyItem}</QtyItem>
        ${item.Unmd ? `<Unmd>${xmlText(item.Unmd, 4)}</Unmd>` : ''}
        <PrcItem>${item.PrcItem}</PrcItem>
        <MontoItem>${Math.round(item.MontoItem)}</MontoItem>
    </Detalle>`).join('');

  // El XSD del SII no admite <Referencia> dentro de <IdDoc>: el orden es Encabezado,
  // Detalle, Referencia, TED, TmstFirma. El marcador del set de certificación
  // (CodRef=SET / RazonRef="CASO nnnn-n") va en la línea 1 y las demás referencias desde
  // la línea 2 (instructivo del set de pruebas). En la boleta el tipo de referencia viaja
  // en <CodRef>: `EnvioBOLETA_v11.xsd` no define <TpoDocRef>.
  const referencias = referenciasParaPlantilla(Encabezado, { formato: 'boleta' });

  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<DTE xmlns="http://www.sii.cl/SiiDte" version="1.0">
    <Documento ID="F${Encabezado.Folio}T${Encabezado.TipoDTE}">
        <Encabezado>
            <IdDoc>
                <TipoDTE>${Encabezado.TipoDTE}</TipoDTE>
                <Folio>${Encabezado.Folio}</Folio>
                <FchEmis>${Encabezado.FchEmis}</FchEmis>
                <IndServicio>${Encabezado.IndServicio || 3}</IndServicio>
            </IdDoc>
            <Emisor>
                <RUTEmisor>${xmlText(config.rutEmisor)}</RUTEmisor>
                <RznSocEmisor>${xmlText(config.razonSocial, 100)}</RznSocEmisor>
                <GiroEmisor>${xmlText(config.giro, 80)}</GiroEmisor>
                <DirOrigen>${xmlText(config.direccion, 70)}</DirOrigen>
                <CmnaOrigen>${xmlText(config.comuna, 20)}</CmnaOrigen>
                <CiudadOrigen>${xmlText(config.ciudad, 20)}</CiudadOrigen>
            </Emisor>
            <Receptor>
                <RUTRecep>${xmlText(Encabezado.RUTRecep || '66666666-6')}</RUTRecep>
                ${Encabezado.RznSocRecep ? `<RznSocRecep>${xmlText(Encabezado.RznSocRecep, 40)}</RznSocRecep>` : ''}
            </Receptor>
            <Totales>
                ${Encabezado.MntNeto !== undefined ? `<MntNeto>${pesoXml(Math.round(Encabezado.MntNeto), 'MntNeto')}</MntNeto>` : ''}
                ${Encabezado.MntExe !== undefined ? `<MntExe>${pesoXml(Math.round(Encabezado.MntExe), 'MntExe')}</MntExe>` : ''}
                ${Encabezado.IVA !== undefined ? `<IVA>${pesoXml(Math.round(Encabezado.IVA), 'IVA')}</IVA>` : ''}
                <MntTotal>${pesoXml(Math.round(Encabezado.MntTotal), 'MntTotal')}</MntTotal>
            </Totales>
        </Encabezado>
        ${detallesXml}
        ${referencias.length > 0 ? '\n' + referencias : ''}
        ${tedXml || ''}
        <TmstFirma>${timestampChile()}</TmstFirma>
    </Documento>
</DTE>`.trim();
}
