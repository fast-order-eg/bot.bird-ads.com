import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const OrderWebhookConfig = sequelize.define('OrderWebhookConfig', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    UserId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    webhookEnabled: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    webhookUrl: {
        type: DataTypes.STRING(1000),
        defaultValue: ''
    },
    httpMethod: {
        type: DataTypes.STRING(10),
        defaultValue: 'POST'
    },
    authHeaderName: {
        type: DataTypes.STRING(100),
        defaultValue: 'X-API-Key'
    },
    authHeaderValue: {
        type: DataTypes.STRING(500),
        defaultValue: ''
    },
    payloadFormat: {
        type: DataTypes.STRING(30),
        defaultValue: 'ordersaif' // 'ordersaif' | 'standard'
    },
    defaultProductId: {
        type: DataTypes.INTEGER,
        defaultValue: 733
    },
    defaultProductName: {
        type: DataTypes.STRING,
        defaultValue: 'طباقية كابتشينو 3*1'
    },
    governorateLookupUrl: {
        type: DataTypes.STRING(1000),
        defaultValue: 'https://dejastore.ordersaif.com/public-api/shipping-governorates'
    },
    lastTestAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    lastTestStatus: {
        type: DataTypes.STRING,
        allowNull: true
    },
    lastTestHttpCode: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    lastTestResponse: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    tableName: 'order_webhook_configs',
    indexes: [
        { unique: true, name: 'uniq_owc_userid', fields: ['UserId'] }
    ]
});

export default OrderWebhookConfig;
