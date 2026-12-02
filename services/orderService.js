import fetch from 'node-fetch';
import MessengerOrder from '../models/MessengerOrder.js';
import OrderWebhookConfig from '../models/OrderWebhookConfig.js';
import MessengerConversation from '../models/MessengerConversation.js';

// جدول المحافظات الرسمي المطابق لمتجر Dejastore على أوردر سيف (24 محافظة يشملها الشحن)
export const DEFAULT_ORDERSAIF_GOVERNORATES = [
    { id: 1518, name: 'القاهرة', price: 60 },
    { id: 1519, name: 'الجيزة', price: 60 },
    { id: 1520, name: 'الإسكندرية', price: 60 },
    { id: 1521, name: 'البحيرة', price: 60 },
    { id: 1522, name: 'الغربية', price: 60 },
    { id: 1523, name: 'كفر الشيخ', price: 60 },
    { id: 1524, name: 'المنوفية', price: 60 },
    { id: 1525, name: 'القليوبية', price: 60 },
    { id: 1526, name: 'الشرقية', price: 60 },
    { id: 1527, name: 'دمياط', price: 60 },
    { id: 1528, name: 'بورسعيد', price: 60 },
    { id: 1529, name: 'الإسماعيلية', price: 60 },
    { id: 1530, name: 'السويس', price: 60 },
    { id: 1531, name: 'مطروح', price: 110 },
    { id: 1532, name: 'الدقهلية', price: 60 },
    { id: 1533, name: 'المنيا', price: 75 },
    { id: 1534, name: 'بني سويف', price: 75 },
    { id: 1535, name: 'الفيوم', price: 75 },
    { id: 1536, name: 'أسيوط', price: 75 },
    { id: 1537, name: 'سوهاج', price: 75 },
    { id: 1538, name: 'قنا', price: 75 },
    { id: 1539, name: 'الأقصر', price: 75 },
    { id: 1540, name: 'أسوان', price: 75 },
    { id: 1541, name: 'البحر الأحمر', price: 110 }
];

const govCache = {
    list: [...DEFAULT_ORDERSAIF_GOVERNORATES],
    fetchedAt: 0,
    url: ''
};

export function normalizeArabicName(text) {
    if (!text) return '';
    return String(text)
        .trim()
        .toLowerCase()
        .replace(/^محافظة\s+/i, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ');
}

export function normalizeEgyptianPhone(phone) {
    if (!phone) return '';
    const western = String(phone).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    let digits = western.replace(/[^\d]/g, '');
    if (digits.startsWith('00201')) digits = '0' + digits.slice(4);
    else if (digits.startsWith('201')) digits = '0' + digits.slice(2);
    return digits;
}

export function parseJsonArraySafe(raw) {
    if (Array.isArray(raw)) return raw;
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
        return String(raw).split(',').map(s => s.trim()).filter(Boolean);
    }
}

export async function getGovernoratesList(lookupUrl = null, forceRefresh = false) {
    const url = lookupUrl || 'https://dejastore.ordersaif.com/public-api/shipping-governorates';
    const sixHours = 6 * 60 * 60 * 1000;
    if (!forceRefresh && govCache.url === url && Date.now() - govCache.fetchedAt < sixHours && govCache.list.length > 0) {
        return govCache.list;
    }
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(url, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'BirdAdsBot/1.0' },
            signal: ctrl.signal
        });
        clearTimeout(timer);
        if (res.ok) {
            const json = await res.json();
            const rows = Array.isArray(json?.data) ? json.data : (Array.isArray(json) ? json : []);
            const activeRows = rows.filter(g => g.is_active !== false);
            if (activeRows.length > 0) {
                govCache.list = activeRows.map(g => ({
                    id: Number(g.id),
                    name: g.name,
                    price: Number(g.price ?? g.shipping_cost ?? 0)
                }));
                govCache.fetchedAt = Date.now();
                govCache.url = url;
                return govCache.list;
            }
        }
    } catch (err) {
        console.warn('[OrderService] Failed refreshing governorates list, using built-in cache:', err.message);
    }
    return govCache.list.length > 0 ? govCache.list : DEFAULT_ORDERSAIF_GOVERNORATES;
}

export async function resolveGovernorateId(govName, lookupUrl = null) {
    if (!govName) return null;
    const normTarget = normalizeArabicName(govName);
    const list = await getGovernoratesList(lookupUrl);

    // مطابقة مباشرة بعد التطبيع
    let found = list.find(g => normalizeArabicName(g.name) === normTarget);
    if (found) return found.id;

    // مطابقة جزئية أو مع إزالة "ال" التعريف
    const stripAl = s => s.replace(/\bال/g, '');
    found = list.find(g => {
        const n = normalizeArabicName(g.name);
        return n.includes(normTarget) || normTarget.includes(n) || stripAl(n) === stripAl(normTarget);
    });
    return found ? found.id : null;
}

