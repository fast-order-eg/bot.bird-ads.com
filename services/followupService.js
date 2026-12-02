import { Op } from 'sequelize';
import FollowupSettings from '../models/FollowupSettings.js';
import FollowupLog from '../models/FollowupLog.js';
import MessengerConversation from '../models/MessengerConversation.js';
import MessengerPage from '../models/MessengerPage.js';
import MessengerOrder from '../models/MessengerOrder.js';
import Message from '../models/Message.js';
import {
    executeWithFailover,
    sendMessengerReply,
    sendMessengerImagesQueued,
    sanitizeReplyImages,
    isThreadTemporarilyRestricted
} from '../controllers/messengerController.js';

export const FOLLOWUP_PRESETS = {
    ad_7days: {
        label: 'نظام الإعلانات الممولة (حتى 7 أيام)',
        maxWindowMinutes: 167 * 60, // 7 أيام إلا ساعة أمان
        step1DelayMinutes: 120,     // ساعتين
        step2DelayMinutes: 1440,    // 24 ساعة
        step3DelayMinutes: 2880     // 48 ساعة
    },
    standard_24h: {
        label: 'نظام الـ 24 ساعة (الآمن لكل العملاء)',
        maxWindowMinutes: 23.5 * 60, // 23 ساعة ونص أمان قبل قفل الـ 24 ساعة
        step1DelayMinutes: 120,      // ساعتين
        step2DelayMinutes: 540,      // 9 ساعات
        step3DelayMinutes: 1260      // 21 ساعة
    }
};

export const DEFAULT_FOLLOWUP_TEXTS = {
    step1Text: 'أهلاً بيكي تاني يا {name} 🌸 حبيت أطمن عليكي لو محتارة في اختيار لون الطبقية كابتشينو أو حابة تشوفي صورة كود معين على الطبيعة قوليلي وأبعتهالك فوراً 💕',
    step2Text: 'منورانا يا {name} ❤️ لو حابة تطمّني على الخامة قبل ما تطلبي، إحنا بنضمنلك معاينة كاملة قبل الاستلام، وعرض القطعتين (380ج) والـ 3 قطع (540ج) لسه شغال لو حابة تستفيدي بيه ✨',
    step3Text: 'يا {name} يا قمر 💕 حبيت أفكرك قبل ما العروض تخلص، لو حابة تلحقي تحجزي الألوان اللي عجبتك ابعتيلي بس الأكواد والمحافظة والعنوان والموبايل وهسجلك الأوردر فوراً والتوصيل خلال 1-3 أيام 🌸'
};

let followupCycleRunning = false;

export function parseImagesJson(raw) {
    if (Array.isArray(raw)) return raw;
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function getCairoHour(date = new Date()) {
    try {
        const str = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Africa/Cairo',
            hour: 'numeric',
            hour12: false
        }).format(date);
        const h = Number(str);
        return Number.isFinite(h) ? (h % 24) : date.getHours();
    } catch {
        return date.getHours();
    }
}

export function isInQuietHours(hour, startHour, endHour) {
    const start = Number(startHour) || 0;
    const end = Number(endHour) || 0;
    if (start === end) return false;
    if (start < end) return hour >= start && hour < end;
    return hour >= start || hour < end;
}

export function getCustomerFirstName(senderName) {
    if (!senderName || senderName === 'عميل' || senderName === 'عميلة') return 'قمر';
    const first = String(senderName).trim().split(/\s+/)[0];
    return first || 'قمر';
}

export function formatFollowupMessage(template, senderName) {
    const firstName = getCustomerFirstName(senderName);
    return String(template || '').replace(/\{name\}|\{\{name\}\}/gi, firstName).trim();
}

export async function getOrCreateFollowupSettings(userId) {
    const [settings] = await FollowupSettings.findOrCreate({
        where: { UserId: userId },
        defaults: {
            UserId: userId,
            isEnabled: false,
            windowMode: 'ad_7days',
            targetPageId: 'ai_only',
            skipQuietHours: true,
            quietStartHour: 0,
            quietEndHour: 9,
            step1Enabled: true,
            step1DelayMinutes: FOLLOWUP_PRESETS.ad_7days.step1DelayMinutes,
            step1Text: DEFAULT_FOLLOWUP_TEXTS.step1Text,
            step1Images: '[]',
            step2Enabled: true,
            step2DelayMinutes: FOLLOWUP_PRESETS.ad_7days.step2DelayMinutes,
            step2Text: DEFAULT_FOLLOWUP_TEXTS.step2Text,
            step2Images: '[]',
            step3Enabled: true,
            step3DelayMinutes: FOLLOWUP_PRESETS.ad_7days.step3DelayMinutes,
            step3Text: DEFAULT_FOLLOWUP_TEXTS.step3Text,
            step3Images: '[]'
        }
    });
    return settings;
}

