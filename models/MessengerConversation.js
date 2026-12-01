import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const MessengerConversation = sequelize.define('MessengerConversation', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    UserId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    pageId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    senderId: {
        type: DataTypes.STRING,
        allowNull: false
    },
    senderName: {
        type: DataTypes.STRING,
        defaultValue: 'عميل'
    },
    summary_sent: { type: DataTypes.BOOLEAN, defaultValue: false },
    is_handoff: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // تاريخ آخر رسالة
    lastMessageAt: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW
    },
    // ملخص المحادثة اللي بيعمله الـ AI
    summary: {
        type: DataTypes.TEXT,
        defaultValue: null
    },
    // عدد الرسائل
    messageCount: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    // آخر رسالة أرسلها العميل فعلياً (لحساب نافذة ميتا 24 ساعة أو 7 أيام بدقة)
    lastCustomerMessageAt: {
        type: DataTypes.DATE,
        defaultValue: null
    },
    // آخر رد من البوت
    lastBotReplyAt: {
        type: DataTypes.DATE,
        defaultValue: null
    },
    // هل العميل قادم من إعلان ممول (Click-to-Messenger Ad)
    isAdReferral: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    referralSource: {
        type: DataTypes.STRING,
        defaultValue: null
    },
    // هل أكمل العميل أوردراً في هذه المحادثة (لإيقاف المتابعات)
    orderCompleted: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // عدد رسائل المتابعة المرسلة منذ آخر رسالة للعميل
    followupCount: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    lastFollowupAt: {
        type: DataTypes.DATE,
        defaultValue: null
    },
    // استبعاد المحادثة من المتابعات (إما يدوياً أو لانتهاء النافذة)
    followupOptOut: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    }
}, {
    tableName: 'messenger_conversations'
});

export default MessengerConversation;
