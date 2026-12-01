import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const FollowupLog = sequelize.define('FollowupLog', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    UserId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    conversationId: {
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
        allowNull: true
    },
    stepNumber: {
        type: DataTypes.INTEGER,
        allowNull: false // 1, 2, or 3
    },
    windowModeUsed: {
        type: DataTypes.STRING(30),
        defaultValue: 'ad_7days'
    },
    status: {
        type: DataTypes.STRING(20),
        defaultValue: 'sent' // 'sent', 'failed', 'skipped'
    },
    messageSent: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    imagesSent: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    },
    errorMessage: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    tableName: 'followup_logs',
    indexes: [
        { name: 'idx_fl_userid_created', fields: ['UserId', 'createdAt'] },
        { name: 'idx_fl_conv_step', fields: ['conversationId', 'stepNumber'] }
    ]
});

export default FollowupLog;