export async function getOrCreateWebhookConfig(userId) {
    const [config] = await OrderWebhookConfig.findOrCreate({
        where: { UserId: userId },
        defaults: { UserId: userId }
    });
    return config;
}

function formatCodeVariantLabel(code) {
    const clean = String(code ?? '').trim();
    if (!clean) return 'غير محدد';
    if (/^كود/i.test(clean)) return clean;
    const num = Number(clean);
    return Number.isFinite(num) && /^\d+$/.test(clean) ? `كود ${num}` : `كود ${clean}`;
}

export async function buildOrderPayload(orderObj, config, opts = {}) {
    const phones = parseJsonArraySafe(orderObj.phones).map(normalizeEgyptianPhone).filter(Boolean);
    const codes = parseJsonArraySafe(orderObj.codes).map(c => String(c).trim()).filter(Boolean);
    const qty = Math.max(1, Number(orderObj.quantity) || codes.length || 1);
    const govId = await resolveGovernorateId(orderObj.governorate, config?.governorateLookupUrl) || null;
    const productsPrice = Number(orderObj.productsPrice) || 0;
    const shippingPrice = Number(orderObj.shippingPrice) || 0;
    const totalPrice = Number(orderObj.totalPrice) || (productsPrice + shippingPrice);

    let rawData = null;
    if (orderObj.rawOrderData) {
        try {
            rawData = typeof orderObj.rawOrderData === 'string' ? JSON.parse(orderObj.rawOrderData) : orderObj.rawOrderData;
        } catch {
            rawData = null;
        }
    }

    if ((config?.payloadFormat || 'ordersaif') === 'standard') {
        return {
            source: 'messenger_bot',
            bot_order_id: orderObj.id || null,
            page_id: orderObj.pageId || null,
            page_name: orderObj.pageName || null,
            sender_id: orderObj.senderId || null,
            account_name: orderObj.accountName || null,
            customer_name: orderObj.customerName,
            phones,
            governorate: orderObj.governorate || null,
            governorate_id: govId,
            address: orderObj.address || '',
            quantity: qty,
            codes,
            products_price: productsPrice,
            shipping_price: shippingPrice,
            total_price: totalPrice,
            status: orderObj.status || 'new',
            raw_order_data: rawData,
            created_at: orderObj.createdAt || new Date().toISOString()
        };
    }

    // تنسيق OrderSaif API v1 المطابق لـ POST /api/v1/webhooks/orders في Dejastore
    const baseName = config?.defaultProductName || 'طباقية كابتشينو 3*1';
    const itemName = qty > 1 ? `${baseName} (${qty} قطع)` : baseName;
    const unitPrice = Number((productsPrice / qty).toFixed(2));
    const piecesSelections = [];
    for (let i = 0; i < qty; i++) {
        const codeVal = codes[i] || codes[codes.length - 1] || '';
        piecesSelections.push({
            size: null,
            color: null,
            options: { 'الكود': formatCodeVariantLabel(codeVal) }
        });
    }

    const combinedCodeOption = piecesSelections.length > 1
        ? piecesSelections.map((p, idx) => `ق${idx + 1}: ${p.options['الكود']}`).join(' | ')
        : (piecesSelections[0]?.options['الكود'] || null);

    const noteParts = [
        orderObj.pageName ? `صفحة: ${orderObj.pageName}` : null,
        orderObj.accountName ? `حساب فيسبوك: ${orderObj.accountName}` : null,
        phones[1] ? `موبايل احتياطي: ${phones[1]}` : null,
        orderObj.notes || null
    ].filter(Boolean);

    return {
        source: 'messenger_bot',
        bot_order_id: orderObj.id || null,
        external_order_id: opts.isTest
            ? `test_bot_${Date.now()}`
            : (orderObj.id ? `messenger_bot_${orderObj.id}` : `messenger_bot_${Date.now()}`),
        page_id: orderObj.pageId || null,
        page_name: orderObj.pageName || null,
        fb_account_name: orderObj.accountName || null,
        sender_id: orderObj.senderId || null,
        customer_name: orderObj.customerName,
        customer_phone: phones[0] || '',
        secondary_phone: phones[1] || null,
        phones,
        ...(govId ? { governorate_id: govId } : {}),
        governorate: orderObj.governorate || null,
        customer_address: orderObj.address || '',
        payment_method: 'cod',
        shipping_cost: shippingPrice,
        use_store_price: false,
        notes: noteParts.join(' | ') || null,
        quantity: qty,
        codes,
        products_price: productsPrice,
        shipping_price: shippingPrice,
        total_price: totalPrice,
        items: [
            {
                product_id: Number(config?.defaultProductId) || 733,
                name: itemName,
                price: unitPrice,
                qty,
                selectedSize: null,
                selectedColor: null,
                options: combinedCodeOption ? { 'الكود': combinedCodeOption } : null,
                piecesSelections
            }
        ]
    };
}

