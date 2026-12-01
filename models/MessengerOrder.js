import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const MessengerOrder = sequelize.define('MessengerOrder', {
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
        allowNull: true
    },
    pageName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    conversationId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    senderId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    accountName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    customerName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    phones: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    },
    governorate: {
        type: DataTypes.STRING,
        allowNull: true
    },
    governorateId: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    address: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    quantity: {
        type: DataTypes.INTEGER,
        defaultValue: 1
    },
    codes: {
        type: DataTypes.TEXT,
        defaultValue: '[]'
    },
    productsPrice: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0
    },
    shippingPrice: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0
    },
    totalPrice: {
        type: DataTypes.DECIMAL(10, 2),
        defaultValue: 0
    },
    status: {
        type: DataTypes.STRING,
        defaultValue: 'new' // 'new', 'confirmed', 'shipped', 'cancelled'
    },
    rawOrderData: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    webhookStatus: {
        type: DataTypes.STRING,
        defaultValue: 'not_configured' // 'not_configured', 'pending', 'sent', 'failed'
    },
    webhookAttempts: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    webhookHttpCode: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    webhookResponse: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    externalOrderId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    externalReference: {
        type: DataTypes.STRING,
        allowNull: true
    },
    webhookSentAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    notes: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    tableName: 'messenger_orders',
    indexes: [
        { name: 'idx_mo_userid_created', fields: ['UserId', 'createdAt'] },
        { name: 'idx_mo_conv', fields: ['conversationId'] }
    ]
});

export default MessengerOrder;