function getConversationHasLegacyOrder(conv) {
    if (conv.orderCompleted) return true;
    if (!conv.summary) return false;
    try {
        const s = JSON.parse(conv.summary);
        return Boolean(s && (s.customer_name || (Array.isArray(s.phones) && s.phones.length > 0)));
    } catch {
        return false;
    }
}

export function evaluateConversationEligibility(conv, settings, now = new Date()) {
    if (!conv || conv.is_handoff || conv.followupOptOut || getConversationHasLegacyOrder(conv)) {
        return { eligible: false, reason: 'excluded' };
    }
    if ((conv.messageCount || 0) <= 0) {
        return { eligible: false, reason: 'no_messages' };
    }

    const mode = settings.windowMode === 'standard_24h' ? 'standard_24h' : 'ad_7days';
    const maxWindowMinutes = FOLLOWUP_PRESETS[mode].maxWindowMinutes;

    const customerAnchor = new Date(conv.lastCustomerMessageAt || conv.lastMessageAt || conv.createdAt);
    const botAnchor = new Date(conv.lastBotReplyAt || conv.lastMessageAt || customerAnchor);
    const activityAnchor = botAnchor > customerAnchor ? botAnchor : customerAnchor;

    const elapsedSinceCustomerMin = (now.getTime() - customerAnchor.getTime()) / 60000;
    const idleMinutes = (now.getTime() - activityAnchor.getTime()) / 60000;
    const remainingWindowMinutes = maxWindowMinutes - elapsedSinceCustomerMin;

    if (elapsedSinceCustomerMin <= 0 || remainingWindowMinutes <= 0) {
        return { eligible: false, reason: 'window_expired', elapsedSinceCustomerMin, remainingWindowMinutes };
    }

    // فاصل أمان لا يقل عن 15 دقيقة بين متابعتين لنفس العميلة
    if (conv.lastFollowupAt) {
        const minsSinceLastFollowup = (now.getTime() - new Date(conv.lastFollowupAt).getTime()) / 60000;
        if (minsSinceLastFollowup < 15) {
            return { eligible: false, reason: 'cooldown' };
        }
    }

    const steps = [
        { num: 1, enabled: Boolean(settings.step1Enabled), delay: Number(settings.step1DelayMinutes) || 120, text: settings.step1Text, images: parseImagesJson(settings.step1Images) },
        { num: 2, enabled: Boolean(settings.step2Enabled), delay: Number(settings.step2DelayMinutes) || 1440, text: settings.step2Text, images: parseImagesJson(settings.step2Images) },
        { num: 3, enabled: Boolean(settings.step3Enabled), delay: Number(settings.step3DelayMinutes) || 2880, text: settings.step3Text, images: parseImagesJson(settings.step3Images) }
    ];

    const currentCount = Number(conv.followupCount) || 0;
    const nextStep = steps.find(s => s.enabled && s.num > currentCount && s.text && s.text.trim());
    if (!nextStep) {
        return { eligible: false, reason: 'all_done' };
    }

    if (idleMinutes < nextStep.delay) {
        return {
            eligible: false,
            reason: 'waiting_delay',
            nextStep: nextStep.num,
            minutesRemaining: Math.ceil(nextStep.delay - idleMinutes),
            remainingWindowMinutes: Math.floor(remainingWindowMinutes)
        };
    }

    // احترام ساعات النوم بتوقيت القاهرة (إلا لو فاضل أقل من 3 ساعات على قفل نافذة ميتا)
    if (settings.skipQuietHours) {
        const cairoHour = getCairoHour(now);
        if (isInQuietHours(cairoHour, settings.quietStartHour, settings.quietEndHour) && remainingWindowMinutes > 180) {
            return {
                eligible: false,
                reason: 'quiet_hours',
                nextStep: nextStep.num,
                remainingWindowMinutes: Math.floor(remainingWindowMinutes)
            };
        }
    }

    return {
        eligible: true,
        step: nextStep,
        mode,
        elapsedSinceCustomerMin: Math.floor(elapsedSinceCustomerMin),
        remainingWindowMinutes: Math.floor(remainingWindowMinutes)
    };
}

