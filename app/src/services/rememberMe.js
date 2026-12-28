const crypto = require('crypto');
const pool = require('../config/db');

const COOKIE_NAME = 'unimq_remember';
const TOKEN_TTL_DAYS = 30;
const TOKEN_TTL_MS = TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

function sha256Hex(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}

function getCookieOptions() {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.COOKIE_SECURE === 'true',
        maxAge: TOKEN_TTL_MS,
        path: '/'
    };
}

function formatMysqlDatetime(date) {
    return date.toISOString().slice(0, 19).replace('T', ' ');
}

function parseRememberCookie(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const parts = raw.split(':');
    if (parts.length !== 2) return null;
    const [selector, validator] = parts;
    if (!/^[a-f0-9]{12}$/i.test(selector) || !/^[a-f0-9]{64}$/i.test(validator)) {
        return null;
    }
    return { selector, validator };
}

async function createRememberToken(userId, res) {
    const selector = crypto.randomBytes(6).toString('hex');   // 12 chars (CHAR(12))
    const validator = crypto.randomBytes(32).toString('hex'); // 64 chars
    const validatorHash = sha256Hex(validator);               // 64 chars (CHAR(64))
    const expiresAt = formatMysqlDatetime(new Date(Date.now() + TOKEN_TTL_MS));

    await pool.query(
        'DELETE FROM user_tokens WHERE user_id = ? AND expires_at < NOW()',
        [userId]
    );
    await pool.query(
        'INSERT INTO user_tokens (user_id, selector, validator_hash, expires_at) VALUES (?, ?, ?, ?)',
        [userId, selector, validatorHash, expiresAt]
    );

    res.cookie(COOKIE_NAME, `${selector}:${validator}`, getCookieOptions());
}

async function restoreSessionFromRememberCookie(req, res) {
    if (req.session && req.session.user_id && req.session.username) {
        return true;
    }
    const rawCookie = req.cookies && req.cookies[COOKIE_NAME];
    if (!rawCookie) return false;

    const parsed = parseRememberCookie(rawCookie);
    if (!parsed) {
        res.clearCookie(COOKIE_NAME, { path: '/' });
        return false;
    }

    try {
        const [rows] = await pool.query(
            `SELECT t.id, t.user_id, t.validator_hash, t.expires_at, u.username
             FROM user_tokens t
             JOIN users u ON u.id = t.user_id
             WHERE t.selector = ?
             LIMIT 1`,
            [parsed.selector]
        );

        if (rows.length === 0) {
            res.clearCookie(COOKIE_NAME, { path: '/' });
            return false;
        }

        const tokenRow = rows[0];
        const expiresAt = new Date(tokenRow.expires_at);
        if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
            await pool.query('DELETE FROM user_tokens WHERE id = ?', [tokenRow.id]);
            res.clearCookie(COOKIE_NAME, { path: '/' });
            return false;
        }

        const expectedBuf = Buffer.from(tokenRow.validator_hash, 'hex');
        const actualBuf = Buffer.from(sha256Hex(parsed.validator), 'hex');
        if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
            // Kemungkinan token tidak valid / dicoba dipakai ulang -> hapus token demi keamanan
            await pool.query('DELETE FROM user_tokens WHERE id = ?', [tokenRow.id]);
            res.clearCookie(COOKIE_NAME, { path: '/' });
            return false;
        }

        // Pulihkan sesi login
        req.session.user_id = tokenRow.user_id;
        req.session.username = tokenRow.username;
        req.session.cookie.maxAge = TOKEN_TTL_MS;

        // Rotasi validator agar token lebih aman terhadap replay attack
        const nextValidator = crypto.randomBytes(32).toString('hex');
        const nextHash = sha256Hex(nextValidator);
        const nextExpires = formatMysqlDatetime(new Date(Date.now() + TOKEN_TTL_MS));
        await pool.query(
            'UPDATE user_tokens SET validator_hash = ?, expires_at = ? WHERE id = ?',
            [nextHash, nextExpires, tokenRow.id]
        );
        res.cookie(COOKIE_NAME, `${parsed.selector}:${nextValidator}`, getCookieOptions());
        return true;
    } catch (err) {
        console.error('[rememberMe] restore error:', err.message);
        return false;
    }
}

async function revokeRememberToken(req, res) {
    const rawCookie = req.cookies && req.cookies[COOKIE_NAME];
    const parsed = parseRememberCookie(rawCookie);
    if (parsed) {
        try {
            await pool.query('DELETE FROM user_tokens WHERE selector = ?', [parsed.selector]);
        } catch (err) {
            console.error('[rememberMe] revoke error:', err.message);
        }
    }
    res.clearCookie(COOKIE_NAME, { path: '/' });
}

async function revokeAllUserTokens(userId) {
    try {
        await pool.query('DELETE FROM user_tokens WHERE user_id = ?', [userId]);
    } catch (err) {
        console.error('[rememberMe] revokeAll error:', err.message);
    }
}

module.exports = {
    COOKIE_NAME,
    TOKEN_TTL_MS,
    createRememberToken,
    restoreSessionFromRememberCookie,
    revokeRememberToken,
    revokeAllUserTokens
};
