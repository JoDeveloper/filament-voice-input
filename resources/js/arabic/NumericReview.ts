import { isSpokenNumberWord } from './SpokenNumbers'

export type NumericReviewReason = 'digits' | 'date' | 'amount' | 'number-word' | 'identifier'

export interface NumericReviewResult {
    readonly requiresReview: boolean
    readonly reasons: readonly NumericReviewReason[]
    readonly hasDigits: boolean
    readonly hasDate: boolean
    readonly hasAmount: boolean
    readonly hasNumberWords: boolean
    readonly hasIdentifier: boolean
}

const DIGITS = '[0-9٠-٩۰-۹]'
const DIGIT = new RegExp(DIGITS, 'u')
const DATE = new RegExp(
    `(?:${DIGITS}{1,4}\\s*[-/.]\\s*${DIGITS}{1,2}\\s*[-/.]\\s*${DIGITS}{1,4}|${DIGITS}{1,2}\\s+(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|محرم|صفر|ربيع|جمادى|رجب|شعبان|رمضان|شوال|ذو القعدة|ذو الحجة)|(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|محرم|صفر|ربيع|جمادى|رجب|شعبان|رمضان|شوال|ذو القعدة|ذو الحجة)\\s+${DIGITS}{1,2})`,
    'iu',
)

// This lookup only decides whether to ask for review. It never rewrites a value.
const NUMBER_WORDS = new Set(
    `مئات تلتين ثلثين ريالين ريالان درهمين دينارين الأول الاول الثاني الثالث الرابع الخامس
     first second third fourth fifth zero one two three four five six seven eight nine ten
     eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen
     twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion`.split(/\s+/u),
)

function spokenNumber(word: string): boolean {
    const bare = word.startsWith('و') ? word.slice(1) : word
    return NUMBER_WORDS.has(bare) || isSpokenNumberWord(word)
}

const CURRENCY =
    /(?:ر\.?\s*س|ريال(?:ات)?(?:\s+سعودي(?:ة)?)?|sar|دولار(?:ات)?|usd|يورو|eur|درهم(?:ات)?|د\.إ|aed|دينار(?:ات)?|جنيه(?:ات)?|ريال عماني|omr|€|\$|£|¥)/iu
const AMOUNT_CONTEXT = /(?:المبلغ|مبلغ|المستحق|فاتورة|الإجمالي|السعر|amount|total|price|invoice)/iu
const STRONG_AMOUNT_CONTEXT =
    /(?:المبلغ\s+(?:المستحق|المطلوب|الإجمالي|النهائي)|مبلغ\s+(?:التحويل|الحوالة)|قيمة\s+(?:الحوالة|العقد|الفاتورة|الطلب|المشتريات|الرسوم|المشروع|الصفقة|المعاملة|الاشتراك|الدفعة)|إجمالي\s+(?:الفاتورة|العقد|الطلب|الرسوم|المبلغ|المستحقات)|الإجمالي\s+(?:النهائي|المستحق)|مجموع\s+(?:الفاتورة|الطلب|الرسوم|المبلغ)|سعر\s+(?:البيع|الشراء|الطلب|المنتج|الاشتراك)|الرسوم\s+المستحقة|تكلفة\s+(?:العقد|الطلب|الشحنة|المشروع|الاشتراك))/iu

// These cues describe a value that the recognizer must have heard. A bare
// "رقم" or "الهاتف" is intentionally excluded to avoid flagging ordinary prose.
const IDENTIFIER_CONTEXT =
    /(?<![\p{L}\p{N}_])(?:[وفب]?(?:رقم\s+(?:(?:ال)?(?:هوية|إقامة|اقامة|جواز|ملف|طلب|عقد|فاتورة|مرجع|حساب|عميل|شحنة|تذكرة|بلاغ|بطاقة|هاتف|جوال|موبايل|تلفون|تليفون|حوالة|معاملة|آيبان|أيبان|ايبان|واتساب|تحقق|دخول|عضوية|منشأة|سجل|ضريبة|ترخيص|رخصة|تأشيرة|تاشيرة|حدود|مبنى|قطعة|تواصل)(?:\s+(?:(?:ال)?وطني|(?:ال)?وطنية|(?:ال)?مدني|(?:ال)?مدنية|(?:ال)?موحد|(?:ال)?مرجعي|(?:ال)?سري|(?:ال)?تعريفي|(?:ال)?بنكي|(?:ال)?إلكتروني|(?:ال)?الكتروني|تجاري))?|(?:الوطني|الوطنية|المدني|المدنية|الموحد|المرجعي|السري|التعريفي|الضريبي|التجاري|الوظيفي|الأكاديمي|الاكاديمي))|الرقم\s+(?:الوطني|الوطنية|المدني|المدنية|الموحد|المرجعي|السري|التعريفي|الضريبي|التجاري|الوظيفي|الأكاديمي|الاكاديمي))|(?:رمز|كود)\s+(?:التحقق|تحقق|الدخول|دخول|التفعيل|تفعيل|الأمان|الامان|أمان|الرسالة|رسالة|العميل|عميل)|(?:معرّف|معرف)\s+(?:الطلب|الحساب|العميل|المعاملة)|(?:OTP|one[- ]time\s+password))(?![\p{L}\p{N}_])/iu

export class NumericReview {
    static analyze(raw: string, processed = raw): NumericReviewResult {
        const combined = (raw === processed ? raw : `${raw}\n${processed}`)
            .normalize('NFC')
            .replace(/[\p{M}ـ]/gu, '')
            .toLowerCase()
        const hasDigits = DIGIT.test(combined)
        const hasDate = DATE.test(combined)
        const hasNumberWords = (combined.match(/\p{L}+/gu) ?? []).some(spokenNumber)
        const hasIdentifier =
            IDENTIFIER_CONTEXT.test(combined) ||
            /(?:^|\s)(?:الطلب|العقد|الملف|المعاملة|البلاغ|المرجع|الفاتورة)\s+رقم\s*[.،؟!]*\s*$/mu.test(
                combined,
            )
        const hasAmount =
            (CURRENCY.test(combined) && (hasDigits || hasNumberWords || AMOUNT_CONTEXT.test(combined))) ||
            STRONG_AMOUNT_CONTEXT.test(combined)
        const reasons: NumericReviewReason[] = []
        if (hasDigits) reasons.push('digits')
        if (hasDate) reasons.push('date')
        if (hasAmount) reasons.push('amount')
        if (hasNumberWords) reasons.push('number-word')
        if (hasIdentifier) reasons.push('identifier')

        return {
            requiresReview: reasons.length > 0,
            reasons,
            hasDigits,
            hasDate,
            hasAmount,
            hasNumberWords,
            hasIdentifier,
        }
    }

    static requiresReview(raw: string, processed = raw): boolean {
        return NumericReview.analyze(raw, processed).requiresReview
    }
}

export default NumericReview
