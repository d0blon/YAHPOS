/**
 * Agrupación comercial del catálogo.
 *
 * Los productos guardan su categoría granular del catálogo maestro
 * ("Vinos Seleccionados", "Fiambrería Embutidos y Quesos", etc.). La barra de
 * navegación muestra 9 categorías principales; este módulo traduce cualquier
 * categoría granular a su grupo + subcategoría sin migrar la tabla products.
 *
 * Se usa en servidor (API) y cliente (CategoryHoverNav / categoría page), por eso no
 * debe importar nada de Supabase ni de Next.
 */

export interface Subcategory {
  name: string
  slug: string
  /** Valores exactos de products.category que pertenecen a esta subcategoría. */
  categoryValues: string[]
}

export interface MainCategory {
  name: string
  slug: string
  iconName: string
  color: string
  bg: string
  subcategories: Subcategory[]
}

export const MAIN_CATEGORIES: MainCategory[] = [
  {
    name: 'Abarrotes y Despensa',
    slug: 'abarrotes-y-despensa',
    iconName: 'Package',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    subcategories: [
      {
        name: 'Granos y pastas',
        slug: 'granos-y-pastas',
        categoryValues: ['Arroz, Legumbres y Semillas', 'Pastas Fideos y Salsas', 'Harinas Levaduras y Grasas', 'Despensa', 'Envasados'],
      },
      {
        name: 'Aceites y condimentos',
        slug: 'aceites-y-condimentos',
        categoryValues: ['Aceites', 'Aderezos y Condimentos', 'Azúcar y Endulzantes'],
      },
      {
        name: 'Conservas y enlatados',
        slug: 'conservas-y-enlatados',
        categoryValues: ['Conservas y Enlatados'],
      },
      {
        name: 'Desayuno (café, té, cereales)',
        slug: 'desayuno',
        categoryValues: ['Desayuno', 'Café y Sucedáneos', 'Té e Infusiones', 'Cereales y Saborizantes'],
      },
    ],
  },
  {
    name: 'Lácteos, Fiambres y Frescos',
    slug: 'lacteos-fiambres-y-frescos',
    iconName: 'Droplets',
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    subcategories: [
      {
        name: 'Leches y yogures',
        slug: 'leches-y-yogures',
        categoryValues: ['Lácteos', 'Leches Líquidas y Cremas', 'Leche en Polvo', 'Yoghurt y Postres', 'Bebidas Lácteas y Vegetales'],
      },
      {
        name: 'Quesos y mantequillas',
        slug: 'quesos-y-mantequillas',
        categoryValues: ['Quesos', 'Mantequillas y Margarinas'],
      },
      {
        name: 'Cecinas/embutidos',
        slug: 'cecinas-embutidos',
        categoryValues: ['Fiambrería Embutidos y Quesos', 'Fiambrería Y Embutidos'],
      },
      {
        name: 'Carnes y pescados',
        slug: 'carnes-y-pescados',
        categoryValues: ['Carnicería', 'Productos del Mar', 'Huevos'],
      },
      {
        name: 'Frutas y verduras',
        slug: 'frutas-y-verduras',
        categoryValues: [],
      },
    ],
  },
  {
    name: 'Panadería y Pastelería',
    slug: 'panaderia-y-pasteleria',
    iconName: 'Croissant',
    color: 'text-orange-600',
    bg: 'bg-orange-50',
    subcategories: [
      {
        name: 'Pan a granel/envasado',
        slug: 'pan-a-granel-envasado',
        categoryValues: ['Panadería y Pastelería'],
      },
      {
        name: 'Pasteles y tortas',
        slug: 'pasteles-y-tortas',
        categoryValues: ['Elaboración Propia'],
      },
      {
        name: 'Masas y repostería',
        slug: 'masas-y-reposteria',
        categoryValues: [],
      },
    ],
  },
  {
    name: 'Bebidas y Líquidos',
    slug: 'bebidas-y-liquidos',
    iconName: 'Wine',
    color: 'text-violet-600',
    bg: 'bg-violet-50',
    subcategories: [
      {
        name: 'Aguas y jugos',
        slug: 'aguas-y-jugos',
        categoryValues: ['Bebidas Jugos y Aguas', 'Agua sin Gas', 'Agua con Gas'],
      },
      {
        name: 'Gaseosas',
        slug: 'gaseosas',
        categoryValues: ['Bebidas'],
      },
      {
        name: 'Bebidas energéticas/isotónicas',
        slug: 'bebidas-energeticas-isotonicas',
        categoryValues: [],
      },
      {
        name: 'Cervezas',
        slug: 'cervezas',
        categoryValues: ['Cervezas'],
      },
      {
        name: 'Vinos y licores',
        slug: 'vinos-y-licores',
        categoryValues: ['Vinos Seleccionados', 'Licores y Destilados', 'Bebidas Alcohólicas', 'Espumantes y Cóctel'],
      },
    ],
  },
  {
    name: 'Snacks, Galletas y Confites',
    slug: 'snacks-galletas-y-confites',
    iconName: 'Candy',
    color: 'text-rose-600',
    bg: 'bg-rose-50',
    subcategories: [
      {
        name: 'Papas y salados',
        slug: 'papas-y-salados',
        categoryValues: ['Dulces y Snacks', 'Snacks y Frutos Secos'],
      },
      {
        name: 'Galletas dulces',
        slug: 'galletas-dulces',
        categoryValues: ['Galletas'],
      },
      {
        name: 'Chocolates y caramelos',
        slug: 'chocolates-y-caramelos',
        categoryValues: ['Chocolates', 'Dulces'],
      },
      {
        name: 'Helados',
        slug: 'helados',
        categoryValues: ['Helados'],
      },
    ],
  },
  {
    name: 'Congelados',
    slug: 'congelados',
    iconName: 'Snowflake',
    color: 'text-cyan-600',
    bg: 'bg-cyan-50',
    subcategories: [
      {
        name: 'Carnes y pollos',
        slug: 'carnes-y-pollos',
        categoryValues: ['Mundo Congelados', 'Hamburguesas y Nuggets'],
      },
      {
        name: 'Comidas preparadas',
        slug: 'comidas-preparadas',
        categoryValues: ['Comida Preparada', 'Platos Preparadas'],
      },
      {
        name: 'Papas prefritas',
        slug: 'papas-prefritas',
        categoryValues: [],
      },
      {
        name: 'Verduras congeladas',
        slug: 'verduras-congeladas',
        categoryValues: ['Frutas y Verduras Congeladas'],
      },
    ],
  },
  {
    name: 'Limpieza y Aseo Hogar',
    slug: 'limpieza-y-aseo-hogar',
    iconName: 'Sparkles',
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    subcategories: [
      {
        name: 'Detergentes y suavizantes',
        slug: 'detergentes-y-suavizantes',
        categoryValues: ['Detergentes y Suavizantes'],
      },
      {
        name: 'Desinfectantes y cloro',
        slug: 'desinfectantes-y-cloro',
        categoryValues: ['Limpieza y Aseo', 'Limpieza de Pisos', 'Limpieza de Muebles'],
      },
      {
        name: 'Papeles (higiénico, toalla)',
        slug: 'papeles',
        categoryValues: ['Papel Higiénico'],
      },
      {
        name: 'Utensilios de aseo',
        slug: 'utensilios-de-aseo',
        categoryValues: ['Accesorios de Aseo'],
      },
    ],
  },
  {
    name: 'Cuidado Personal',
    slug: 'cuidado-personal',
    iconName: 'Heart',
    color: 'text-pink-600',
    bg: 'bg-pink-50',
    subcategories: [
      {
        name: 'Higiene bucal',
        slug: 'higiene-bucal',
        categoryValues: [],
      },
      {
        name: 'Cabello y cuerpo',
        slug: 'cabello-y-cuerpo',
        categoryValues: ['Cuidado Personal', 'Cuidado de Mujer', 'Cuidado para Hombres', 'Shampoo y Acondicionador', 'Cuidado de la Piel', 'Jabones'],
      },
      {
        name: 'Desodorantes',
        slug: 'desodorantes',
        categoryValues: ['Aerosoles'],
      },
      {
        name: 'Pañales y cuidado bebé',
        slug: 'panales-y-cuidado-bebe',
        categoryValues: ['Cuidado Bebé', 'Mundo Bebé', 'Alimento para Bebé', 'Accesorios para Bebé', 'Adultos'],
      },
    ],
  },
  {
    name: 'Bazar, Hogar y Otros',
    slug: 'bazar-hogar-y-otros',
    iconName: 'Home',
    color: 'text-slate-600',
    bg: 'bg-slate-50',
    subcategories: [
      {
        name: 'Artículos de cocina/plásticos',
        slug: 'articulos-de-cocina-plasticos',
        categoryValues: ['Productos y Artículos Importados'],
      },
      {
        name: 'Librería básica',
        slug: 'libreria-basica',
        categoryValues: [],
      },
      {
        name: 'Pilas y ampolletas',
        slug: 'pilas-y-ampolletas',
        categoryValues: [],
      },
      {
        name: 'Ferretería y pinturas',
        slug: 'ferreteria-y-pinturas',
        categoryValues: ['Pinturas', 'Ferretería Pinturas y más'],
      },
      {
        name: 'Alimento de mascotas',
        slug: 'alimento-de-mascotas',
        categoryValues: ['Alimento de Mascotas', 'Mascotas'],
      },
      {
        name: 'Tabaquería',
        slug: 'tabaqueria',
        categoryValues: [],
      },
    ],
  },
]

