import { DtePayload, SiiConfig } from '../types';
import { xmlText } from '../xml-text';
import { timestampChile } from '../fecha-chile';
import { referenciasParaPlantilla } from './referencias';

export function generateGuiaXml(payload: DtePayload, config: SiiConfig, tedXml?: string): string {
  const { Encabezado, Detalles } = payload;
  
  const detallesXml = Detalles.map((item, index) => `
    <Detalle>
        <NroLinDet>${index + 1}</NroLinDet>
        ${item.IndExe ? `<IndExe>${item.IndExe}</IndExe>` : ''}
        <NmbItem>${xmlText(item.NmbItem, 80)}</NmbItem>
        <QtyItem>${item.QtyItem}</QtyItem>
        <PrcItem>${item.PrcItem}</PrcItem>
        <MontoItem>${Math.round(item.MontoItem)}</MontoItem>
    </Detalle>`).join('');

  // La guía 52 también se emite dentro del set: marcador en la línea 1, referencias después.
  const referenciasXml = referenciasParaPlantilla(Encabezado, {
    formato: 'dte',
    razonPorDefecto: 'GUIA DE TRASLADO',
  });

  return `<?xml version="1.0" encoding="ISO-8859-1"?>
<DTE xmlns="http://www.sii.cl/SiiDte" version="1.0">
    <Documento ID="F${Encabezado.Folio}T${Encabezado.TipoDTE}">
        <Encabezado>
            <IdDoc>
                <TipoDTE>${Encabezado.TipoDTE}</TipoDTE>
                <Folio>${Encabezado.Folio}</Folio>
                <FchEmis>${Encabezado.FchEmis}</FchEmis>
                <TipoDespacho>${Encabezado.TipoDespacho || 1}</TipoDespacho>
                <IndTraslado>${Encabezado.IndTraslado || 1}</IndTraslado>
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
                <RUTRecep>${xmlText(Encabezado.RUTRecep)}</RUTRecep>
                <RznSocRecep>${xmlText(Encabezado.RznSocRecep || 'RECEPTOR GUIA', 40)}</RznSocRecep>
                <DirRecep>${xmlText(Encabezado.DirRecep || 'DIRECCION', 70)}</DirRecep>
                <CmnaRecep>${xmlText(Encabezado.CmnaRecep || 'COMUNA', 20)}</CmnaRecep>
            </Receptor>
            <Totales>
                <MntNeto>${Math.round(Encabezado.MntNeto || 0)}</MntNeto>
                ${Encabezado.MntExe ? `<MntExe>${Math.round(Encabezado.MntExe)}</MntExe>` : ''}
                <IVA>${Math.round(Encabezado.IVA || 0)}</IVA>
                <MntTotal>${Math.round(Encabezado.MntTotal)}</MntTotal>
            </Totales>
        </Encabezado>
        ${detallesXml}
        ${referenciasXml}
        ${tedXml || ''}
        <TmstFirma>${timestampChile()}</TmstFirma>
    </Documento>
</DTE>`.trim();
}
