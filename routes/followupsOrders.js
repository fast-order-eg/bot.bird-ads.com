import express from 'express';
import fs from 'fs';
import path from 'path';
import { Op } from 'sequelize';
import MessengerOrder from '../models/MessengerOrder.js';
import OrderWebhookConfig from '../models/OrderWebhookConfig.js';
import FollowupSettings from '../models/FollowupSettings.js';
import MessengerConversation from '../models/MessengerConversation.js';
import MessengerPage from '../models/MessengerPage.js';
import Instruction from '../models/Instruction.js';
import Product from '../models/Product.js';
import Conversation from '../models/Conversation.js';
import { upload, compressAndSaveImage } from '../config/uploadConfig.js';
import {
    FOLLOWUP_PRESETS,
    DEFAULT_FOLLOWUP_TEXTS,
    getFollowupDashboardData,
    getOrCreateFollowupSettings,
    runFollowupsForUser,
    sendManualTestFollowup,
    parseImagesJson
} from '../services/followupService.js';
import {
    DEFAULT_ORDERSAIF_GOVERNORATES,
    getGovernoratesList,
    getOrCreateWebhookConfig,
    dispatchOrderWebhook,
    testOrderWebhook,
    resolveGovernorateId,
    parseJsonArraySafe,
    normalizeEgyptianPhone
} from '../services/orderService.js';

const router = express.Router();

const requirePageAuth = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    res.redirect('/login');
};

const requireApiAuth = (req, res, next) => {
    if (req.isAuthenticated()) return next();
    res.status(401).json({ success: false, message: 'غير مصرح بالدخول' });
};

async function collectUserAvailableImages(userId) {
    const urls = [];
    const seen = new Set();
    const addUrl = (url, label, category) => {
        if (!url || typeof url !== 'string') return;
        const clean = url.trim().replace(/\\/g, '/');
        if (!clean.startsWith('/uploads/') || seen.has(clean)) return;
        const abs = path.resolve(process.cwd(), 'public', clean.slice(1));
        if (!fs.existsSync(abs)) return;
        seen.add(clean);
        urls.push({ url: clean, label: label || path.basename(clean), category: category || 'صور مرفوعة' });
    };

    try {
        const insts = await Instruction.findAll({ where: { UserId: userId, isActive: true } });
        let usesDejaHegab = false;
        for (const inst of insts) {
            if (inst.imageUrl) addUrl(inst.imageUrl, inst.title, 'التعليمات');
            if (inst.content && inst.content.includes('/uploads/deja_hegab/')) {
                usesDejaHegab = true;
            }
        }

        const prods = await Product.findAll({ where: { UserId: userId } });
        for (const prod of prods) {
            try {
                const imgs = typeof prod.images === 'string' ? JSON.parse(prod.images) : (prod.images || []);
                if (Array.isArray(imgs)) {
                    for (const im of imgs) {
                        if (im?.url?.includes('/uploads/deja_hegab/')) usesDejaHegab = true;
                        addUrl(im?.url, im?.description || prod.name, prod.name);
                    }
                }
            } catch {}
        }

        if (usesDejaHegab) {
            const subDirs = [
                { dir: 'reviews', label: 'آراء العملاء (ريفيوهات)' },
                { dir: 'catalog', label: 'الكتالوج المجمّع' },
                { dir: 'codes', label: 'صور الأكواد المفردة' }
            ];
            for (const sub of subDirs) {
                const folderPath = path.resolve(process.cwd(), 'public', 'uploads', 'deja_hegab', sub.dir);
                if (fs.existsSync(folderPath)) {
                    const files = fs.readdirSync(folderPath).sort();
                    for (const f of files) {
                        addUrl(`/uploads/deja_hegab/${sub.dir}/${f}`, f.replace(/\.[^.]+$/, ''), sub.label);
                    }
                }
            }
        }
    } catch (err) {
        console.warn('[Followups] Error collecting user images:', err.message);
    }

    return urls;
}

// ======================================================
// 1) صفحة المتابعات التلقائية (/dashboard/followups)
// ======================================================
router.get('/dashboard/followups', requirePageAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const [data, availableImages, handoffCount] = await Promise.all([
            getFollowupDashboardData(userId),
            collectUserAvailableImages(userId),
            Conversation.count({ where: { UserId: userId, is_handoff: true } })
        ]);

        res.render('followups', {
            user: req.user,
            page: 'followups',
            handoffCount,
            data,
            presets: FOLLOWUP_PRESETS,
            defaultTexts: DEFAULT_FOLLOWUP_TEXTS,
            availableImages
        });
    } catch (err) {
        console.error('[Followups Page Error]:', err);
        res.status(500).send('حدث خطأ أثناء تحميل صفحة المتابعات');
    }
});