export async function sendWebhookHttpRequest(payload, config) {
    const url = (config?.webhookUrl || '').trim();
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
        return {
            ok: false,
            httpCode: 0,
            durationMs: 0,
            responseText: '',
            parsedResponse: null,
            error: 'رابط الويب هوك غير صالح أو غير مكتوب (يجب أن يبدأ بـ http:// أو https://)'
        };
    }

    const method = (config?.httpMethod || 'POST').toUpperCase() === 'PUT' ? 'PUT' : 'POST';
    const headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'BirdAds-MessengerBot/1.0'
    };

    const authHeaderName = (config?.authHeaderName || '').trim();
    const authHeaderValue = (config?.authHeaderValue || '').trim();
    if (authHeaderName && authHeaderValue) {
        headers[authHeaderName] = authHeaderValue;
    }

    const startedAt = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);

    try {
        const res = await fetch(url, {
            method,
            headers,
            body: JSON.stringify(payload),
            signal: ctrl.signal
        });
        clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
        const responseText = await res.text();
        let parsedResponse = null;
        try {
            parsedResponse = JSON.parse(responseText);
        } catch {
            parsedResponse = null;
        }

        const explicitFail = parsedResponse && parsedResponse.success === false;
        const ok = res.ok && !explicitFail;

        return {
            ok,
            httpCode: res.status,
            durationMs,
            responseText: responseText.substring(0, 4000),
            parsedResponse,
            error: ok ? null : (parsedResponse?.message || parsedResponse?.error || `HTTP ${res.status}`)
        };
    } catch (err) {
        clearTimeout(timer);
        return {
            ok: false,
            httpCode: 0,
            durationMs: Date.now() - startedAt,
            responseText: '',
            parsedResponse: null,
            error: err.name === 'AbortError' ? 'انتهت مهلة الاتصال بالويب هوك (15 ثانية)' : err.message
        };
    }
}

export async function dispatchOrderWebhook(orderOrId, userId, overrideConfig = null) {
    const order = typeof orderOrId === 'object' && orderOrId?.id
        ? orderOrId
        : await MessengerOrder.findOne({ where: { id: orderOrId, UserId: userId } });

    if (!order) {
        throw new Error('الأوردر غير موجود');
    }

    const config = overrideConfig || await getOrCreateWebhookConfig(userId);
    if (!config?.webhookUrl?.trim()) {
        await order.update({ webhookStatus: 'not_configured' });
        return { ok: false, skipped: true, reason: 'لم يتم إدخال رابط الويب هوك بعد' };
    }

    const payload = await buildOrderPayload(order, config);
    const result = await sendWebhookHttpRequest(payload, config);

    const extId = result.parsedResponse?.data?.id
        ?? result.parsedResponse?.order_id
        ?? result.parsedResponse?.id
        ?? null;
    const extRef = result.parsedResponse?.data?.reference_number
        ?? result.parsedResponse?.reference_number
        ?? result.parsedResponse?.reference
        ?? null;

    await order.update({
        webhookStatus: result.ok ? 'sent' : 'failed',
        webhookAttempts: (order.webhookAttempts || 0) + 1,
        webhookHttpCode: result.httpCode || null,
        webhookResponse: result.responseText || result.error || null,
        externalOrderId: extId !== null ? String(extId) : order.externalOrderId,
        externalReference: extRef !== null ? String(extRef) : order.externalReference,
        webhookSentAt: result.ok ? new Date() : order.webhookSentAt
    });

    return {
        ...result,
        sentPayload: payload,
        order: await order.reload()
    };
}

