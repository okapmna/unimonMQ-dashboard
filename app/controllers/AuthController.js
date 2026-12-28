const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/db');
const rememberMe = require('../src/services/rememberMe');
const JWT_SECRET = process.env.JWT_SECRET || 'unimq-jwt-secret-very-secure';

class AuthController {
    // WEB: Halaman Login
    async renderLogin(req, res) {
        if (req.session.username) return res.redirect('/dashboard');
        res.render('login', {
            page_title: 'Login - Unimon',
            body_class: 'font-sans min-h-screen flex items-center justify-center p-6',
            error: req.query.pesan || null
        });
    }

    // WEB: Halaman Register
    async renderRegister(req, res) {
        if (req.session.username) return res.redirect('/dashboard');
        res.render('register', {
            page_title: 'Register - Unimon',
            body_class: 'font-sans min-h-screen flex items-center justify-center p-6',
            error: null
        });
    }

    // WEB: Proses Register
    async handleRegister(req, res) {
        const username = (req.body.username || '').trim();
        const password = req.body.password || '';
        const renderErr = (error) => res.render('register', {
            page_title: 'Register - Unimon',
            body_class: 'font-sans min-h-screen flex items-center justify-center p-6',
            error
        });
        if (!username || !password) return renderErr('Username dan password wajib diisi');
        if (username.length < 3 || username.length > 50) return renderErr('Username harus 3-50 karakter');
        if (password.length < 6) return renderErr('Password minimal 6 karakter');
        try {
            const [exist] = await pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
            if (exist.length) return renderErr('Username sudah digunakan');
            const hash = await bcrypt.hash(password, 10);
            const [result] = await pool.query(
                'INSERT INTO users (username, password_hash) VALUES (?, ?)',
                [username, hash]
            );
            req.session.user_id = result.insertId;
            req.session.username = username;
            return res.redirect('/dashboard');
        } catch (e) {
            console.error('[register]', e);
            if (e.code === 'ER_DUP_ENTRY') return renderErr('Username sudah digunakan');
            return renderErr('System error');
        }
    }

    // WEB: Proses Login
    async handleLogin(req, res) {
        const { username, password, remember } = req.body;
        try {
            const [rows] = await pool.query(
                'SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1',
                [username]
            );
            if (rows.length === 1) {
                const user = rows[0];
                const match = await bcrypt.compare(password, user.password_hash);
                if (match) {
                    req.session.user_id = user.id;
                    req.session.username = user.username;
                    if (remember) {
                        req.session.cookie.maxAge = rememberMe.TOKEN_TTL_MS;
                        await rememberMe.createRememberToken(user.id, res);
                    } else {
                        req.session.cookie.expires = false;
                        await rememberMe.revokeRememberToken(req, res);
                    }
                    return res.redirect('/dashboard');
                }
            }
            res.render('login', {
                page_title: 'Login - Unimon',
                body_class: 'font-sans min-h-screen flex items-center justify-center p-6',
                error: 'Username and password do not match'
            });
        } catch (e) {
            console.error(e);
            res.render('login', {
                page_title: 'Login - Unimon',
                body_class: 'font-sans min-h-screen flex items-center justify-center p-6',
                error: 'System error'
            });
        }
    }

    // API: Login JWT
    async apiLogin(req, res) {
        const { username, password } = req.body;
        try {
            const [rows] = await pool.query(
                'SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1',
                [username]
            );
            if (rows.length === 1) {
                const user = rows[0];
                const match = await bcrypt.compare(password, user.password_hash);
                if (match) {
                    const token = jwt.sign(
                        { user_id: user.id, username: user.username },
                        JWT_SECRET,
                        { expiresIn: '30d' }
                    );
                    return res.json({ token, user: { id: user.id, username: user.username } });
                }
            }
            res.status(401).json({ error: 'Invalid credentials' });
        } catch (e) {
            res.status(500).json({ error: 'System error' });
        }
    }

    // Common: Logout
    async logout(req, res) {
        await rememberMe.revokeRememberToken(req, res);
        req.session.destroy(() => {
            res.clearCookie('connect.sid', { path: '/' });
            res.redirect('/');
        });
    }
}

module.exports = new AuthController();
