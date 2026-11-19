import type { ApiList, Shop } from './types';

/**
 * Sample shops for the screens that are not connected yet (11-Tracking shows the active mock order's shops).
 * 06-Shops / 07-ShopOrder use GET /api/v1/shops — see src/api/catalog.ts.
 */
export const shopsResponse: ApiList<Shop> = {
  total: 8,
  data: [
    { id: 1, name: 'مشويات أبو علي', categoryId: 'grill', street: 'ش. الجمهورية', open: true, hours: 'مفتوح لحد ١٢ بالليل', orderHint: 'مثلاً: نص كيلو كفتة ورُبع فراخ مشوية وعيش' },
    { id: 2, name: 'صيدلية الشفاء', categoryId: 'pharmacy', street: 'ش. النصر', open: true, hours: 'مفتوح ٢٤ ساعة', orderHint: 'مثلاً: علبة بنادول وشريط فيتامين سي' },
    { id: 3, name: 'سوبر ماركت الأمانة', categoryId: 'market', street: 'ش. الجمهورية', open: true, hours: 'مفتوح لحد ٢ بالليل', orderHint: 'مثلاً: ٢ لبن، كيس سكر، وزيت عباد الشمس' },
    { id: 4, name: 'فكهاني الحاج سيد', categoryId: 'veggies', street: 'ش. المدارس', open: true, hours: 'مفتوح لحد ١١ بالليل', orderHint: 'مثلاً: كيلو طماطم وكيلو موز' },
    { id: 5, name: 'أسماك البحر', categoryId: 'fish', street: 'ش. النصر', open: false, hours: 'بيفتح الساعة ١ الضهر', orderHint: 'مثلاً: كيلو بلطي وسلطة طحينة' },
    { id: 6, name: 'جزارة الإخلاص', categoryId: 'butcher', street: 'ش. المدارس', open: true, hours: 'مفتوح لحد ١٠ بالليل', orderHint: 'مثلاً: كيلو لحمة مفرومة' },
    { id: 7, name: 'ملابس النور', categoryId: 'clothes', street: 'ش. الجمهورية', open: false, hours: 'بيفتح الساعة ١١ الصبح', orderHint: 'مثلاً: تيشيرت قطن مقاس L' },
    { id: 8, name: 'مخبز العيلة', categoryId: 'bakery', street: 'ش. المدارس', open: true, hours: 'مفتوح لحد ٩ بالليل', orderHint: 'مثلاً: ١٠ أرغفة عيش بلدي' },
  ],
};

export const shopById = (id: number) => shopsResponse.data.find((s) => s.id === id);

