import { describe, expect, it } from 'vitest'
import { NumericReview } from '../../resources/js/arabic/NumericReview'

describe('NumericReview', () => {
    it('requires review for Western and Arabic-Indic digits', () => {
        expect(NumericReview.analyze('تم تحديث الطلب رقم 12345').reasons).toContain('digits')
        expect(NumericReview.requiresReview('تم تحديث العقد رقم ١٢٣٤٥')).toBe(true)
    })

    it('detects dates and times without converting text', () => {
        const result = NumericReview.analyze('موعد الاجتماع 2026-12-27 الساعة 12:30')
        expect(result.requiresReview).toBe(true)
        expect(result.hasDate).toBe(true)
    })

    it('detects nearby currencies and Arabic or English number words', () => {
        expect(NumericReview.analyze('قيمة العقد مئة وخمسون ألف ريال سعودي').hasAmount).toBe(true)
        expect(NumericReview.analyze('the first phase needs two approvals').hasNumberWords).toBe(true)
        expect(NumericReview.analyze('المشروع يتقدم بصورة ممتازة').requiresReview).toBe(false)
    })

    it('does not flag currency names without a numeric signal', () => {
        expect(NumericReview.analyze('الريال اسم العملة').requiresReview).toBe(false)
        expect(NumericReview.analyze('someone reviewed the file').requiresReview).toBe(false)
    })

    it('checks raw and processed text so post-processors cannot hide numbers', () => {
        const result = NumericReview.analyze('العقد رقم ١٢٣٤٥', 'العقد رقم')
        expect(result.requiresReview).toBe(true)
        expect(NumericReview.analyze('تمت المراجعة', 'تمت المراجعة رقم 42').hasDigits).toBe(true)
    })
})

it.each([
    'المبلغ خَمْسُون ريالًا',
    'قيمة العملية ميتين ريال',
    'يرجى سداد خمسمية ريال',
    'باقي وعشرين يوم',
    'ريالين فقط',
    'وقت التسليم ١٦:٣٠',
    'Please approve twenty SAR',
    'The total is fifteen dollars',
])('flags common spoken forms without guessing a value: %s', (text) => {
    expect(NumericReview.requiresReview(text)).toBe(true)
})

it('detects explicit amount context even when recognition lost the number', () => {
    expect(NumericReview.analyze('المبلغ المستحق ريال سعودي').hasAmount).toBe(true)
    expect(NumericReview.analyze('الريال عملة محلية').requiresReview).toBe(false)
})

describe('Arabic and Gulf context guards', () => {
    it.each([
        'تم تسجيل رقم الهوية',
        'أرسل رقم الجوال من فضلك',
        'يرجى إدخال رمز التحقق',
        'راجع رقم الطلب قبل الإرسال',
        'احتفظ برقم الحساب البنكي',
        'أدخل الرقم الضريبي في النموذج',
        'اكتب رقم الترخيص هنا',
    ])('asks for review when a strong identifier cue lost its value: %s', (text) => {
        const result = NumericReview.analyze(text)

        expect(result.requiresReview).toBe(true)
        expect(result.reasons).toContain('identifier')
        expect(result.hasIdentifier).toBe(true)
    })

    it.each([
        'رقم قياسي جديد للمشروع',
        'هذا الرقم مهم في المعادلة',
        'الهاتف يعمل بصورة ممتازة',
        'تم تفعيل الحساب بنجاح',
        'رمز المشروع محفوظ في النظام',
    ])('does not treat ordinary wording as an omitted identifier: %s', (text) => {
        expect(NumericReview.analyze(text).hasIdentifier).toBe(false)
        expect(NumericReview.requiresReview(text)).toBe(false)
    })

    it.each([
        'قيمة العقد مية وخمسين ألف ريال سعودي',
        'تم دفع ثلاثمية ريال',
        'الدفعة اثنعشر ألف ريال',
        'الموعد بعد ثمانطعش يوم',
        'الكمية سبع مية وخمسين',
    ])('recognizes Gulf spoken number forms for review: %s', (text) => {
        expect(NumericReview.analyze(text).hasNumberWords).toBe(true)
        expect(NumericReview.requiresReview(text)).toBe(true)
    })

    it.each([
        'قيمة العقد غير متاحة بعد',
        'الإجمالي النهائي لم يظهر',
        'سعر البيع لم يحدد',
        'تكلفة الشحنة قيد المراجعة',
    ])('keeps a strong amount cue reviewable when its value was lost: %s', (text) => {
        expect(NumericReview.analyze(text).hasAmount).toBe(true)
        expect(NumericReview.requiresReview(text)).toBe(true)
    })

    it.each(['قيمة العمل ممتازة', 'السعر مناسب للجميع', 'الإجمالي جيد', 'تكلفة الوقت منخفضة'])(
        'does not infer an amount from a weak context alone: %s',
        (text) => {
            expect(NumericReview.analyze(text).hasAmount).toBe(false)
            expect(NumericReview.requiresReview(text)).toBe(false)
        },
    )
})

it.each(['العقد رقم.', 'كود الدخول', 'أحد عشر', 'عندنا سبعتعش', 'الطلب رقم'])(
    'requires review of %s',
    (text) => {
        expect(NumericReview.requiresReview(text)).toBe(true)
    },
)

it.each(['رقم الموبايل', 'رقم التلفون', 'رقم التليفون', 'رقم الحوالة', 'رقم الآيبان', 'رقم المعاملة'])(
    'requires review when a phone or payment identifier is missing after %s',
    (text) => expect(NumericReview.analyze(text).hasIdentifier).toBe(true),
)

it.each(['المبلغ بالجنيه السوداني', 'قيمة الحوالة', 'مبلغ التحويل', 'المبلغ بالريال القطري'])(
    'flags an amount cue even if no digits were recognized in %s',
    (text) => expect(NumericReview.analyze(text).hasAmount).toBe(true),
)

it.each(['الجنيه السوداني عملة', 'الموبايل مغلق', 'هذه حوالة بنكية', 'تمت المعاملة'])(
    'does not flag ordinary phrases such as %s',
    (text) => expect(NumericReview.requiresReview(text)).toBe(false),
)

it('requests review for a colloquial fraction without assigning it a value', () => {
    expect(NumericReview.requiresReview('تلتين جنيه')).toBe(true)
})
