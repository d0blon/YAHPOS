import type { ReactNode } from 'react'

type LegalTableProps = {
  /** Encabezados de columna, en orden. */
  head: string[]
  /**
   * Filas de la tabla. La primera celda se usa como título en la vista
   * mobile, así que debe poder leerse sola (nombre de la cookie, del dato,
   * del proveedor…).
   */
  rows: ReactNode[][]
  /** Nombre accesible de la tabla (se renderiza como caption sr-only). */
  label?: string
}

/**
 * Tabla de las páginas legales.
 *
 * Desktop/tablet: `<table>` real, con scroll horizontal si no entra.
 * Mobile: una tarjeta por fila con el rótulo de cada columna, para que el
 * inventario de cookies y las tablas de plazos sigan siendo legibles sin
 * hacer zoom ni scrollear de lado.
 */
export function LegalTable({ head, rows, label }: LegalTableProps) {
  return (
    <div className="space-y-3">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          {label !== undefined && <caption className="sr-only">{label}</caption>}
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-800">
              {head.map((cell) => (
                <th
                  key={cell}
                  scope="col"
                  className="p-3 align-bottom text-[10px] font-black uppercase tracking-widest text-gray-400"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-gray-100 align-top last:border-0 dark:border-gray-800/60"
              >
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="p-3 leading-relaxed text-gray-600 dark:text-gray-400">
                    {cellIndex === 0 ? (
                      <span className="font-bold text-gray-900 dark:text-gray-200">{cell}</span>
                    ) : (
                      cell
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {rows.map((row, rowIndex) => (
          <li
            key={rowIndex}
            className="rounded-2xl border border-gray-200 p-4 dark:border-gray-800"
          >
            <p className="mb-3 text-sm font-black text-gray-900 dark:text-gray-100">{row[0]}</p>
            <dl className="space-y-1">
              {head.slice(1).map((column, columnIndex) => (
                <div
                  key={column}
                  className="sm:grid sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-2"
                >
                  <dt className="pt-0.5 text-[10px] font-black uppercase tracking-widest text-gray-400">
                    {column}
                  </dt>
                  <dd className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                    {row[columnIndex + 1]}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  )
}
