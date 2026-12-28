const crypto = require('crypto');

const PREFIX = 'enc:v1:';

function getKey() {
    const secret = process.env.MQTT_SECRET_KEY || process.env.SESSION_SECRET || 'unimq-secret-key';
    return crypto.createHash('sha256').update(String(secret)).digest();
}

function encryptSecret(plain) {
    if (plain === null || plain === undefined || plain === '') return null;
    const str = String(plain);
    if (str.startsWith(PREFIX)) return str;

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(value) {
    if (value === null || value === undefined || value === '') return null;
    const str = String(value);
    if (!str.startsWith(PREFIX)) {
        // Kompatibel dengan data plaintext lama
        return str;
    }

    const parts = str.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return null;
    try {
        const iv = Buffer.from(parts[0], 'hex');
        const tag = Buffer.from(parts[1], 'hex');
        const data = Buffer.from(parts[2], 'hex');
        const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
        return decrypted.toString('utf8');
    } catch (err) {
        console.error('[crypto] Failed to decrypt secret:', err.message);
        return null;
    }
}

module.exports = {
    encryptSecret,
    decryptSecret
};
