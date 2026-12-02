import { MAIN_CATEGORIES, getMainCategory, getSubcategory, resolveCategoryGroup } from '../category-groups'

describe('category-groups', () => {
  it('tiene 9 categorías principales y slugs únicos', () => {
    expect(MAIN_CATEGORIES).toHaveLength(9)
    const slugs = MAIN_CATEGORIES.map(category => category.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('cada valor de categoría mapea de vuelta a su grupo y subcategoría', () => {
    for (const group of MAIN_CATEGORIES) {
      for (const subcategory of group.subcategories) {
        for (const value of subcategory.categoryValues) {
          const hit = resolveCategoryGroup(value)
          expect(hit).toEqual({
            groupSlug: group.slug,
            subcategorySlug: subcategory.slug,
          })
        }
      }
    }
  })

  it('resuelve categorías del catálogo real', () => {
    expect(resolveCategoryGroup('Vinos Seleccionados')).toEqual({
      groupSlug: 'bebidas-y-liquidos',
      subcategorySlug: 'vinos-y-licores',
    })
    expect(resolveCategoryGroup('Fiambrería Embutidos y Quesos')).toEqual({
      groupSlug: 'lacteos-fiambres-y-frescos',
      subcategorySlug: 'cecinas-embutidos',
    })
    expect(resolveCategoryGroup('Frutas y Verduras Congeladas')).toEqual({
      groupSlug: 'congelados',
      subcategorySlug: 'verduras-congeladas',
    })
    expect(resolveCategoryGroup('Detergentes y Suavizantes')).toEqual({
      groupSlug: 'limpieza-y-aseo-hogar',
      subcategorySlug: 'detergentes-y-suavizantes',
    })
  })

  it('expone helpers por slug', () => {
    expect(getMainCategory('bebidas-y-liquidos')?.name).toBe('Bebidas y Líquidos')
    expect(getSubcategory('bebidas-y-liquidos', 'vinos-y-licores')?.name).toBe('Vinos y licores')
    expect(getMainCategory('no-existe')).toBeUndefined()
  })
})