export async function testOrderWebhook(userId, testOrderInput = {}, overrideConfig = null) {
    const savedConfig = await getOrCreateWebhookConfig(userId);
    const effectiveConfig = overrideConfig ? { ...savedConfig.toJSON(), ...overrideConfig } : savedConfig.toJSON();

    let payload;
    let fakeOrRealOrder;

    if (testOrderInput.orderId) {
        const realOrder = await MessengerOrder.findOne({ where: { id: testOrderInput.orderId, UserId: userId } });
        if (!realOrder) throw new Error('الأوردر المختار غير موجود');
        fakeOrRealOrder = realOrder;
    } else {
        const phones = Array.isArray(testOrderInput.phones)
            ? testOrderInput.phones
            : parseJsonArraySafe(testOrderInput.phone || testOrderInput.phones || '01012345678');
        const codes = Array.isArray(testOrderInput.codes)
            ? testOrderInput.codes
            : parseJsonArraySafe(testOrderInput.codes || '51, 85');
        const qty = Number(testOrderInput.quantity) || codes.length || 2;
        const productsPrice = Number(testOrderInput.productsPrice ?? 380);
        const shippingPrice = Number(testOrderInput.shippingPrice ?? 60);

        fakeOrRealOrder = {
            id: 0,
            pageId: testOrderInput.pageId || '1441196149085270',
            pageName: testOrderInput.pageName || 'Deja hegab',
            senderId: 'test_sender',
            accountName: testOrderInput.accountName || 'اختبار لوحة التحكم',
            customerName: testOrderInput.customerName || 'أوردر تجريبي - اختبار لينا',
            phones,
            governorate: testOrderInput.governorate || 'القاهرة',
            address: testOrderInput.address || '15 شارع عباس العقاد، مدينة نصر',
            quantity: qty,
            codes,
            productsPrice,
            shippingPrice,
            totalPrice: Number(testOrderInput.totalPrice ?? (productsPrice + shippingPrice)),
            status: 'new',
            createdAt: new Date().toISOString()
        };
    }

    payload = await buildOrderPayload(fakeOrRealOrder, effectiveConfig, { isTest: true });
    payload.is_test = true;

    const result = await sendWebhookHttpRequest(payload, effectiveConfig);

    await savedConfig.update({
        lastTestAt: new Date(),
        lastTestStatus: result.ok ? 'success' : 'failed',
        lastTestHttpCode: result.httpCode || null,
        lastTestResponse: (result.responseText || result.error || '').substring(0, 2000)
    });

    return {
        ...result,
        sentUrl: effectiveConfig.webhookUrl,
        sentMethod: (effectiveConfig.httpMethod || 'POST').toUpperCase(),
        sentPayload: payload
    };
}

export async function recordAndDispatchOrder({ userId, page, conversation, orderData }) {
    const config = await getOrCreateWebhookConfig(userId);

    const phones = parseJsonArraySafe(orderData.phones || orderData.phone).map(normalizeEgyptianPhone).filter(Boolean);
    const codes = parseJsonArraySafe(orderData.codes).map(c => String(c).trim()).filter(Boolean);
    const quantity = Math.max(1, Number(orderData.quantity) || codes.length || 1);
    const productsPrice = Number(orderData.products_price ?? orderData.productsPrice ?? 0) || 0;
    const shippingPrice = Number(orderData.shipping_price ?? orderData.shippingPrice ?? 0) || 0;
    const totalPrice = Number(orderData.total_price ?? orderData.totalPrice ?? (productsPrice + shippingPrice)) || (productsPrice + shippingPrice);
    const govName = orderData.governorate || '';
    const governorateId = await resolveGovernorateId(govName, config.governorateLookupUrl);

    const summaryObj = {
        pageId: page.pageId,
        pageName: page.pageName,
        senderId: conversation.senderId,
        senderName: conversation.senderName,
        completedAt: new Date().toISOString(),
        ...orderData
    };

    // تحديث المحادثة كأوردر مكتمل فوراً لإيقاف أي متابعات لاحقة
    await conversation.update({
        orderCompleted: true,
        summary: JSON.stringify(summaryObj)
    });

    const initialWebhookStatus = (config.webhookEnabled && config.webhookUrl?.trim()) ? 'pending' : 'not_configured';

    const order = await MessengerOrder.create({
        UserId: userId,
        pageId: page.pageId,
        pageName: page.pageName,
        conversationId: conversation.id,
        senderId: conversation.senderId,
        accountName: orderData.account_name || conversation.senderName || 'عميل',
        customerName: orderData.customer_name || conversation.senderName || 'عميلة',
        phones: JSON.stringify(phones),
        governorate: govName,
        governorateId,
        address: orderData.address || '',
        quantity,
        codes: JSON.stringify(codes),
        productsPrice,
        shippingPrice,
        totalPrice,
        status: 'new',
        rawOrderData: JSON.stringify(orderData),
        webhookStatus: initialWebhookStatus
    });

    console.log(`🎉 [OrderService] Saved MessengerOrder #${order.id} for "${order.customerName}" (Total: ${totalPrice} EGP)`);

    if (initialWebhookStatus === 'pending') {
        dispatchOrderWebhook(order, userId, config).then(res => {
            if (res.ok) {
                console.log(`🚀 [OrderWebhook] Order #${order.id} dispatched successfully (HTTP ${res.httpCode})`);
            } else {
                console.warn(`⚠️ [OrderWebhook] Order #${order.id} webhook failed: ${res.error || res.httpCode}`);
            }
        }).catch(err => {
            console.error(`❌ [OrderWebhook] Order #${order.id} exception:`, err.message);
        });
    }

    return order;
}