export async function dispatchSingleFollowup(conv, settings, step, mode) {
    if (isThreadTemporarilyRestricted(conv.pageId, conv.senderId)) {
        return { ok: false, error: 'المحادثة في فترة تهدئة مؤقتة من ميتا' };
    }
    const finalText = formatFollowupMessage(step.text, conv.senderName);
    const validImages = sanitizeReplyImages(step.images || []);

    const sendRes = await executeWithFailover(conv.pageId, (tok) => sendMessengerReply(conv.senderId, finalText, tok), { senderId: conv.senderId });
    const fbError = sendRes?.error;

    if (!sendRes || fbError) {
        const errCode = fbError?.code;
        const errSubcode = fbError?.error_subcode;
        const errMsg = fbError?.message || 'فشل الإرسال عبر ميتا';
        const isOutsideWindow = errSubcode === 2018278 || (errCode === 10 && String(errMsg).toLowerCase().includes('window'));

        if (isOutsideWindow) {
            await conv.update({ followupOptOut: true });
        }

        await FollowupLog.create({
            UserId: conv.UserId,
            conversationId: conv.id,
            pageId: conv.pageId,
            senderId: conv.senderId,
            senderName: conv.senderName,
            stepNumber: step.num,
            windowModeUsed: mode,
            status: 'failed',
            messageSent: finalText,
            imagesSent: JSON.stringify(validImages),
            errorMessage: isOutsideWindow ? `خارج نافذة ميتا المسموحة (${errCode}/${errSubcode}) — تم إيقاف متابعة المحادثة تلقائياً` : errMsg
        });

        return { ok: false, error: errMsg, outsideWindow: isOutsideWindow };
    }

    if (validImages.length > 0) {
        await sendMessengerImagesQueued(conv.pageId, conv.senderId, validImages);
    }

    // حفظ رسالة المتابعة في سجل المحادثة بدون تعديل lastCustomerMessageAt
    const msgRemoteJid = `msng_${conv.pageId}_${conv.senderId}`;
    await Message.create({
        UserId: conv.UserId,
        remoteJid: msgRemoteJid,
        role: 'model',
        content: finalText
    });

    await conv.update({
        followupCount: step.num,
        lastFollowupAt: new Date(),
        lastBotReplyAt: new Date(),
        lastMessageAt: new Date()
    });

    await FollowupLog.create({
        UserId: conv.UserId,
        conversationId: conv.id,
        pageId: conv.pageId,
        senderId: conv.senderId,
        senderName: conv.senderName,
        stepNumber: step.num,
        windowModeUsed: mode,
        status: 'sent',
        messageSent: finalText,
        imagesSent: JSON.stringify(validImages)
    });

    console.log(`📨 [Followup] Sent step #${step.num} (${mode}) to ${conv.senderName} (${conv.senderId}) on page ${conv.pageId}`);
    return { ok: true };
}

export async function runFollowupsForUser(userId, options = {}) {
    const settings = await getOrCreateFollowupSettings(userId);
    if (!settings.isEnabled && !options.ignoreDisabled) {
        return { skipped: true, reason: 'disabled', sent: 0, failed: 0, waiting: 0 };
    }

    const pagesWhere = { UserId: userId, isActive: true };
    if (settings.targetPageId === 'ai_only') {
        pagesWhere.replyMode = 'ai';
    } else if (settings.targetPageId && settings.targetPageId !== 'all') {
        pagesWhere.pageId = settings.targetPageId;
    }
    const activePages = await MessengerPage.findAll({ where: pagesWhere });
    const pageIds = activePages.map(p => p.pageId);
    if (pageIds.length === 0) {
        return { skipped: true, reason: 'no_active_pages', sent: 0, failed: 0, waiting: 0 };
    }

    // فحص الطلبات المسجلة مسبقاً لهذا المستخدم لضمان عدم إرسال متابعة لأي عميل طلب بالفعل
    const orderedRows = await MessengerOrder.findAll({
        where: { UserId: userId },
        attributes: ['conversationId'],
        raw: true
    });
    const orderedConvIds = new Set(orderedRows.map(r => r.conversationId).filter(Boolean));

    const maxLookbackDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const candidates = await MessengerConversation.findAll({
        where: {
            UserId: userId,
            pageId: { [Op.in]: pageIds },
            is_handoff: false,
            orderCompleted: false,
            followupOptOut: false,
            followupCount: { [Op.lt]: 3 },
            messageCount: { [Op.gt]: 0 },
            lastMessageAt: { [Op.gte]: maxLookbackDate }
        },
        order: [['lastMessageAt', 'ASC']],
        limit: 100
    });

    const now = new Date();
    let sent = 0;
    let failed = 0;
    let waiting = 0;
    const maxBatch = Number(options.limit) || 25;

    for (const conv of candidates) {
        if (orderedConvIds.has(conv.id)) {
            await conv.update({ orderCompleted: true });
            continue;
        }
        if (sent + failed >= maxBatch) break;

        const evalRes = evaluateConversationEligibility(conv, settings, now);
        if (!evalRes.eligible) {
            if (evalRes.reason === 'waiting_delay' || evalRes.reason === 'quiet_hours') {
                waiting++;
            } else if (evalRes.reason === 'window_expired') {
                await conv.update({ followupOptOut: true });
            }
            continue;
        }

        const result = await dispatchSingleFollowup(conv, settings, evalRes.step, evalRes.mode);
        if (result.ok) sent++;
        else failed++;

        // مهلة بسيطة لتفادي الضغط على Graph API
        await new Promise(r => setTimeout(r, 800));
    }

    return { skipped: false, sent, failed, waiting, checked: candidates.length };
}