export const MAIN_CATEGORY_BY_SLUG = new Map(MAIN_CATEGORIES.map(category => [category.slug, category]))

interface GroupHit {
  groupSlug: string
  subcategorySlug: string
}

const EXACT_CATEGORY_MAP = new Map<string, GroupHit>()

for (const group of MAIN_CATEGORIES) {
  for (const subcategory of group.subcategories) {
    for (const value of subcategory.categoryValues) {
      EXACT_CATEGORY_MAP.set(value.trim().toLowerCase(), {
        groupSlug: group.slug,
        subcategorySlug: subcategory.slug,
      })
    }
  }
}

function normalize(value: string): string {
  return value.trim().toLowerCase()
}

/**
 * Traduce una categoría granular del catálogo a su grupo/subcategoría.
 * Si aparece una categoría nueva que no está mapeada, cae a reglas por palabra
 * clave para que la barra no se rompa ni deje productos fuera de navegación.
 */
export function resolveCategoryGroup(rawCategory: string): GroupHit | null {
  const category = normalize(rawCategory)
  if (!category) return null

  const exact = EXACT_CATEGORY_MAP.get(category)
  if (exact) return exact

  const has = (...terms: string[]) => terms.some(term => category.includes(term))

  if (has('vino', 'licor', 'cerveza', 'cóctel', 'coctel', 'espumante', 'agua', 'jugo', 'bebida')) {
    if (has('cerveza')) return { groupSlug: 'bebidas-y-liquidos', subcategorySlug: 'cervezas' }
    if (has('vino', 'licor', 'cóctel', 'coctel', 'espumante')) return { groupSlug: 'bebidas-y-liquidos', subcategorySlug: 'vinos-y-licores' }
    if (has('agua', 'jugo')) return { groupSlug: 'bebidas-y-liquidos', subcategorySlug: 'aguas-y-jugos' }
    return { groupSlug: 'bebidas-y-liquidos', subcategorySlug: 'gaseosas' }
  }

  if (has('lácteo', 'lacteo', 'leche', 'yogur', 'queso', 'mantequilla', 'fiambre', 'embutido', 'carnicería', 'carniceria', 'pescado', 'marisco', 'huevo')) {
    if (has('queso', 'mantequilla')) return { groupSlug: 'lacteos-fiambres-y-frescos', subcategorySlug: 'quesos-y-mantequillas' }
    if (has('fiambre', 'embutido', 'carnicería', 'carniceria', 'pescado', 'marisco', 'huevo')) return { groupSlug: 'lacteos-fiambres-y-frescos', subcategorySlug: 'cecinas-embutidos' }
    return { groupSlug: 'lacteos-fiambres-y-frescos', subcategorySlug: 'leches-y-yogures' }
  }

  if (has('pan', 'pastel', 'reposter', 'torta')) {
    return { groupSlug: 'panaderia-y-pasteleria', subcategorySlug: 'pan-a-granel-envasado' }
  }

  if (has('congelado', 'helado', 'hamburguesa', 'nugget', 'pizza')) {
    if (has('helado')) return { groupSlug: 'snacks-galletas-y-confites', subcategorySlug: 'helados' }
    if (has('verdura')) return { groupSlug: 'congelados', subcategorySlug: 'verduras-congeladas' }
    return { groupSlug: 'congelados', subcategorySlug: 'carnes-y-pollos' }
  }

  if (has('limpieza', 'detergente', 'suavizante', 'desinfectante', 'cloro', 'aseo', 'papel higiénico', 'papel higienico', 'jabón', 'jabon')) {
    if (has('detergente', 'suavizante')) return { groupSlug: 'limpieza-y-aseo-hogar', subcategorySlug: 'detergentes-y-suavizantes' }
    if (has('papel')) return { groupSlug: 'limpieza-y-aseo-hogar', subcategorySlug: 'papeles' }
    if (has('accesorio')) return { groupSlug: 'limpieza-y-aseo-hogar', subcategorySlug: 'utensilios-de-aseo' }
    return { groupSlug: 'limpieza-y-aseo-hogar', subcategorySlug: 'desinfectantes-y-cloro' }
  }

  if (has('cuidado', 'shampoo', 'bebé', 'bebe', 'mujer', 'hombre', 'piel', 'desodorante', 'aerosol', 'adulto')) {
    if (has('bebé', 'bebe', 'adulto')) return { groupSlug: 'cuidado-personal', subcategorySlug: 'panales-y-cuidado-bebe' }
    if (has('aerosol', 'desodorante')) return { groupSlug: 'cuidado-personal', subcategorySlug: 'desodorantes' }
    return { groupSlug: 'cuidado-personal', subcategorySlug: 'cabello-y-cuerpo' }
  }

  if (has('snack', 'dulce', 'galleta', 'chocolate', 'caramelo')) {
    if (has('galleta')) return { groupSlug: 'snacks-galletas-y-confites', subcategorySlug: 'galletas-dulces' }
    if (has('chocolate', 'caramelo')) return { groupSlug: 'snacks-galletas-y-confites', subcategorySlug: 'chocolates-y-caramelos' }
    return { groupSlug: 'snacks-galletas-y-confites', subcategorySlug: 'papas-y-salados' }
  }

  if (has('mascota', 'pintura', 'ferretería', 'ferreteria', 'importado', 'envasado')) {
    if (has('mascota')) return { groupSlug: 'bazar-hogar-y-otros', subcategorySlug: 'alimento-de-mascotas' }
    if (has('pintura', 'ferretería', 'ferreteria')) return { groupSlug: 'bazar-hogar-y-otros', subcategorySlug: 'ferreteria-y-pinturas' }
    return { groupSlug: 'bazar-hogar-y-otros', subcategorySlug: 'articulos-de-cocina-plasticos' }
  }

  return { groupSlug: 'abarrotes-y-despensa', subcategorySlug: 'granos-y-pastas' }
}

export function getMainCategory(slug: string): MainCategory | undefined {
  return MAIN_CATEGORY_BY_SLUG.get(slug)
}

export function getSubcategory(groupSlug: string, subcategorySlug: string): Subcategory | undefined {
  return getMainCategory(groupSlug)?.subcategories.find(subcategory => subcategory.slug === subcategorySlug)
}
