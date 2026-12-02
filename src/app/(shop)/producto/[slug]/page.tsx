import { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getProductBySlug, getProducts } from '@/lib/api'
import ProductDetails from '@/components/shop/ProductDetails'

interface ProductPageProps {
  params: Promise<{
    slug: string
  }>
}

/**
 * Origin de la request actual.
 *
 * `/api/products` resuelve el tenant por Host (RPC `get_store_by_domain`), así que
 * un Server Component no puede apoyarse en NEXT_PUBLIC_ROOT_ORIGIN: con el host
 * raíz la API responde "Tienda no encontrada" y el producto se ve como inexistente.
 */
async function getRequestOrigin(): Promise<string | undefined> {
  const h = await headers()
  const host = h.get('x-forwarded-host')?.split(',')[0].trim() || h.get('host')
  if (!host) return undefined

  const forwardedProto = h.get('x-forwarded-proto')?.split(',')[0].trim()
  const proto = forwardedProto || (process.env.NODE_ENV === 'production' ? 'https' : 'http')

  return `${proto}://${host}`
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { slug } = await params
  const origin = await getRequestOrigin()
  const product = await getProductBySlug(slug, origin)
  
  if (!product) {
    return {
      title: 'Producto No Encontrado | YAHPOS!',
    }
  }

  return {
    title: `${product.name} | YAHPOS!`,
    description: product.description || `Compra ${product.name} al mejor precio en YAHPOS!.`,
    openGraph: {
      title: product.name,
      description: product.description || '',
      images: [product.image].filter(Boolean),
    },
  }
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params
  const origin = await getRequestOrigin()
  
  // 1. Validar producto contra DB (Server-side, con el host de la tienda)
  const product = await getProductBySlug(slug, origin)
  
  if (!product) {
    // Redirigir a home si no existe, como pidió el usuario
    redirect('/')
  }

  // 2. Obtener productos relacionados (mismo host: mismo tenant)
  const allProducts = await getProducts(undefined, undefined, undefined, origin)
  const relatedProducts = allProducts
    .filter(p => {
       const pCat = p.categorySlug
       const fCat = product.categorySlug
       return pCat === fCat && p.id !== product.id
    })
    .slice(0, 4)

  return (
    <ProductDetails 
      product={product} 
      relatedProducts={relatedProducts} 
    />
  )
}