export async function runAllUsersFollowupsCycle() {
    if (followupCycleRunning) return;
    followupCycleRunning = true;
    try {
        const enabledConfigs = await FollowupSettings.findAll({ where: { isEnabled: true } });
        for (const cfg of enabledConfigs) {
            try {
                const res = await runFollowupsForUser(cfg.UserId);
                if (res.sent > 0 || res.failed > 0) {
                    console.log(`⏰ [Followup Cycle] User ${cfg.UserId}: sent=${res.sent}, failed=${res.failed}, waiting=${res.waiting}`);
                }
            } catch (userErr) {
                console.error(`❌ [Followup Cycle] User ${cfg.UserId} error:`, userErr.message);
            }
        }
    } catch (err) {
        console.error('❌ [Followup Cycle] Fatal error:', err.message);
    } finally {
        followupCycleRunning = false;
    }
}

export async function sendManualTestFollowup(userId, conversationId, stepNumber = 1) {
    const settings = await getOrCreateFollowupSettings(userId);
    const conv = await MessengerConversation.findOne({ where: { id: conversationId, UserId: userId } });
    if (!conv) throw new Error('المحادثة غير موجودة');

    const stepNum = Math.min(3, Math.max(1, Number(stepNumber) || 1));
    const step = {
        num: stepNum,
        text: settings[`step${stepNum}Text`] || DEFAULT_FOLLOWUP_TEXTS[`step${stepNum}Text`],
        images: parseImagesJson(settings[`step${stepNum}Images`])
    };
    if (!step.text) throw new Error('نص المتابعة المختارة فارغ');

    return await dispatchSingleFollowup(conv, settings, step, settings.windowMode || 'ad_7days');
}

export async function getFollowupDashboardData(userId) {
    const settings = await getOrCreateFollowupSettings(userId);
    const pages = await MessengerPage.findAll({ where: { UserId: userId, isActive: true } });
    const logs = await FollowupLog.findAll({
        where: { UserId: userId },
        order: [['createdAt', 'DESC']],
        limit: 50
    });

    const pageIds = settings.targetPageId === 'ai_only'
        ? pages.filter(p => p.replyMode === 'ai').map(p => p.pageId)
        : (settings.targetPageId && settings.targetPageId !== 'all')
            ? [settings.targetPageId]
            : pages.map(p => p.pageId);

    const maxLookbackDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const activeConvs = pageIds.length > 0 ? await MessengerConversation.findAll({
        where: {
            UserId: userId,
            pageId: { [Op.in]: pageIds },
            messageCount: { [Op.gt]: 0 },
            lastMessageAt: { [Op.gte]: maxLookbackDate }
        },
        order: [['lastMessageAt', 'DESC']],
        limit: 80
    }) : [];

    const now = new Date();
    const queuePreview = [];
    let pendingCount = 0;
    let orderedExcluded = 0;
    let handoffExcluded = 0;

    for (const conv of activeConvs) {
        if (conv.is_handoff) { handoffExcluded++; continue; }
        if (getConversationHasLegacyOrder(conv)) { orderedExcluded++; continue; }
        if (conv.followupOptOut || (conv.followupCount || 0) >= 3) continue;

        const evalRes = evaluateConversationEligibility(conv, settings, now);
        if (evalRes.reason === 'window_expired') continue;

        pendingCount++;
        const nextStepNum = evalRes.step?.num || evalRes.nextStep || Math.min(3, (conv.followupCount || 0) + 1);
        queuePreview.push({
            id: conv.id,
            senderId: conv.senderId,
            senderName: conv.senderName,
            pageId: conv.pageId,
            followupCount: conv.followupCount || 0,
            nextStep: nextStepNum,
            isAdReferral: Boolean(conv.isAdReferral),
            lastCustomerMessageAt: conv.lastCustomerMessageAt || conv.lastMessageAt,
            readyNow: Boolean(evalRes.eligible),
            minutesRemaining: evalRes.minutesRemaining || 0,
            remainingWindowMinutes: evalRes.remainingWindowMinutes || 0,
            reason: evalRes.reason || 'ready'
        });
    }

    const totalSent = await FollowupLog.count({ where: { UserId: userId, status: 'sent' } });
    const totalFailed = await FollowupLog.count({ where: { UserId: userId, status: 'failed' } });

    return {
        settings,
        pages,
        logs,
        queuePreview,
        stats: {
            pendingCount,
            totalSent,
            totalFailed,
            orderedExcluded,
            handoffExcluded
        }
    };
}
