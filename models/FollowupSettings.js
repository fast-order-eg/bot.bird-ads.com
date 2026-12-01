import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const FollowupSettings = sequelize.define('FollowupSettings', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    UserId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    isEnabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    // 'ad_7days' (لعملاء الإعلانات الممولة حتى 7 أيام) أو 'standard_24h' (نافذة 24 ساعة القياسية)
    windowMode: {
        type: DataTypes.STRING(30),
        defaultValue: 'ad_7days'
    },
    targetPageId: {
        type: DataTypes.STRING,
        defaultValue: 'all'
    },
    skipQuietHours: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    quietStartHour: {
        type: DataTypes.INTEGER,
        defaultValue: 0 // 12 منتصف الليل بتوقيت القاهرة
    },
    quietEndHour: {
        type: DataTypes.INTEGER,
        defaultValue: 9 // 9 صباحاً بتوقيت القاهرة
    },
    step1Enabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    step1DelayMinutes: {
        type: DataTypes.INTEGER,
        defaultValue: 120 // ساعتين
    },
    step1Text: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    step1Images: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    },
    step2Enabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    step2DelayMinutes: {
        type: DataTypes.INTEGER,
        defaultValue: 1440 // 24 ساعة في نظام الـ 7 أيام
    },
    step2Text: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    step2Images: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    },
    step3Enabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    step3DelayMinutes: {
        type: DataTypes.INTEGER,
        defaultValue: 2880 // 48 ساعة في نظام الـ 7 أيام
    },
    step3Text: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    step3Images: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    }
}, {
    tableName: 'followup_settings',
    indexes: [
        { unique: true, name: 'uniq_fs_userid', fields: ['UserId'] }
    ]
});

export default FollowupSettings;