router.get('/api/followups/data', requireApiAuth, async (req, res) => {
    try {
        const data = await getFollowupDashboardData(req.user.id);
        res.json({ success: true, data, presets: FOLLOWUP_PRESETS });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/settings', requireApiAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const settings = await getOrCreateFollowupSettings(userId);
        const body = req.body || {};

        const cleanMode = body.windowMode === 'standard_24h' ? 'standard_24h' : 'ad_7days';
        const clampDelay = (val, fallback) => {
            const n = Math.round(Number(val));
            return Number.isFinite(n) && n >= 5 ? Math.min(n, 7 * 24 * 60) : fallback;
        };

        await settings.update({
            isEnabled: Boolean(body.isEnabled),
            windowMode: cleanMode,
            targetPageId: body.targetPageId ? String(body.targetPageId) : 'ai_only',
            skipQuietHours: body.skipQuietHours !== undefined ? Boolean(body.skipQuietHours) : settings.skipQuietHours,
            quietStartHour: Number.isFinite(Number(body.quietStartHour)) ? Math.max(0, Math.min(23, Number(body.quietStartHour))) : settings.quietStartHour,
            quietEndHour: Number.isFinite(Number(body.quietEndHour)) ? Math.max(0, Math.min(23, Number(body.quietEndHour))) : settings.quietEndHour,
            step1Enabled: body.step1Enabled !== undefined ? Boolean(body.step1Enabled) : settings.step1Enabled,
            step1DelayMinutes: clampDelay(body.step1DelayMinutes, settings.step1DelayMinutes),
            step1Text: typeof body.step1Text === 'string' ? body.step1Text.trim() : settings.step1Text,
            step1Images: JSON.stringify(parseImagesJson(body.step1Images)),
            step2Enabled: body.step2Enabled !== undefined ? Boolean(body.step2Enabled) : settings.step2Enabled,
            step2DelayMinutes: clampDelay(body.step2DelayMinutes, settings.step2DelayMinutes),
            step2Text: typeof body.step2Text === 'string' ? body.step2Text.trim() : settings.step2Text,
            step2Images: JSON.stringify(parseImagesJson(body.step2Images)),
            step3Enabled: body.step3Enabled !== undefined ? Boolean(body.step3Enabled) : settings.step3Enabled,
            step3DelayMinutes: clampDelay(body.step3DelayMinutes, settings.step3DelayMinutes),
            step3Text: typeof body.step3Text === 'string' ? body.step3Text.trim() : settings.step3Text,
            step3Images: JSON.stringify(parseImagesJson(body.step3Images))
        });

        const fresh = await getFollowupDashboardData(userId);
        res.json({ success: true, message: 'تم حفظ إعدادات المتابعات بنجاح', data: fresh });
    } catch (err) {
        console.error('[Followups Save Error]:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/switch-mode', requireApiAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const settings = await getOrCreateFollowupSettings(userId);
        const targetMode = req.body?.windowMode === 'standard_24h' ? 'standard_24h' : 'ad_7days';
        const applyPreset = req.body?.applyPreset !== false;
        const preset = FOLLOWUP_PRESETS[targetMode];

        const updateFields = { windowMode: targetMode };
        if (applyPreset) {
            updateFields.step1DelayMinutes = preset.step1DelayMinutes;
            updateFields.step2DelayMinutes = preset.step2DelayMinutes;
            updateFields.step3DelayMinutes = preset.step3DelayMinutes;
        }
        await settings.update(updateFields);

        const fresh = await getFollowupDashboardData(userId);
        res.json({
            success: true,
            message: `تم التبديل إلى ${preset.label} بنجاح`,
            data: fresh
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/upload-image', requireApiAuth, upload.single('image'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: 'لم يتم اختيار صورة' });
        const url = await compressAndSaveImage(req.file);
        res.json({ success: true, url });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/run-now', requireApiAuth, async (req, res) => {
    try {
        const result = await runFollowupsForUser(req.user.id, { ignoreDisabled: Boolean(req.body?.force) });
        const fresh = await getFollowupDashboardData(req.user.id);
        res.json({ success: true, result, data: fresh });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/test-send', requireApiAuth, async (req, res) => {
    try {
        const { conversationId, stepNumber } = req.body || {};
        const result = await sendManualTestFollowup(req.user.id, conversationId, stepNumber || 1);
        const fresh = await getFollowupDashboardData(req.user.id);
        res.json({ success: result.ok, result, data: fresh });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

router.post('/api/followups/conversation/:id/opt-out', requireApiAuth, async (req, res) => {
    try {
        const conv = await MessengerConversation.findOne({ where: { id: req.params.id, UserId: req.user.id } });
        if (!conv) return res.status(404).json({ success: false, message: 'المحادثة غير موجودة' });
        const optOut = req.body?.optOut !== undefined ? Boolean(req.body.optOut) : !conv.followupOptOut;
        await conv.update({
            followupOptOut: optOut,
            ...(req.body?.resetCount ? { followupCount: 0 } : {})
        });
        const fresh = await getFollowupDashboardData(req.user.id);
        res.json({ success: true, data: fresh });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ======================================================
// 2) صفحة الأوردرات وربط الويب هوك (/dashboard/orders)
// ======================================================
async function buildOrdersDashboardPayload(userId, query = {}) {
    const where = { UserId: userId };
    if (query.status && query.status !== 'all') where.status = query.status;
    if (query.webhookStatus && query.webhookStatus !== 'all') where.webhookStatus = query.webhookStatus;
    if (query.pageId && query.pageId !== 'all') where.pageId = query.pageId;
    if (query.search && query.search.trim()) {
        const s = `%${query.search.trim()}%`;
        where[Op.or] = [
            { customerName: { [Op.like]: s } },
            { phones: { [Op.like]: s } },
            { governorate: { [Op.like]: s } },
            { address: { [Op.like]: s } },
            { codes: { [Op.like]: s } },
            { externalReference: { [Op.like]: s } },
            { accountName: { [Op.like]: s } }
        ];
    }

    const config = await getOrCreateWebhookConfig(userId);
    const [orders, allUserOrders, pages, governorates] = await Promise.all([
        MessengerOrder.findAll({
            where,
            order: [['createdAt', 'DESC']],
            limit: Math.min(500, Number(query.limit) || 200)
        }),
        MessengerOrder.findAll({
            where: { UserId: userId },
            attributes: ['id', 'totalPrice', 'status', 'webhookStatus', 'createdAt'],
            raw: true
        }),
        MessengerPage.findAll({ where: { UserId: userId }, attributes: ['pageId', 'pageName'], raw: true }),
        getGovernoratesList(config?.governorateLookupUrl).catch(() => DEFAULT_ORDERSAIF_GOVERNORATES)
    ]);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const stats = {
        totalOrders: allUserOrders.length,
        todayOrders: allUserOrders.filter(o => new Date(o.createdAt) >= startOfToday).length,
        totalRevenue: allUserOrders
            .filter(o => o.status !== 'cancelled')
            .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0),
        webhookSent: allUserOrders.filter(o => o.webhookStatus === 'sent').length,
        webhookFailed: allUserOrders.filter(o => o.webhookStatus === 'failed').length,
        newOrders: allUserOrders.filter(o => o.status === 'new').length
    };

    return { orders, stats, config, pages, governorates };
}

router.get('/dashboard/orders', requirePageAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const [payload, handoffCount] = await Promise.all([
            buildOrdersDashboardPayload(userId, req.query),
            Conversation.count({ where: { UserId: userId, is_handoff: true } })
        ]);
        res.render('orders', {
            user: req.user,
            page: 'orders',
            handoffCount,
            ...payload
        });
    } catch (err) {
        console.error('[Orders Page Error]:', err);
        res.status(500).send('حدث خطأ أثناء تحميل صفحة الأوردرات');
    }
});

router.get('/api/orders', requireApiAuth, async (req, res) => {
    try {
        const payload = await buildOrdersDashboardPayload(req.user.id, req.query);
        res.json({ success: true, ...payload });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/orders', requireApiAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const b = req.body || {};
        const phones = parseJsonArraySafe(b.phones || b.phone).map(normalizeEgyptianPhone).filter(Boolean);
        const codes = parseJsonArraySafe(b.codes).map(c => String(c).trim()).filter(Boolean);
        const quantity = Math.max(1, Number(b.quantity) || codes.length || 1);
        const productsPrice = Number(b.productsPrice) || 0;
        const shippingPrice = Number(b.shippingPrice) || 0;
        const totalPrice = Number(b.totalPrice) || (productsPrice + shippingPrice);
        const config = await getOrCreateWebhookConfig(userId);
        const governorateId = b.governorateId || await resolveGovernorateId(b.governorate, config.governorateLookupUrl);

        const order = await MessengerOrder.create({
            UserId: userId,
            pageId: b.pageId || 'manual',
            pageName: b.pageName || 'إضافة يدوية / تجربة',
            accountName: b.accountName || req.user.username,
            customerName: (b.customerName || '').trim() || 'أوردر تجريبي',
            phones: JSON.stringify(phones),
            governorate: b.governorate || 'القاهرة',
            governorateId,
            address: b.address || '',
            quantity,
            codes: JSON.stringify(codes),
            productsPrice,
            shippingPrice,
            totalPrice,
            status: 'new',
            notes: b.notes || null,
            rawOrderData: JSON.stringify(b),
            webhookStatus: (config.webhookEnabled && config.webhookUrl?.trim()) ? 'pending' : 'not_configured'
        });

        let webhookResult = null;
        if (b.dispatchNow && config.webhookUrl?.trim()) {
            webhookResult = await dispatchOrderWebhook(order, userId, config);
        }

        const payload = await buildOrdersDashboardPayload(userId);
        res.json({ success: true, order, webhookResult, ...payload });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

router.patch('/api/orders/:id/status', requireApiAuth, async (req, res) => {
    try {
        const order = await MessengerOrder.findOne({ where: { id: req.params.id, UserId: req.user.id } });
        if (!order) return res.status(404).json({ success: false, message: 'الأوردر غير موجود' });

        const allowed = ['new', 'confirmed', 'shipped', 'cancelled'];
        const updates = {};
        if (req.body?.status && allowed.includes(req.body.status)) updates.status = req.body.status;
        if (req.body?.notes !== undefined) updates.notes = req.body.notes;

        await order.update(updates);
        const payload = await buildOrdersDashboardPayload(req.user.id);
        res.json({ success: true, order, ...payload });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.delete('/api/orders/:id', requireApiAuth, async (req, res) => {
    try {
        const deleted = await MessengerOrder.destroy({ where: { id: req.params.id, UserId: req.user.id } });
        if (!deleted) return res.status(404).json({ success: false, message: 'الأوردر غير موجود' });
        const payload = await buildOrdersDashboardPayload(req.user.id);
        res.json({ success: true, ...payload });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/orders/:id/send-webhook', requireApiAuth, async (req, res) => {
    try {
        const result = await dispatchOrderWebhook(req.params.id, req.user.id);
        const payload = await buildOrdersDashboardPayload(req.user.id);
        res.json({ success: Boolean(result.ok), result, ...payload });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

router.get('/api/orders/webhook-config', requireApiAuth, async (req, res) => {
    try {
        const config = await getOrCreateWebhookConfig(req.user.id);
        res.json({ success: true, config });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/orders/webhook-config', requireApiAuth, async (req, res) => {
    try {
        const config = await getOrCreateWebhookConfig(req.user.id);
        const b = req.body || {};
        await config.update({
            webhookEnabled: Boolean(b.webhookEnabled),
            webhookUrl: (b.webhookUrl || '').trim(),
            httpMethod: (b.httpMethod || 'POST').toUpperCase() === 'PUT' ? 'PUT' : 'POST',
            authHeaderName: (b.authHeaderName || 'X-API-Key').trim(),
            authHeaderValue: (b.authHeaderValue || '').trim(),
            payloadFormat: b.payloadFormat === 'standard' ? 'standard' : 'ordersaif',
            defaultProductId: Number(b.defaultProductId) || 733,
            defaultProductName: (b.defaultProductName || 'طباقية كابتشينو 3*1').trim(),
            governorateLookupUrl: (b.governorateLookupUrl || 'https://dejastore.ordersaif.com/public-api/shipping-governorates').trim()
        });
        res.json({ success: true, message: 'تم حفظ إعدادات الويب هوك بنجاح', config: await config.reload() });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

router.post('/api/orders/webhook-test', requireApiAuth, async (req, res) => {
    try {
        const b = req.body || {};
        const inlineConfig = b.webhookUrl !== undefined ? {
            webhookUrl: (b.webhookUrl || '').trim(),
            httpMethod: (b.httpMethod || 'POST').toUpperCase() === 'PUT' ? 'PUT' : 'POST',
            authHeaderName: (b.authHeaderName || 'X-API-Key').trim(),
            authHeaderValue: (b.authHeaderValue || '').trim(),
            payloadFormat: b.payloadFormat === 'standard' ? 'standard' : 'ordersaif',
            defaultProductId: Number(b.defaultProductId) || 733,
            defaultProductName: (b.defaultProductName || 'طباقية كابتشينو 3*1').trim(),
            governorateLookupUrl: (b.governorateLookupUrl || 'https://dejastore.ordersaif.com/public-api/shipping-governorates').trim()
        } : null;

        const result = await testOrderWebhook(req.user.id, b.testOrder || b, inlineConfig);
        const config = await getOrCreateWebhookConfig(req.user.id);
        res.json({ success: Boolean(result.ok), result, config });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
    }
});

router.post('/api/orders/refresh-governorates', requireApiAuth, async (req, res) => {
    try {
        const config = await getOrCreateWebhookConfig(req.user.id);
        const url = req.body?.governorateLookupUrl || config.governorateLookupUrl;
        const governorates = await getGovernoratesList(url, true);
        res.json({ success: true, governorates, count: governorates.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

export default router;
