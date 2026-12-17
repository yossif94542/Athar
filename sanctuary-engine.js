/**
 * ZEKRA SANCTUARY ENGINE v4.4.0 (MASTER BYPASS + AUTO-PROVISION) 🛡️
 */

(function() {
    if (window.SanctuaryEngine) return; // Prevent double execution memory leak

    class Engine {
        // ★ No credentials live in this file any more. The master identity comes from
        //   admin_config/master ({ u: username, e: email }). The password is only ever
        //   the one the master types, and it stays in memory for this tab.
        //
        //   The two constants below are the fallback for when that node is empty. They
        //   are the same literal the database rules carry (database.rules.json, the
        //   admin_config master expression), so the app and the rules cannot disagree.
        //   If the master's Firebase Auth email ever changes, change it in two places:
        //   here and in database.rules.json.
        static MASTER_EMAIL_FALLBACK = "admin_zekra_9454@zekra.com";

        /* ------------------------------------------------------------------
           The master password that was published in this repository's own
           history. Only its SHA-256 is written here: the string itself must
           never appear in this file, in the UI, or in a log again. A master
           who signs in with it is let in, but the console stays shut until it
           is changed, and the panel says why in plain words.
           ------------------------------------------------------------------ */
        static LEAKED_MASTER_SHA256 = "6fef8645bb7b32b4110f2150a004d39b491c7f168709b1170c290ac4ed458480";
        static ROTATE_KEY = "zekra_master_rotate";

        static async sha256Hex(text) {
            const bytes = new TextEncoder().encode(String(text));
            const digest = await crypto.subtle.digest("SHA-256", bytes);
            return Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
        }

        static async isLeakedMasterPassword(pw) {
            try {
                if (!pw) return false;
                if (typeof crypto === "undefined" || !crypto.subtle) return false;
                const hex = await Engine.sha256Hex(String(pw).trim());
                return hex === Engine.LEAKED_MASTER_SHA256;
            } catch (e) { return false; }
        }

        /* Called with the password a master actually typed. Remembers, for this
           tab only, that the console has to ask for a new one. */
        static async noteMasterPassword(pw) {
            try {
                const leaked = await Engine.isLeakedMasterPassword(pw);
                if (leaked) sessionStorage.setItem(Engine.ROTATE_KEY, "1");
                else sessionStorage.removeItem(Engine.ROTATE_KEY);
                return leaked;
            } catch (e) { return false; }
        }

        static masterRotationRequired() {
            try { return sessionStorage.getItem(Engine.ROTATE_KEY) === "1"; } catch (e) { return false; }
        }

        static clearMasterRotation() {
            try { sessionStorage.removeItem(Engine.ROTATE_KEY); } catch (e) { }
        }
        static MASTER_USERNAME_FALLBACK = "admin_zekra_9454";
        static MASTER_EMAIL = Engine.MASTER_EMAIL_FALLBACK;
        static MASTER_USERNAME = Engine.MASTER_USERNAME_FALLBACK;
        static MASTER_PASSWORD = "";        // legacy field of admin_config/master, if still present
        static RECOVERY_MASTER_USER = "";
        static RECOVERY_MASTER_PASS = "";
        static _sessionMasterPass = null;   // memory only, never persisted
        
        /**
         * سحب بيانات الماستر من قاعدة البيانات بدلاً من القيم الثابتة
         * عشان لو غيرت الباسورد من إعدادات الماستر يضبط
         */
        static async loadMasterConfig() {
            // Start from the constant every time, so an empty admin_config/master
            // leaves the username form and the email form both working.
            Engine.MASTER_EMAIL = Engine.MASTER_EMAIL_FALLBACK;
            Engine.MASTER_USERNAME = Engine.MASTER_USERNAME_FALLBACK;
            // No password is read from the database, and none is stored there: the
            // only two fields anyone can read are the username and the email.
            Engine.MASTER_PASSWORD = "";
            Engine.RECOVERY_MASTER_USER = "";
            Engine.RECOVERY_MASTER_PASS = "";
            try {
                const [uSnap, eSnap] = await Promise.all([
                    firebase.database().ref('admin_config/master/u').once('value'),
                    firebase.database().ref('admin_config/master/e').once('value')
                ]);
                const u = uSnap.val();
                const e = eSnap.val();
                if (u) Engine.MASTER_USERNAME = u;
                if (e) Engine.MASTER_EMAIL = e;
                if (u || e) console.log("🛡️ Master config loaded from DB:", u || "(no username)");
            } catch (e) {
                console.debug("🛡️ Master config not readable (DB unavailable or rules deny it)");
            }
        }
        static SESSION_KEY = "zekra_session_id";
        static version = "4.5.0-v2";

        /**
         * The signed-in Firebase Auth account decides, and nothing else does.
         *
         * A local session can say "master" as often as it likes; it is a note the
         * page left for itself in localStorage, and anybody with the console can
         * write that note by hand. The only thing that makes someone the master is
         * a Firebase Auth session whose email is the master email, which the
         * database rules check for themselves on every admin path.
         */
        static isMaster() {
            try {
                const user = firebase.auth().currentUser;
                return !!(user && user.email && Engine.MASTER_EMAIL && user.email === Engine.MASTER_EMAIL);
            } catch (e) { return false; }
        }

        static getActiveUID() {
            if (typeof window !== 'undefined' && window.superAdminTarget) return window.superAdminTarget;
            const override = sessionStorage.getItem('zekra_master_view_uid');
            if (override && Engine.isOverride()) return override;

            const local = Engine.getCurrentUser();
            if (local) {
                // ★ Master keeps its reserved UID (master_root / configured)
                if (local.role === 'master') return local.uid || local.id;
                // ★ Regular users: the canonical data path is the FOLDER/GROUP name
                //   (shared by both partners of a couple), NOT the per-partner Firebase
                //   Auth UID. Returning the auth UID previously made every partner read &
                //   write a different (empty) node instead of their shared couple vault.
                return local.id;
            }

            const user = firebase.auth().currentUser;
            return user ? user.uid : null;
        }

        /**
         * Check whether a folder name or a partner username is already taken.
         * Returns "folder" | "username" | false. Used to prevent the
         * "create several users with the same name and everything gets mixed up" bug.
         */
        /**
         * Converts any username/folder string (Arabic, English, special characters)
         * to a safe Firebase Realtime Database path key.
         */
        static toLookupKey(str) {
            if (!str) return '';
            return encodeURIComponent(str.toString().trim().toLowerCase())
                .replace(/\./g, '%2E')
                .replace(/\$/g, '%24')
                .replace(/\[/g, '%5B')
                .replace(/\]/g, '%5D')
                .replace(/#/g, '%23')
                .replace(/\//g, '%2F');
        }

        /**
         * Password verifiers for admin_recovery/partner_lookup.
         * The record keeps a PBKDF2-SHA256 verifier instead of the password, so a
         * leaked lookup entry cannot be used to sign in anywhere.
         */
        static _b64(bytes) {
            let s = '';
            for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
            return btoa(s);
        }

        static _unb64(str) {
            const s = atob(str);
            const out = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
            return out;
        }

        static _subtle() {
            return (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;
        }

        static async hashSecret(plain) {
            const subtle = Engine._subtle();
            if (!subtle) return null;
            try {
                const salt = crypto.getRandomValues(new Uint8Array(16));
                const key = await subtle.importKey('raw', new TextEncoder().encode(String(plain == null ? '' : plain)), 'PBKDF2', false, ['deriveBits']);
                const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
                return 'pbkdf2$120000$' + Engine._b64(salt) + '$' + Engine._b64(new Uint8Array(bits));
            } catch (e) {
                console.warn("hashSecret unavailable:", e && e.message);
                return null;
            }
        }

        static async verifySecret(plain, stored) {
            if (!stored || typeof stored !== 'string' || stored.indexOf('pbkdf2$') !== 0) return false;
            const subtle = Engine._subtle();
            if (!subtle) return false;
            try {
                const parts = stored.split('$');
                if (parts.length !== 4) return false;
                const iterations = parseInt(parts[1], 10);
                if (!iterations) return false;
                const salt = Engine._unb64(parts[2]);
                const expected = Engine._unb64(parts[3]);
                const key = await subtle.importKey('raw', new TextEncoder().encode(String(plain == null ? '' : plain)), 'PBKDF2', false, ['deriveBits']);
                const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' }, key, expected.length * 8);
                const got = new Uint8Array(bits);
                if (got.length !== expected.length) return false;
                let diff = 0;
                for (let i = 0; i < got.length; i++) diff |= got[i] ^ expected[i];
                return diff === 0;
            } catch (e) {
                return false;
            }
        }

        /**
         * Generates an RFC-compliant ASCII email guaranteed to be accepted by Firebase Auth
         * even if folderName or username has spaces, &, @, Arabic characters, emojis, etc.
         */
        /* ONE rule for a person's sign-in address. The invite page, the
           sign-in page and this engine all use this, so the address an account
           is made with is the address the vault expects. Spaces, dots,
           underscores and Arabic letters all land somewhere valid and the same
           every time. Do not write a second copy of this rule anywhere. */
        static authEmailFor(name) {
            const raw = String(name == null ? '' : name);
            let slug = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
            if (!slug) {
                let hex = '';
                for (let i = 0; i < raw.length && hex.length < 16; i++) hex += raw.charCodeAt(i).toString(16);
                slug = 'u_' + (hex || 'user');
            }
            return slug.slice(0, 32) + '@zekra.app';
        }

        /* the shapes an older build may have used, so an account made before
           the rule above can still sign in */
        static authEmailCandidates(name) {
            const out = [];
            const add = function (v) { if (v && out.indexOf(v) === -1) out.push(v); };
            add(Engine.authEmailFor(name));
            const raw = String(name == null ? '' : name).trim().toLowerCase();
            let clean = raw.replace(/[^a-z0-9]/g, '_');
            if (clean.replace(/_/g, '')) add('zekra_' + clean.slice(0, 32) + '@zekra.app');
            if (/^[a-z0-9]+$/.test(raw)) add(raw + '@zekra.app');
            return out;
        }

        static toSafeAuthEmail(name) {
            return Engine.authEmailFor(name);
        }

        static _waitForInitialAuth(timeoutMs = 1500) {
            return new Promise((resolve) => {
                try {
                    const cur = firebase.auth().currentUser;
                    if (cur) return resolve(cur);
                    let done = false;
                    let unsub = null;
                    const timer = setTimeout(() => {
                        if (!done) {
                            done = true;
                            if (typeof unsub === 'function') unsub();
                            resolve(firebase.auth().currentUser || null);
                        }
                    }, timeoutMs);
                    unsub = firebase.auth().onAuthStateChanged((u) => {
                        if (!done) {
                            done = true;
                            clearTimeout(timer);
                            if (typeof unsub === 'function') unsub();
                            resolve(u || null);
                        }
                    });
                } catch (e) {
                    resolve(null);
                }
            });
        }

        /**
         * Guarantees that firebase.auth().currentUser is not null before reading RTDB.
         * Satisfies Firebase Realtime Database rules where .read: auth != null.
         */
        static async ensureAuth(vaultId) {
            if (firebase.auth().currentUser) {
                return firebase.auth().currentUser;
            }
            if (Engine._ensureAuthPromise) {
                return Engine._ensureAuthPromise;
            }
            Engine._ensureAuthPromise = (async () => {
                try {
                    const persisted = await Engine._waitForInitialAuth(1500);
                    if (persisted) return persisted;

                    const session = Engine.getCurrentUser();
                    // 1. There is no step one any more. This used to sign the tab back in
                    //    with the password the session was carrying, which is the reason
                    //    that password was sitting in localStorage. Firebase Auth keeps
                    //    its own session; if it has none, this tab has none, and the page
                    //    sends the user back to sign-in rather than guessing.
                    // 2. A visitor with no session of their own - an NFC link, a token
                    //    link - can read with an anonymous sign-in. A tab that carries a
                    //    session is not anonymous: an anonymous user has no email, every
                    //    rule on the vault tree requires one, and the result is a page
                    //    that looks signed in while every write is refused.
                    if (!session || !session.role) {
                        try {
                            const anon = await firebase.auth().signInAnonymously();
                            if (anon && anon.user) return anon.user;
                        } catch (e) {}
                    }
                    // 4. A master session signs in only with a password this tab already
                    //    holds (typed at login). Nothing is read from the page.
                    if (session && session.role === 'master') {
                        try {
                            if (firebase.auth().currentUser) return firebase.auth().currentUser;
                            const pw = Engine._sessionMasterPass;
                            if (Engine.MASTER_EMAIL && pw) {
                                const masterCred = await firebase.auth().signInWithEmailAndPassword(Engine.MASTER_EMAIL, pw);
                                await Engine.noteMasterPassword(pw);
                                if (masterCred && masterCred.user) return masterCred.user;
                            }
                        } catch (e) {}
                    }
                } catch (err) {
                    console.warn("ensureAuth note:", err);
                } finally {
                    Engine._ensureAuthPromise = null;
                }
                return firebase.auth().currentUser;
            })();
            return Engine._ensureAuthPromise;
        }

        /* Master-only writes need the master's own Firebase Auth session, not just a
           local session: the rules check the token's email. A tab that was reloaded
           still has the local session and no longer has the password it signed in
           with, so every such write used to fail with PERMISSION_DENIED and a shrug.
           This gets the session back, asking for the password once per tab. */
        static async ensureMasterAuth() {
            const isMasterUser = function (u) {
                return !!(u && u.email && Engine.MASTER_EMAIL && u.email === Engine.MASTER_EMAIL);
            };
            try { if (isMasterUser(firebase.auth().currentUser)) return true; } catch (e) { }
            try {
                const u = await Engine.ensureAuth();
                if (isMasterUser(u)) return true;
            } catch (e) { }
            let pw = Engine._sessionMasterPass;
            if (!pw && typeof window !== 'undefined' && typeof window.prompt === 'function') {
                pw = window.prompt('Master password (asked once for this tab, never stored):');
            }
            if (!pw) return false;
            try {
                const cred = await firebase.auth().signInWithEmailAndPassword(Engine.MASTER_EMAIL, pw);
                if (cred && cred.user && isMasterUser(cred.user)) {
                    Engine._sessionMasterPass = pw;
                    try { await Engine.noteMasterPassword(pw); } catch (e) { }
                    return true;
                }
            } catch (e) {
                console.warn('master sign-in for this action failed:', e && (e.code || e.message));
            }
            return false;
        }

        static async isIdentityTaken(folderName, userA, userB) {
            if (!Engine.isMaster()) throw new Error("Unauthorized");
            const lowerFolder = (folderName || "").toLowerCase();
            const snap = await firebase.database().ref('users').once('value');
            const users = snap.val() || {};
            for (const [f, data] of Object.entries(users)) {
                if (f.toLowerCase() === lowerFolder) return "folder";
                const auth = data?.settings?.dualAuth || {};
                const existingA = (auth.a_u || "").toLowerCase();
                const existingB = (auth.b_u || "").toLowerCase();
                const ua = (userA || "").toLowerCase();
                const ub = (userB || "").toLowerCase();
                if (ua && (existingA === ua || existingB === ua)) return "username";
                if (ub && (existingA === ub || existingB === ub)) return "username";
            }
            return false;
        }

        /**
         * MASTER BYPASS: Directly signs in with the master account credentials
         * to retrieve the real Firebase Auth UID, then stores the session
         * in localStorage so vault.html recognizes the user as the true master.
         * 
         * This bypasses the normal login flow and hardcodes the master session.
         */
        static async bypassMasterLogin(typedPassword) {
            // ★ No credentials live in this file any more. The master is either already
            //   signed in to Firebase Auth, or signs in here with the password they just
            //   typed (kept in memory for this tab only, never written anywhere).
            await Engine.loadMasterConfig();
            const masterEmail = Engine.MASTER_EMAIL;
            const masterPassword = typedPassword || Engine._sessionMasterPass || null;

            const storeSession = async (uid, pwForPin) => {
                // The pad on the vault compares four digits against this verifier, and
                // it is derived the same way a partner's is: a hash of the first four
                // characters of the password, never a constant.
                let pinPv = null;
                try { if (pwForPin) pinPv = await Engine.hashSecret(String(pwForPin).slice(0, 4)); } catch (e) {}
                const sessionData = {
                    id: Engine.MASTER_USERNAME || 'master',
                    uid: uid,
                    role: 'master',
                    email: masterEmail || null,
                    pinPv: pinPv,
                    lastLogin: Date.now()
                };
                localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                sessionStorage.setItem('zekra_admin_override', 'true');
            };

            try {
                // Step 1: reuse an existing Firebase Auth session when there is one.
                let user = firebase.auth().currentUser;
                let usedPassword = null;

                // Step 2: otherwise sign in with the password typed at the login screen,
                // or ask for it once for this tab.
                if (!user && masterEmail) {
                    let pw = masterPassword;
                    if (!pw && typeof window !== 'undefined' && typeof window.prompt === 'function') {
                        pw = window.prompt('Master account password (asked once per session, never stored):');
                    }
                    if (pw) {
                        try {
                            const cred = await firebase.auth().signInWithEmailAndPassword(masterEmail, pw);
                            await Engine.noteMasterPassword(pw);
                            user = cred.user;
                            usedPassword = pw;
                        } catch (authError) {
                            const code = authError && authError.code ? authError.code : '';
                            const isAccountMissing = code === 'auth/user-not-found' || code === 'auth/invalid-credential';
                            console.warn("🛡️ MASTER BYPASS: sign-in failed -", authError && authError.message);
                            if (isAccountMissing) {
                                try {
                                    const secondary = firebase.initializeApp(firebaseConfig, "MasterProvision_" + Date.now());
                                    try {
                                        const created = await secondary.auth().createUserWithEmailAndPassword(masterEmail, pw);
                                        // The account was made on a throwaway app; the page's own
                                        // Auth instance is still signed out, and every check that
                                        // matters reads that one. Sign it in for real.
                                        const primaryCred = await firebase.auth().signInWithEmailAndPassword(masterEmail, pw);
                                        await Engine.noteMasterPassword(pw);
                                        user = (primaryCred && primaryCred.user) ? primaryCred.user : created.user;
                                        usedPassword = pw;
                                        console.log("🛡️ MASTER BYPASS: master auth account created");
                                    } finally {
                                        await secondary.delete();
                                    }
                                } catch (creationError) {
                                    console.warn("🛡️ MASTER BYPASS: auto-creation failed:", creationError && creationError.message);
                                }
                            }
                        }
                    }
                }

                if (usedPassword) Engine._sessionMasterPass = usedPassword;

                if (user) {
                    await storeSession(user.uid, usedPassword || masterPassword);
                    console.log("🛡️ MASTER BYPASS: authenticated, UID:", user.uid);
                    // Once the master signs in with their real Firebase Auth account the
                    // legacy plaintext password in admin_config/master is not needed, and
                    // nobody can read it any more either. Remove it without reading it.
                    try {
                        await firebase.database().ref('admin_config/master/p').remove();
                        Engine.MASTER_PASSWORD = "";
                        console.log("🛡️ MASTER BYPASS: cleared the legacy password field in admin_config/master");
                    } catch (cleanupError) { /* non-critical */ }
                    return {
                        success: true,
                        user: Engine.MASTER_USERNAME || 'master',
                        role: 'master',
                        uid: user.uid,
                        email: masterEmail || null
                    };
                }
            } catch (authError) {
                console.error("🛡️ MASTER BYPASS: Auth failed -", authError && authError.message);
            }

            // No Auth session, no master session.
            //
            // This used to write a master session anyway with a placeholder UID, which
            // meant a failed sign-in still opened every admin door this page knows
            // about. It does not any more: without a Firebase Auth account there is
            // nobody to be the master, and the caller is told so.
            console.warn("🛡️ MASTER BYPASS: no Firebase Auth session, refusing a master session");
            return {
                success: false,
                reason: 'no-auth',
                message: "The master account needs a Firebase Auth sign-in. Sign in with the master email and password."
            };
        }

        static async login(username, password) {
            const lowerUser = username.toLowerCase();
            const safePass = password.padEnd(6, '0');

            // ★ MASTER LOGIN: no credentials live in this file any more.
            //   1) Firebase Auth with the master email + the password just typed.
            //   2) Legacy fallback: the password still stored in admin_config/master.
            await Engine.loadMasterConfig();
            const typedEmail = lowerUser.includes('@') ? lowerUser : '';
            const masterEmail = Engine.MASTER_EMAIL || typedEmail;
            const isMasterIdentity = !!((Engine.MASTER_USERNAME && lowerUser === Engine.MASTER_USERNAME.toLowerCase()) ||
                                        (masterEmail && lowerUser === masterEmail.toLowerCase()));

            if (isMasterIdentity && masterEmail) {
                try {
                    const masterCred = await firebase.auth().signInWithEmailAndPassword(masterEmail, password);
                    try { await Engine.noteMasterPassword(password); } catch (e) { }
                    if (masterCred && masterCred.user) {
                        Engine._sessionMasterPass = password;
                        const sessionData = {
                            id: Engine.MASTER_USERNAME || 'master',
                            uid: masterCred.user.uid,
                            role: 'master',
                            email: masterEmail,
                            // the pad needs the same verifier a partner session carries
                            pinPv: await Engine.hashSecret(String(password).slice(0, 4)),
                            lastLogin: Date.now()
                        };
                        localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                        sessionStorage.setItem('zekra_admin_override', 'true');
                        localStorage.setItem('userRole', 'master');
                        console.log("🛡️ MASTER LOGIN: signed in through Firebase Auth");
                        return { success: true, user: Engine.MASTER_USERNAME || 'master', role: 'master', uid: masterCred.user.uid };
                    }
                } catch (masterAuthErr) {
                    console.warn("🛡️ MASTER LOGIN: Firebase Auth sign-in failed -", masterAuthErr && masterAuthErr.message);
                    // No Auth account yet, or the typed password is not the Auth password.
                    // The bypass creates the master account when it is missing, and with no
                    // password stored anywhere it is the only route left for a fresh install.
                    const created = await Engine.bypassMasterLogin(password);
                    if (created && created.success && created.uid && created.uid !== 'master_root') {
                        return { success: true, user: Engine.MASTER_USERNAME || 'master', role: 'master', uid: created.uid };
                    }
                    // The typed name is the master's name. Do not fall through to the
                    // partner lookup below: that path creates an ordinary account when
                    // the sign-in fails, which would make a partner out of a mistyped
                    // master password.
                    const masterFailed = new Error("That is the master name, but Firebase Auth did not accept the password.");
                    masterFailed.masterAuthFailed = true;
                    throw masterFailed;
                }
            }

            // There used to be two more master branches here, both comparing the typed
            // password with a password stored in admin_config. Neither can work any more,
            // and neither should: admin_config is no longer readable and no password is
            // stored there. The master signs in through Firebase Auth above.

            // ★ FOLDER LOOKUP: Find user by Global UID, Parent A, OR Parent B username
            // âک… PUBLIC PARTNER & FOLDER LOOKUP
            // Reads from admin_recovery/partner_lookup which has .read: true for all clients
            const lookupKey = Engine.toLookupKey(username);
            let targetFolder = null;
            let side = 'A';
            let matchedPassword = null;
            let folderAuthEmail = null;
            let folderAuthPass = null;
            let partnerDisplayName = username;

            try {
                const lookupSnap = await firebase.database().ref('admin_recovery/partner_lookup/' + lookupKey).once('value');
                let rec = lookupSnap.val();
                
                // If direct key not found, search the lookup table. Reading the whole
                // node is master-only now, so a denial here must not stop the login:
                // the exact-key read above is the path every normal sign-in takes.
                if (!rec) {
                    try {
                        const allLookupSnap = await firebase.database().ref('admin_recovery/partner_lookup').once('value');
                        const allRecs = allLookupSnap.val() || {};
                        const cleanU = username.trim().toLowerCase();
                        for (const [k, v] of Object.entries(allRecs)) {
                            if (k.toLowerCase() === cleanU || (v.name && v.name.toLowerCase() === cleanU) || (v.folder && v.folder.toLowerCase() === cleanU)) {
                                rec = v;
                                break;
                            }
                        }
                    } catch (scanErr) {
                        console.debug("Lookup scan skipped:", scanErr && scanErr.message);
                    }
                }

                // If still not found in partner_lookup, search /users directly (using master auth if needed)
                if (!rec) {
                    try {
                        if (!firebase.auth().currentUser) {
                            try {
                                const masterPw = Engine._sessionMasterPass;
                                if (Engine.MASTER_EMAIL && masterPw) {
                                    await firebase.auth().signInWithEmailAndPassword(Engine.MASTER_EMAIL, masterPw);
                                    await Engine.noteMasterPassword(masterPw);
                                } else {
                                    await firebase.auth().signInAnonymously().catch(() => {});
                                }
                            } catch (e) {
                                await firebase.auth().signInAnonymously().catch(() => {});
                            }
                        }
                        const usersSnap = await firebase.database().ref('users').once('value');
                        const allUsers = usersSnap.val() || {};
                        const cleanU = username.trim().toLowerCase();
                        
                        for (const [fName, fData] of Object.entries(allUsers)) {
                            if (fName === 'master' || !fData) continue;
                            const auth = fData?.settings?.dualAuth || {};
                            const pA = (auth.a_u || fData?.settings?.partnerA || '').trim();
                            const pB = (auth.b_u || fData?.settings?.partnerB || '').trim();
                            const fKey = fName.toLowerCase();
                            
                            if (fKey === cleanU || (pA && pA.toLowerCase() === cleanU) || (pB && pB.toLowerCase() === cleanU)) {
                                const isSideA = (pA && pA.toLowerCase() === cleanU) || (fKey === cleanU);
                                const isSideB = (pB && pB.toLowerCase() === cleanU);
                                const passA = auth.a_p || '';
                                const passB = auth.b_p || passA;
                                /* the address this vault's account was made with:
                                   the canonical rule first, then the older shapes */
                                const fAuthEmail = Engine.authEmailFor(fName);
                                const fAuthEmailFallbacks = Engine.authEmailCandidates(fName).filter(function (v) { return v !== fAuthEmail; });
                                // Verifiers, never the passwords themselves. A vault that has
                                // already been migrated carries the verifier and no password, so
                                // the verifier is reused rather than dropped.
                                const pvA = passA ? await Engine.hashSecret(String(passA)) : (auth.a_pv || null);
                                const pvB = passB ? await Engine.hashSecret(String(passB)) : (auth.b_pv || auth.a_pv || null);
                                const sidePass = isSideB ? passB : passA;
                                const otherPass = isSideB ? passA : passB;
                                const sidePv = isSideB ? pvB : pvA;
                                const otherPv = isSideB ? pvA : pvB;

                                rec = {
                                    folder: fName,
                                    side: isSideB ? 'B' : 'A',
                                    name: isSideB ? pB : (isSideA && pA ? pA : username),
                                    authEmail: fAuthEmail
                                };
                                if (sidePv) rec.pv = sidePv; else if (sidePass) rec.pass = sidePass;
                                if (otherPv) rec.altPv = otherPv; else if (otherPass) rec.altPass = otherPass;

                                // Auto-index to partner_lookup so future logins are instant
                                try {
                                    const lKey = Engine.toLookupKey(username);
                                    await firebase.database().ref(`admin_recovery/partner_lookup/${lKey}`).set(rec);
                                    if (pA) {
                                        const recA = { folder: fName, side: 'A', name: pA, authEmail: fAuthEmail };
                                        if (pvA) recA.pv = pvA; else if (passA) recA.pass = passA;
                                        await firebase.database().ref(`admin_recovery/partner_lookup/${Engine.toLookupKey(pA)}`).set(recA);
                                    }
                                    if (pB) {
                                        const recB = { folder: fName, side: 'B', name: pB, authEmail: fAuthEmail };
                                        if (pvB) recB.pv = pvB; else if (passB) recB.pass = passB;
                                        await firebase.database().ref(`admin_recovery/partner_lookup/${Engine.toLookupKey(pB)}`).set(recB);
                                    }
                                } catch (idxErr) {}
                                break;
                            }
                        }
                    } catch (mSearchErr) {
                        console.warn("Direct users search note:", mSearchErr.message);
                    }
                }

                if (rec) {
                    targetFolder = rec.folder;
                    side = rec.side || 'A';
                    matchedPassword = rec.pass;
                    folderAuthEmail = rec.authEmail || Engine.toSafeAuthEmail(rec.folder);
                    folderAuthPass = (rec.authPass || rec.pass || safePass).padEnd(6, '0');
                    partnerDisplayName = rec.name || username;

                    // Verify password: stored verifier first, legacy plaintext only for
                    // records that have not been migrated yet.
                    const inputPass = password.trim();
                    const inputPadded = inputPass.padEnd(6, '0');
                    let passMatches = false;
                    let usedLegacy = false;

                    if (rec.pv) passMatches = await Engine.verifySecret(inputPass, rec.pv);
                    if (!passMatches && rec.altPv) passMatches = await Engine.verifySecret(inputPass, rec.altPv);

                    if (!passMatches && (rec.pass != null || rec.altPass != null)) {
                        const legacyPass = rec.pass == null ? null : String(rec.pass);
                        const legacyAlt = rec.altPass == null ? null : String(rec.altPass);
                        passMatches =
                            (legacyPass !== null && (inputPass === legacyPass || inputPadded === legacyPass.padEnd(6, '0'))) ||
                            (legacyAlt !== null && (inputPass === legacyAlt || inputPadded === legacyAlt.padEnd(6, '0')));
                        usedLegacy = passMatches;
                    }

                    if (!passMatches) {
                        throw new Error("❌ Invalid Password for " + username + " 🔒 / كلمة المرور غير صحيحة");
                    }

                    // Authenticate with Firebase Auth using partner's own account or shared folder account
                    const safeInputPass = inputPass.padEnd(6, '0');
                    const personalEmail = Engine.toSafeAuthEmail(partnerDisplayName || username);
                    const scopedEmail = Engine.toSafeAuthEmail((partnerDisplayName || username) + '_' + targetFolder);
                    let authUid = 'partner_' + targetFolder;
                    let usedAuthEmail = folderAuthEmail;
                    let usedAuthPass = folderAuthPass;
                    let signedInUser = null;

                    const trySignIn = async (em, pw) => {
                        if (!em || !pw) return null;
                        try {
                            const c = await firebase.auth().signInWithEmailAndPassword(em, pw);
                            if (c && c.user) return { user: c.user, email: em, pass: pw };
                        } catch (e) {}
                        return null;
                    };
                    const tryCreate = async (em, pw) => {
                        if (!em || !pw) return null;
                        try {
                            const c = await firebase.auth().createUserWithEmailAndPassword(em, pw);
                            if (c && c.user) return { user: c.user, email: em, pass: pw };
                        } catch (e) {}
                        return null;
                    };

                    const attempt = await trySignIn(personalEmail, safeInputPass)
                        || await trySignIn(scopedEmail, safeInputPass)
                        || await trySignIn(folderAuthEmail, folderAuthPass)
                        || await trySignIn(folderAuthEmail, safeInputPass)
                        || await tryCreate(personalEmail, safeInputPass)
                        || await tryCreate(scopedEmail, safeInputPass)
                        || await tryCreate(folderAuthEmail, folderAuthPass);

                    if (attempt && attempt.user) {
                        signedInUser = attempt.user;
                        authUid = attempt.user.uid;
                        usedAuthEmail = attempt.email;
                        usedAuthPass = attempt.pass;
                    } else {
                        try {
                            const anon = await firebase.auth().signInAnonymously();
                            if (anon && anon.user) {
                                signedInUser = anon.user;
                                authUid = anon.user.uid;
                            }
                        } catch (anonErr) {
                            console.warn("Partner anon fallback note:", anonErr && anonErr.message);
                        }
                    }

                    // Resolve canonical RTDB folder key (handles legacy mixed-case vs lowercase folder nodes)
                    if (signedInUser && targetFolder && targetFolder !== targetFolder.toLowerCase()) {
                        try {
                            const exactSnap = await firebase.database().ref(`users/${targetFolder}/settings`).once('value');
                            if (!exactSnap.exists()) {
                                const lowerSnap = await firebase.database().ref(`users/${targetFolder.toLowerCase()}/settings`).once('value');
                                if (lowerSnap.exists()) {
                                    targetFolder = targetFolder.toLowerCase();
                                }
                            }
                        } catch (e) {}
                    }

                    const sessionData = {
                        id: targetFolder,
                        uid: authUid,
                        role: 'user',
                        side: side,
                        partnerName: partnerDisplayName,
                        authEmail: usedAuthEmail,
                        // The four-dot pad on the vault compares against a verifier of the
                        // first four characters, so the password itself is not kept.
                        pinPv: await Engine.hashSecret(String(safeInputPass || inputPass || '').slice(0, 4)),
                        lastLogin: Date.now()
                    };

                    localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                    localStorage.setItem('userRole', 'user');
                    localStorage.setItem('zekra_partner_side', side);
                    localStorage.setItem('zekra_partner_name', partnerDisplayName);
                    localStorage.setItem('zekra_user_gender', side === 'B' ? 'female' : 'male');

                    // One-time migration: replace any plaintext password in this lookup
                    // record with a verifier that cannot be used to sign in.
                    try {
                        if (usedLegacy && (rec.pass != null || rec.altPass != null)) {
                            const patch = { pass: null, altPass: null, authPass: null };
                            let migrated = false;
                            if (rec.pass != null) {
                                const pv = await Engine.hashSecret(String(rec.pass));
                                if (pv) { patch.pv = pv; migrated = true; }
                            }
                            if (rec.altPass != null) {
                                const altPv = await Engine.hashSecret(String(rec.altPass));
                                if (altPv) { patch.altPv = altPv; migrated = true; }
                            }
                            if (migrated) {
                                await firebase.database().ref(`admin_recovery/partner_lookup/${Engine.toLookupKey(username)}`).update(patch);
                                console.log("🔐 Lookup record migrated to a password verifier");
                            }
                        }
                    } catch (migrateErr) { /* non-critical */ }

                    // One-time migration of the couple's own dual-auth record: the first
                    // time this vault signs in, any plaintext password in dualAuth becomes
                    // a verifier and the plaintext is dropped. Only ever the vault that is
                    // signing in right now, and only when a verifier could be made.
                    try {
                        const dualRef = firebase.database().ref(`users/${targetFolder}/settings/dualAuth`);
                        const dualSnap = await dualRef.once('value');
                        const dual = dualSnap.val() || {};
                        const dualPatch = {};
                        if (dual.a_p != null) {
                            const vA = await Engine.hashSecret(String(dual.a_p));
                            if (vA) { dualPatch.a_pv = vA; dualPatch.a_p = null; }
                        }
                        if (dual.b_p != null) {
                            const vB = await Engine.hashSecret(String(dual.b_p));
                            if (vB) { dualPatch.b_pv = vB; dualPatch.b_p = null; }
                        }
                        if (Object.keys(dualPatch).length) {
                            await dualRef.update(dualPatch);
                            console.log("🔐 Dual-auth record migrated to a password verifier");
                        }
                    } catch (dualMigrateErr) { /* non-critical */ }

                    return { success: true, user: targetFolder, role: 'user', side: side, partnerName: partnerDisplayName };
                }
            } catch (lookupErr) {
                if (lookupErr.message && lookupErr.message.includes("Invalid Password")) {
                    throw lookupErr;
                }
                console.warn("Public partner lookup fallback:", lookupErr);
            }

            

            /* The address is either known (the partner lookup carries the one
               the account was made with) or derived. Try the known one first,
               then the canonical rule, then the older shapes, so an account
               made by any earlier build still signs in. */
            const emailCandidates = [];
            const pushEmail = function (v) { if (v && emailCandidates.indexOf(v) === -1) emailCandidates.push(v); };
            if (typeof folderAuthEmail === 'string' && folderAuthEmail) pushEmail(folderAuthEmail);
            if (lowerUser.includes('@')) pushEmail(lowerUser);
            Engine.authEmailCandidates(lowerUser).forEach(pushEmail);
            const email = emailCandidates[0] || (lowerUser + "@zekra.app");
            
            try {
                let cred = null, lastAuthErr = null;
                for (let ci = 0; ci < emailCandidates.length; ci++) {
                    try { cred = await firebase.auth().signInWithEmailAndPassword(emailCandidates[ci], safePass); break; }
                    catch (oneErr) { lastAuthErr = oneErr; }
                }
                if (!cred) throw (lastAuthErr || new Error('Sign-in failed.'));
                const user = cred.user;
                const role = 'user';

                // Use folder name as session id for proper data isolation
                const sessionId = targetFolder || username;

                const sessionData = {
                    id: sessionId, uid: user.uid, role: role, lastLogin: Date.now()
                };
                if (side) sessionData.side = side;

                localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                localStorage.setItem('userRole', 'user');
                return { success: true, user: sessionId, role: role, side: side };
            } catch (authError) {
                /* With email-enumeration protection on, a missing account and a wrong
                   password come back as the same answer, so this cannot tell them
                   apart. Inventing an account here is how a mistyped password becomes
                   a new vault, so it does not happen: the person is pointed at the
                   create-account door instead. */
                const code = String(authError && authError.code || '');
                const msg = String(authError && authError.message || '');
                if (code === 'auth/user-not-found' || code === 'auth/invalid-credential' || /INVALID_LOGIN_CREDENTIALS/i.test(msg)) {
                    const noAccount = new Error('That name does not have a vault yet.');
                    noAccount.noAccount = true;
                    noAccount.code = 'auth/invalid-credential';
                    throw noAccount;
                }
                throw authError;
            }
        }

        static async logout() {
            try {
                await Promise.race([
                    firebase.auth().signOut(),
                    new Promise(resolve => setTimeout(resolve, 1200))
                ]);
            } catch (e) { /* session may already be cleared */ }
            localStorage.removeItem(Engine.SESSION_KEY);
            sessionStorage.clear();
            window.location.replace("login.html");
        }

        static getCurrentUser() {
            const raw = localStorage.getItem(Engine.SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        }

        /* One row per device, under the vault's own folder: who signed in, from
           what, and when they were last here. The signed-in vault writes it, so
           the existing rules already allow it; the console reads it as master. */
        static deviceId() {
            try {
                const k = 'zekra_device_id';
                let v = localStorage.getItem(k);
                if (!v) {
                    v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
                    localStorage.setItem(k, v);
                }
                return v;
            } catch (e) { return 'unknown'; }
        }

        static recordSession(folder, side) {
            try {
                if (!folder || !window.firebase || !firebase.database) return Promise.resolve(false);
                const u = firebase.auth().currentUser;
                if (!u) return Promise.resolve(false);
                const ua = navigator.userAgent || '';
                const device = /iPhone|iPad|iPod/.test(ua) ? 'iPhone'
                    : (/Android/.test(ua) ? 'Android'
                    : (/Macintosh/.test(ua) ? 'Mac'
                    : (/Windows/.test(ua) ? 'Windows' : 'Browser')));
                const platform = /iPhone|iPad|iPod/.test(ua) ? 'iOS'
                    : (/Android/.test(ua) ? 'Android'
                    : (/Macintosh|Mac OS X/.test(ua) ? 'macOS'
                    : (/Windows/.test(ua) ? 'Windows'
                    : (/Linux/.test(ua) ? 'Linux' : 'unknown'))));
                const now = Date.now();
                return firebase.database().ref('users/' + folder + '/sessions/' + Engine.deviceId()).update({
                    at: now,
                    lastSeen: now,
                    side: String(side || 'A').toUpperCase(),
                    device: device,
                    platform: platform,
                    ua: ua.slice(0, 120),
                    email: u.email || ''
                }).then(function () { return true; }).catch(function () { return false; });
            } catch (e) { return Promise.resolve(false); }
        }

        static setActiveUID(uid) {
            sessionStorage.setItem('zekra_master_view_uid', uid);
        }

        static setOverride(bool) {
            sessionStorage.setItem('zekra_admin_override', bool ? 'true' : 'false');
        }

        static isOverride() {
            // The override flag lets the master look through another vault's door.
            // A flag on its own is not permission, so it only counts for the master.
            if (!Engine.isMaster()) return false;
            return sessionStorage.getItem('zekra_admin_override') === 'true';
        }

        static getCurrentRole() {
            if (Engine.isMaster()) return 'master';
            const user = Engine.getCurrentUser();
            return user ? user.role : 'user';
        }

        static checkSession(redirectIfFail = true) {
            const urlParams = new URLSearchParams(window.location.search);
            const directUID = urlParams.get('v');
            const adminEdit = urlParams.get('admin_edit');

            if (directUID) {
                const targetSide = urlParams.get('side');
                const targetName = urlParams.get('n');

                // A vault id in a link is not a credential. If this browser is already
                // signed in to that vault the link just refreshes the side and the name.
                // Otherwise the vault has to be earned first, in _claimLinkedVault.
                const already = Engine.getCurrentUser();
                const sameVault = !!(already && String(already.id) === String(directUID));
                if (!sameVault) {
                    try { window.history.replaceState({}, document.title, window.location.pathname); } catch (e) {}
                    Engine._claimLinkedVault(directUID, { adminEdit: adminEdit, targetSide: targetSide, targetName: targetName }, redirectIfFail);
                    return true;
                }

                // If the URL has a side parameter, it is an NFC link intended for a user.
                const role = (adminEdit === 'true' || (!targetSide && Engine.isMaster())) ? 'master' : 'user';
                
                const sessionData = {
                    id: directUID, 
                    uid: directUID, 
                    role: role, 
                    lastLogin: Date.now()
                };
                
                if (targetSide) {
                    sessionData.side = targetSide.toUpperCase();
                    localStorage.setItem('zekra_partner_side', sessionData.side);
                    localStorage.setItem('zekra_user_gender', sessionData.side === 'B' ? 'female' : 'male');
                }
                if (targetName) {
                    sessionData.displayName = targetName;
                    sessionData.partnerName = targetName;
                    localStorage.setItem('zekra_partner_name', targetName);
                }
                
                localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                
                if (adminEdit === 'true') sessionStorage.setItem('zekra_admin_override', 'true');
                /* the master arriving by a vault link wants that vault, not the
                   console drawn over it, so remember which one the link named */
                if (Engine.isMaster()) {
                    try { sessionStorage.setItem('zekra_master_view_uid', String(directUID)); } catch (e) { }
                }
                
                // Strip the param for a clean experience
                window.history.replaceState({}, document.title, window.location.pathname);
                return true;
            }
            const session = localStorage.getItem(Engine.SESSION_KEY);
            if (!session) {
                if (redirectIfFail) window.location.href = "login.html";
                return false;
            }
            // Older sessions still carry the password they were signed in with.
            // Turn it into a four-digit verifier once, then drop it.
            Engine._dropStoredPassword();
            // A local session is a note, not a credential: check that Firebase Auth
            // really has somebody signed in, and go back to sign-in if it does not.
            Engine._verifyAuth(redirectIfFail);
            return true;
        }

        /**
         * A vault link (?v=<vault id>) used to write a session for whatever id the URL
         * carried, so any vault id was a way in. Now the vault has to be one this
         * browser is entitled to: the master, or an account the vault already lists.
         * Nothing is written until that is known.
         */
        static async _claimLinkedVault(vaultId, opts, redirectIfFail) {
            const o = opts || {};
            try {
                const user = await Engine._waitForInitialAuth(4000);
                let allowed = false;
                if (user && user.email) {
                    if (Engine.MASTER_EMAIL && user.email === Engine.MASTER_EMAIL) {
                        allowed = true;
                    } else {
                        try {
                            const snap = await firebase.database().ref(`users/${vaultId}/settings/authEmails`).once('value');
                            const emails = snap.val() || {};
                            allowed = Object.keys(emails).some(function (k) { return emails[k] === user.email; });
                        } catch (readErr) { allowed = false; }
                    }
                }
                if (!allowed) {
                    console.warn("🛡️ Vault link refused: this account is not in that vault");
                    /* a vault link is not a credential: say that on the way out
                       instead of showing a password box with no explanation */
                    if (redirectIfFail) window.location.replace('login.html?from=vault');
                    return false;
                }
                const role = (o.adminEdit === 'true' || (!o.targetSide && Engine.isMaster())) ? 'master' : 'user';
                const sessionData = { id: vaultId, uid: (user && user.uid) || vaultId, role: role, lastLogin: Date.now() };
                if (o.targetSide) {
                    sessionData.side = String(o.targetSide).toUpperCase();
                    localStorage.setItem('zekra_partner_side', sessionData.side);
                    localStorage.setItem('zekra_user_gender', sessionData.side === 'B' ? 'female' : 'male');
                }
                if (o.targetName) {
                    sessionData.displayName = o.targetName;
                    sessionData.partnerName = o.targetName;
                    localStorage.setItem('zekra_partner_name', o.targetName);
                }
                localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(sessionData));
                if (o.adminEdit === 'true') sessionStorage.setItem('zekra_admin_override', 'true');
                if (Engine.isMaster()) {
                    try { sessionStorage.setItem('zekra_master_view_uid', String(vaultId)); } catch (e) { }
                }
                if (window.location && typeof window.location.reload === 'function') window.location.reload();
                return true;
            } catch (e) {
                if (redirectIfFail) window.location.replace('login.html');
                return false;
            }
        }

        /**
         * Sessions written before this change kept the login password so a tab could
         * sign itself back in. Nothing needs it any more: Firebase Auth keeps its own
         * session. Convert what is there into a PIN verifier and delete the password.
         */
        static async _dropStoredPassword() {
            const session = Engine.getCurrentUser();
            if (!session || (session.authPass == null && session.pass == null)) return;
            try {
                if (!session.pinPv) {
                    const pin = String(session.authPass || session.pass || '').slice(0, 4);
                    if (pin) session.pinPv = await Engine.hashSecret(pin);
                }
                delete session.authPass;
                delete session.pass;
                localStorage.setItem(Engine.SESSION_KEY, JSON.stringify(session));
                console.log("🔐 Session no longer carries a password");
            } catch (e) { /* try again on the next load */ }
        }

        /**
         * If Firebase Auth has nobody signed in, this tab cannot read the vault, so
         * it goes back to sign-in instead of sitting behind the loading cover on an
         * empty page. Silent when Auth is fine, which is the normal case.
         */
        static async _verifyAuth(redirectIfFail) {
            try {
                const user = await Engine._waitForInitialAuth(4000);
                if (user) return true;
                if (!redirectIfFail) return false;
                const path = (window.location && window.location.pathname) || '';
                if (/login\.html$/.test(path)) return false;
                // A master tab may still be mid-flight with a password it holds in memory.
                if (Engine._sessionMasterPass && Engine.MASTER_EMAIL) return false;
                console.warn("🛡️ No Firebase Auth session: returning to sign-in");
                window.location.replace('login.html');
                return false;
            } catch (e) { return false; }
        }

        /* a Firebase uid: long, no spaces, letters and digits only */
        static _looksLikeVaultId(v) {
            const t = String(v || '').trim();
            return /^[A-Za-z0-9]{20,}$/.test(t);
        }

        static _cleanPartnerName(val) {
            if (!val) return '';
            const s = String(val).trim();
            if (!s) return '';
            const low = s.toLowerCase();
            if (/^(parent\s*[ab]|partner\s*[ab]?|soulmate|soulmates|vault|guest|user|undefined|null)$/.test(low)) return '';
            return s;
        }

        static extractPartnerNames(vaultNode, fallbackUid = '') {
            const v = vaultNode || {};
            const s = v.settings || {};
            const auth = s.dualAuth || {};
            const idn = v.identity || {};
            const d = v.data || {};
            const cfg = v.config || {};

            let p1 = Engine._cleanPartnerName(idn.parentA)
                || Engine._cleanPartnerName(auth.a_u)
                || Engine._cleanPartnerName(s.partnerA)
                || Engine._cleanPartnerName(d.parentA_name)
                || Engine._cleanPartnerName(d.y_n);

            let p2 = Engine._cleanPartnerName(idn.parentB)
                || Engine._cleanPartnerName(auth.b_u)
                || Engine._cleanPartnerName(s.partnerB)
                || Engine._cleanPartnerName(d.parentB_name)
                || Engine._cleanPartnerName(d.m_n);

            const titleRaw = idn.mainTitle || cfg.mainTitle || d.n || s.partnerName || '';
            if ((!p1 || !p2) && titleRaw) {
                const parts = String(titleRaw).split(/\s*(?:&|♥|♡|\+|\band\b|و)\s*/i).map(Engine._cleanPartnerName).filter(Boolean);
                if (!p1 && parts[0]) p1 = parts[0];
                if (!p2 && parts[1]) p2 = parts[1];
            }

            /* A vault id is not a person's name. It used to be passed in here
               as a last resort and printed on the shared page, which showed a
               Firebase id where a partner's name belongs. */
            if (!p1 && fallbackUid && !Engine._looksLikeVaultId(fallbackUid)) {
                const fbParts = String(fallbackUid).split(/\s*(?:&|\+)\s*/).map(Engine._cleanPartnerName).filter(Boolean);
                if (fbParts[0]) p1 = fbParts[0];
                if (!p2 && fbParts[1]) p2 = fbParts[1];
            }

            return {
                p1: p1 || 'My Love',
                p2: p2 || 'Beloved'
            };
        }

        static async initSystem() {
            const user = Engine.getCurrentUser();
            if (!user || user.role === 'master') return { partnerName: "Master HQ", p1: "Master", p2: "Admin", locked: false };
            try {
                const snap = await firebase.database().ref(`users/${user.id}`).once('value');
                const vaultNode = snap.val() || {};
                const s = vaultNode.settings || {};
                const names = Engine.extractPartnerNames(vaultNode, user.id);
                return { 
                    partnerName: s.partnerName || `${names.p1} & ${names.p2}`, 
                    p1: names.p1, 
                    p2: names.p2, 
                    locked: !!s.locked 
                };
            } catch (e) { 
                console.debug("initSystem: settings read skipped (no permission or offline)"); 
                return { partnerName: "Soulmates", p1: "My Love", p2: "Beloved", locked: false }; 
            }
        }

        static async getPartnerData() {
            const user = Engine.getCurrentUser();
            if (!user) return { me: "Guest", partner: "Beloved" };
            const data = await Engine.initSystem();
            const side = (user.side || '').toUpperCase();
            const isP1 = side ? (side === 'A') : (user.id.toLowerCase() === String(data.p1 || '').toLowerCase());
            return { me: isP1 ? data.p1 : data.p2, partner: isP1 ? data.p2 : data.p1, p1: data.p1, p2: data.p2 };
        }

        static async getCards() {
            const user = Engine.getCurrentUser();
            if (!user) return {};
            const uid = Engine.getActiveUID();
            const snap = await firebase.database().ref(`users/${uid}/cards`).once('value');
            const allCards = snap.val() || {};
            const sessionID = window.ZEKRA_SESSION_ID || 'global';
            const isolated = {};
            for (const [id, data] of Object.entries(allCards)) {
                if (id.includes(sessionID) || data.status === 'ordered') isolated[id] = data;
            }
            return isolated;
        }

        static async saveCard(id, updates) {
            const user = Engine.getCurrentUser();
            if (!user) return;
            const uid = Engine.getActiveUID();
            const sessionID = window.ZEKRA_SESSION_ID || 'global';
            const isolatedId = id.includes(sessionID) ? id : `${sessionID}_${id}`;
            await firebase.database().ref(`users/${uid}/cards/${isolatedId}`).update(updates);
        }

        static async testConnection() {
            return new Promise(r => {
                firebase.database().ref('.info/connected').on('value', s => r(s.val() === true));
                setTimeout(() => r(false), 15000); // Increased timeout to 15 seconds for slower networks
            });
        }

        static async adminGetCouples() {
            if (!Engine.isMaster()) throw new Error("Denied");
            const snap = await firebase.database().ref('users').once('value');
            return snap.val() || {};
        }

        static listenToCouples(callback) {
            if (!Engine.isMaster()) return;
            firebase.database().ref('users').on('value', snap => {
                callback(snap.val() || {});
            });
        }

        static listenToVault(uid, callback) {
            if (!uid) return;
            const attach = () => {
                const ref = firebase.database().ref(`users/${uid}`);
                ref.on('value', snap => {
                    callback(snap.val() || {});
                }, err => {
                    console.warn("listenToVault error:", err && err.message);
                });
            };
            Engine.ensureAuth(uid).then(attach).catch(attach);
        }

        static async markActivated(uid) {
            if (!uid) return;
            try {
                await Engine.ensureAuth(uid);
                const ref = firebase.database().ref(`users/${uid}/settings/isActivated`);
                const snap = await ref.once('value');
                if (!snap.val()) {
                    await ref.set(true);
                    await firebase.database().ref(`users/${uid}/settings/activatedAt`).set(firebase.database.ServerValue.TIMESTAMP);
                    // Log the activation event
                    await firebase.database().ref('master_logs/activations').push({
                        uid: uid,
                        timestamp: firebase.database.ServerValue.TIMESTAMP,
                        event: "First-Time Card Activation"
                    });
                }
            } catch (e) {
                console.warn("markActivated skipped:", e && e.message);
            }
        }

        static async updateMasterConfig(u, e) {
            // Only the public identity is stored. The master password lives in Firebase
            // Authentication and is changed there (or with currentUser.updatePassword).
            if (!Engine.isMaster()) throw new Error("Permission Denied");
            const payload = { u: u, updatedAt: firebase.database.ServerValue.TIMESTAMP };
            if (e && String(e).includes('@')) payload.e = String(e).trim();
            await firebase.database().ref('admin_config/master').update(payload);
            return true;
        }

        static async generateNfcToken(uid) {
            if (!Engine.isMaster()) throw new Error("Denied");
            const token = Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
            await firebase.database().ref(`users/${uid}/settings/nfcToken`).set(token);
            return token;
        }

        static async loginWithToken(token) {
            await Engine.ensureAuth();
            const snap = await firebase.database().ref('users').once('value');
            const users = snap.val() || {};
            const urlSide = (new URLSearchParams(window.location.search).get('side') || '').toUpperCase();
            for (let uid in users) {
                if (users[uid].settings && users[uid].settings.nfcToken === token) {
                    const user = users[uid];
                    const side = (urlSide === 'A' || urlSide === 'B') ? urlSide : 'A';
                    const auth = user.settings?.dualAuth || {};
                    const partnerName = side === 'B' ? (auth.b_u || user.settings?.partnerB || '') : (auth.a_u || user.settings?.partnerA || user.u || '');
                    localStorage.setItem(Engine.SESSION_KEY, JSON.stringify({
                        id: uid, uid: uid, role: user.role || 'user', side: side, partnerName: partnerName, lastLogin: Date.now()
                    }));
                    localStorage.setItem('zekra_partner_side', side);
                    if (partnerName) localStorage.setItem('zekra_partner_name', partnerName);
                    localStorage.setItem('zekra_user_gender', side === 'B' ? 'female' : 'male');
                    return { success: true, user: uid, role: user.role || 'user', side: side };
                }
            }
            throw new Error("Invalid or expired NFC Token");
        }

        static async provisionPair(u1, p1, u2, p2, linkAuth, startDate) {
            if (!Engine.isMaster()) throw new Error("Denied");
            const taken = await Engine.isIdentityTaken(u1, u1, u2);
            if (taken === "folder") throw new Error(`Folder "${u1}" already exists. Choose a different folder name.`);
            if (taken === "username") throw new Error(`Username "${u2 || u1}" is already taken. Use a unique username.`);
            const secondary = firebase.initializeApp(firebaseConfig, "Secondary");
            try {
                const email = u1.toLowerCase() + "@zekra.app";
                const cred = await secondary.auth().createUserWithEmailAndPassword(email, p1.padEnd(6, '0'));
                
                // Initialize Dual-Auth Identities
                const dualAuth = {
                    a_u: u1,
                    // Verifiers, not passwords. Firebase Auth above already holds p1.
                    a_pv: await Engine.hashSecret(String(p1)),
                    b_u: u2 || "",
                    b_pv: await Engine.hashSecret(String(p2 || p1))
                };

                await firebase.database().ref(`users/${u1.toLowerCase()}`).set({
                    u: u1,
                    uid: cred.user.uid,
                    role: 'user',
                    created: Date.now(),
                    settings: {
                        partnerA: u1,
                        partnerB: u2 || "Partner",
                        locked: false,
                        dualAuth: dualAuth,
                        sd: startDate || ""
                    }
                });
            } catch (e) { console.warn("Provisioning issue", e); }
            await secondary.delete();
        }

        /**
         * Opens the vault an invitation asked for. The invitation carries the two
         * names and the vault name; the couple signs in with their own name and the
         * vault name, so nothing has to be handed over out of band.
         *
         * The invitation is only marked done after the vault is verified to exist,
         * because provisioning reports its own failures quietly: a spent token with
         * no vault behind it would leave the friend with a dead link.
         */

        static async createVaultFromInvite(token) {
            /* The two-link model: each person leaves a claim under the invite token
               (their name and a verifier for their password, never the password),
               and the vault is built once both claims exist. The vault gets an id
               of its own, made from the token, so it never changes when they rename
               it; the name "<A> and <B>" is only the label they see. */
            if (!Engine.isMaster()) throw new Error('Only the master can open an invited vault.');
            if (!(await Engine.ensureMasterAuth())) {
                throw new Error('Sign in again as the master. Opening an invited vault needs your signed-in session, and this tab has lost it.');
            }
            const key = String(token || '').replace(/[^A-Za-z0-9]/g, '');
            if (!key) throw new Error('That invitation link is not valid.');
            const ref = firebase.database().ref('invites/' + key);
            const snap = await ref.once('value');
            const inv = snap.val();
            if (!inv) throw new Error('That invitation was not found.');
            if (inv.state === 'done') throw new Error('That vault is already open.');

            const claims = inv.claims || {};
            let a = claims.A, b = claims.B;
            if (!a || !b) {
                /* an older single claim still works: one person, partner named by hand */
                const c = inv.claim || {};
                if (c.him && c.partner && c.pv && c.uid) {
                    a = { him: c.him, pv: c.pv, uid: c.uid };
                    b = { him: c.partner, pv: c.pv, uid: c.uid };
                }
            }
            if (!a || !b) throw new Error('Both people have not finished their part yet.');
            const nameA = String(a.him || '').trim();
            const nameB = String(b.him || '').trim();
            if (!nameA || !nameB) throw new Error('One of the two names is missing.');
            if (!a.pv || !b.pv) throw new Error('One of the two has not chosen a password yet.');

            const folder = 'v' + key;
            const vaultName = nameA + ' and ' + nameB;
            const mailOf = function (n) {
                return String(n || '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '').slice(0, 40) + '@zekra.app';
            };

            const taken = await Engine.isIdentityTaken(folder, nameA, nameB);
            if (taken === 'folder') throw new Error('That vault already exists (' + folder + ').');

            /* Both people already made their own Firebase Auth account and left
               only a verifier behind, so no password is written here or anywhere
               else: this writes the vault node and nothing more. No role field:
               the rules refuse a write that carries one. */
            await firebase.database().ref('users/' + folder).set({
                u: vaultName,
                uid: b.uid || a.uid,
                created: Date.now(),
                data: {
                    n: vaultName,
                    w: 'Our story starts here.',
                    bg: '#FCE4EC',
                    coins: 0
                },
                settings: {
                    ownerUid: b.uid || a.uid,
                    vaultName: vaultName,
                    partnerA: nameA,
                    partnerB: nameB,
                    locked: false,
                    sd: '',
                    dualAuth: { a_u: nameA, a_pv: a.pv, b_u: nameB, b_pv: b.pv },
                    authEmails: {
                        a: mailOf(nameA),
                        b: mailOf(nameB),
                        google: mailOf(nameB),
                        googleB: mailOf(nameA)
                    }
                }
            });

            const check = await firebase.database().ref('users/' + folder).once('value');
            if (!check.val()) throw new Error('The vault was not written. The invitation is still open; try again.');
            await ref.child('state').set('done');
            await ref.child('doneAt').set(Date.now());
            return { folder: folder, vaultName: vaultName, nameA: nameA, nameB: nameB };
        }

        static async createNewUser(username, password) {
            if (!Engine.isMaster()) throw new Error("Unauthorized");
            const taken = await Engine.isIdentityTaken(username, username, "");
            if (taken === "folder") throw new Error(`User "${username}" already exists.`);
            if (taken === "username") throw new Error(`Username "${username}" is already taken.`);
            const lowerUser = username.toLowerCase();
            const email = lowerUser.includes('@') ? lowerUser : `${lowerUser}@zekra.app`;
            const secondary = firebase.initializeApp(firebaseConfig, "Secondary_" + Date.now());
            try {
                const cred = await secondary.auth().createUserWithEmailAndPassword(email, password);
                await firebase.database().ref(`users/${username.toLowerCase()}`).set({
                    u: username,
                    uid: cred.user.uid,
                    role: 'user',
                    created: Date.now(),
                    data: {
                        n: username,
                        w: "Welcome to your new Sanctuary.",
                        bg: "#FCE4EC",
                        coins: 100
                    },
                    settings: {
                        locked: false,
                        // Which Firebase Auth accounts own this folder (used by the
                        // database rules to keep every vault private).
                        authEmails: {
                            a: Engine.toSafeAuthEmail(username),
                            c: Engine.toSafeAuthEmail(username + '_' + lowerUser),
                            f: email
                        },
                        dualAuth: {
                            a_u: username,
                            a_pv: await Engine.hashSecret(String(password)),
                            b_u: "Partner",
                            b_pv: await Engine.hashSecret(String(password))
                        }
                    }
                });
                // 6. Register in Public Partner Lookup (admin_recovery/partner_lookup)
                try {
                    const keyUser = Engine.toLookupKey(username);
                    if (keyUser) {
                        const rec = {
                            folder: lowerUser,
                            side: 'A',
                            name: username,
                            authEmail: email
                        };
                        const ownerEmail = (firebase.auth().currentUser && firebase.auth().currentUser.email) || null;
                        if (ownerEmail) rec.owner = ownerEmail;
                        const pv = await Engine.hashSecret(password);
                        if (pv) rec.pv = pv; else rec.pass = password;   // no crypto available: stay usable
                        await firebase.database().ref(`admin_recovery/partner_lookup/${keyUser}`).set(rec);
                    }
                } catch(e) {
                    console.warn("Could not index partner lookup:", e.message);
                }
                return true;
            } catch (e) {
                console.error("User creation failed", e);
                throw e;
            } finally {
                await secondary.delete();
            }
        }

        static async createNewFolderAccount(folderName, userA, passA, userB, passB) {
            if (!Engine.isMaster()) throw new Error("Unauthorized");
            const taken = await Engine.isIdentityTaken(folderName, userA, userB);
            if (taken === "folder") throw new Error(`Folder "${folderName}" already exists. Choose a different folder name.`);
            if (taken === "username") throw new Error(`One of the usernames "${userA}" or "${userB}" is already taken. Use unique usernames.`);
            const lowerFolder = folderName.toLowerCase();
            const email = Engine.toSafeAuthEmail(folderName);
            const secondary = firebase.initializeApp(firebaseConfig, "Secondary_" + Date.now());
            try {
                // 1. Pad passwords to at least 6 characters (Firebase requirement)
                const safePassA = passA.padEnd(6, '0');
                const safePassB = passB.padEnd(6, '0');

                // 2. Create the Auth account for the folder
                let folderUid = 'folder_' + Date.now();
                try {
                    const cred = await secondary.auth().createUserWithEmailAndPassword(email, safePassA);
                    if (cred && cred.user) folderUid = cred.user.uid;
                    await secondary.auth().signOut();
                } catch (e) {
                    console.warn("Folder Auth creation note:", e.message);
                }
                
                // 3. Create the Auth account for Partner A
                try {
                    await secondary.auth().createUserWithEmailAndPassword(Engine.toSafeAuthEmail(userA), safePassA);
                    await secondary.auth().signOut();
                } catch (e) { console.warn("Partner A Auth creation skipped:", e.message); }
                
                // 4. Create the Auth account for Partner B
                try {
                    await secondary.auth().createUserWithEmailAndPassword(Engine.toSafeAuthEmail(userB), safePassB);
                    await secondary.auth().signOut();
                } catch (e) { console.warn("Partner B Auth creation skipped:", e.message); }

                // 5. Save to Database
                await firebase.database().ref(`users/${lowerFolder}`).set({
                    u: folderName,
                    uid: folderUid,
                    role: 'user',
                    created: Date.now(),
                    groupId: lowerFolder,
                    data: {
                        n: (userA && userB) ? `${userA} & ${userB}` : folderName,
                        w: "Welcome to your new Sanctuary.",
                        bg: "#FCE4EC",
                        coins: 100
                    },
                    settings: {
                        locked: false,
                        partnerA: userA,
                        partnerB: userB,
                        // Which Firebase Auth accounts own this folder. The database rules
                        // use this list to give each couple access to their own folder only.
                        authEmails: {
                            a: Engine.toSafeAuthEmail(userA || folderName),
                            b: userB ? Engine.toSafeAuthEmail(userB) : null,
                            c: Engine.toSafeAuthEmail((userA || folderName) + '_' + lowerFolder),
                            d: userB ? Engine.toSafeAuthEmail(userB + '_' + lowerFolder) : null,
                            f: email
                        },
                        dualAuth: {
                            a_u: userA,
                            a_pv: passA ? await Engine.hashSecret(String(passA)) : null,
                            b_u: userB,
                            b_pv: passB ? await Engine.hashSecret(String(passB)) : null
                        }
                    }
                });
                // 6. Register in Public Partner Lookup (admin_recovery/partner_lookup)
                try {
                    const lookupUpdates = {};
                    const folderAuthMail = email;
                    const keyA = Engine.toLookupKey(userA);
                    const keyB = Engine.toLookupKey(userB);
                    const keyFolder = Engine.toLookupKey(folderName);

                    const ownerEmail = (firebase.auth().currentUser && firebase.auth().currentUser.email) || null;
                    const pvA = passA ? await Engine.hashSecret(passA) : null;
                    const pvB = passB ? await Engine.hashSecret(passB) : null;
                    const base = { folder: lowerFolder, authEmail: folderAuthMail };
                    if (ownerEmail) base.owner = ownerEmail;

                    if (keyA) {
                        lookupUpdates[keyA] = Object.assign({}, base, {
                            side: 'A', name: userA, authEmail: Engine.toSafeAuthEmail(userA)
                        }, pvA ? { pv: pvA } : (passA ? { pass: passA } : {}));
                    }
                    if (keyB) {
                        lookupUpdates[keyB] = Object.assign({}, base, {
                            side: 'B', name: userB, authEmail: Engine.toSafeAuthEmail(userB)
                        }, pvB ? { pv: pvB } : (passB ? { pass: passB } : {}));
                    }
                    if (keyFolder) {
                        lookupUpdates[keyFolder] = Object.assign({}, base, {
                            side: 'A', name: folderName
                        }, pvA ? { pv: pvA } : (passA ? { pass: passA } : {}), pvB ? { altPv: pvB } : (passB ? { altPass: passB } : {}));
                    }
                    await firebase.database().ref('admin_recovery/partner_lookup').update(lookupUpdates);
                    console.log("✅ Partner lookup indexed for:", userA, "&", userB);
                } catch(e) {
                    console.warn("Could not index partner lookup:", e.message);
                }
                return true;
            } catch (e) {
                console.error("Folder creation failed", e);
                throw e;
            } finally {
                await secondary.delete();
            }
        }


        /**
         * Re-indexes all existing vaults and their partners into admin_recovery/partner_lookup
         */
        static async syncAllVaultsToLookup() {
            try {
                const snap = await firebase.database().ref('users').once('value');
                const users = snap.val() || {};

                // Read the current index first so an entry that already carries a verifier
                // is left alone instead of being re-hashed on every master login.
                let existingLookup = {};
                try {
                    const lookupSnap = await firebase.database().ref('admin_recovery/partner_lookup').once('value');
                    existingLookup = lookupSnap.val() || {};
                } catch (lookupErr) { /* index not readable: build fresh */ }

                const updates = {};
                const emailUpdates = {};
                const ownerEmail = (firebase.auth().currentUser && firebase.auth().currentUser.email) || null;

                const buildRecord = async (key, fields, plaintext, altPlaintext) => {
                    const prev = existingLookup[key] || {};
                    const rec = Object.assign({}, fields);
                    const owner = ownerEmail || prev.owner || null;
                    if (owner) rec.owner = owner;

                    let pv = prev.pv || null;
                    if (!pv && plaintext) pv = await Engine.hashSecret(String(plaintext));
                    if (pv) rec.pv = pv;
                    else if (prev.pass != null) rec.pass = prev.pass;   // keep whatever already works

                    if (altPlaintext || prev.altPv || prev.altPass != null) {
                        let altPv = prev.altPv || null;
                        if (!altPv && altPlaintext) altPv = await Engine.hashSecret(String(altPlaintext));
                        if (altPv) rec.altPv = altPv;
                        else if (prev.altPass != null) rec.altPass = prev.altPass;
                    }
                    return rec;
                };

                for (const [folderName, data] of Object.entries(users)) {
                    if (folderName === 'master' || !data) continue;
                    const auth = data?.settings?.dualAuth || {};
                    const identity = data?.identity || {};
                    const userA = identity.parentA || auth.a_u || data?.data?.parentA_name || '';
                    const userB = identity.parentB || auth.b_u || data?.data?.parentB_name || '';
                    const passA = auth.a_p || '';
                    const passB = auth.b_p || passA;
                    const email = Engine.toSafeAuthEmail(folderName);

                    const keyA = userA ? Engine.toLookupKey(userA) : '';
                    const keyB = userB ? Engine.toLookupKey(userB) : '';
                    const keyFolder = Engine.toLookupKey(folderName);

                    if (keyA) {
                        updates[keyA] = await buildRecord(keyA, {
                            folder: folderName, side: 'A', name: userA, authEmail: Engine.toSafeAuthEmail(userA)
                        }, passA, null);
                    }
                    if (keyB) {
                        updates[keyB] = await buildRecord(keyB, {
                            folder: folderName, side: 'B', name: userB, authEmail: Engine.toSafeAuthEmail(userB)
                        }, passB, null);
                    }
                    if (keyFolder) {
                        updates[keyFolder] = await buildRecord(keyFolder, {
                            folder: folderName, side: 'A', name: folderName, authEmail: email
                        }, passA, passB);
                    }

                    // Backfill which Firebase Auth accounts may read this folder, so the
                    // database rules can hand each couple their own vault only. Every
                    // address the login screen may sign in with is listed, so nobody
                    // gets locked out when the rules go live.
                    const owners = new Set();
                    const addOwner = (value) => {
                        if (!value) return;
                        const clean = String(value).trim();
                        if (clean) owners.add(Engine.toSafeAuthEmail(clean));
                    };
                    addOwner(userA || folderName);
                    addOwner(userB);
                    addOwner((userA || folderName) + '_' + folderName);
                    if (userB) addOwner(userB + '_' + folderName);
                    addOwner(folderName);
                    for (const rec of Object.values(existingLookup)) {
                        if (!rec || rec.folder !== folderName) continue;
                        addOwner(rec.name);
                        if (rec.name) addOwner(rec.name + '_' + folderName);
                        addOwner(rec.authEmail);
                    }
                    const slots = ['a', 'b', 'c', 'd', 'f', 'g', 'h', 'i'];
                    // Slots this backfill owns are rewritten; any other key already on the
                    // node (a Google sign-in slot, a future one) is carried over untouched.
                    const existingAuthEmails = (data.settings && data.settings.authEmails) || {};
                    const authEmails = {};
                    Object.keys(existingAuthEmails).forEach((key) => {
                        if (slots.indexOf(key) === -1) authEmails[key] = existingAuthEmails[key];
                    });
                    Array.from(owners).slice(0, slots.length).forEach((value, i) => {
                        authEmails[slots[i]] = value;
                    });
                    emailUpdates[`users/${folderName}/settings/authEmails`] = authEmails;
                }

                // Purge plaintext passwords from every lookup record, including ones the
                // folder walk above does not touch. A record that still carries pass /
                // altPass / authPass is a usable credential for anyone who can read it,
                // so it becomes a verifier and the plaintext fields are deleted.
                let purged = 0;
                for (const [key, rec] of Object.entries(existingLookup)) {
                    if (!rec || typeof rec !== 'object') continue;
                    if (rec.pass == null && rec.altPass == null && rec.authPass == null) continue;
                    const merged = Object.assign({}, rec, updates[key] || {});
                    if (!merged.pv && rec.pass != null) {
                        const hashed = await Engine.hashSecret(String(rec.pass));
                        if (hashed) merged.pv = hashed;
                    }
                    if (!merged.altPv && rec.altPass != null) {
                        const hashedAlt = await Engine.hashSecret(String(rec.altPass));
                        if (hashedAlt) merged.altPv = hashedAlt;
                    }
                    merged.pass = null;
                    merged.altPass = null;
                    merged.authPass = null;
                    updates[key] = merged;
                    purged += 1;
                }

                if (Object.keys(updates).length > 0) {
                    await firebase.database().ref('admin_recovery/partner_lookup').update(updates);
                    console.log('🔁 Partner lookup synced:', Object.keys(updates).length, 'keys', purged ? '(' + purged + ' plaintext records purged)' : '');
                }
                if (Object.keys(emailUpdates).length > 0) {
                    try {
                        await firebase.database().ref().update(emailUpdates);
                        console.log('🔁 Folder ownership backfilled:', Object.keys(emailUpdates).length, 'folders');
                    } catch (ownerErr) {
                        console.warn('authEmails backfill skipped:', ownerErr && ownerErr.message);
                    }
                }
            } catch (e) {
                console.warn('syncAllVaultsToLookup skipped:', e.message);
            }
        }

        static async deleteUserAccount(username) {
            if (!Engine.isMaster()) throw new Error("Unauthorized");
            
            // 1. Get user data to find UID and password
            const snap = await firebase.database().ref(`users/${username.toLowerCase()}`).once('value');
            const data = snap.val();
            if (!data) throw new Error("User not found in database.");

            const lowerUser = username.toLowerCase();
            const email = lowerUser.includes('@') ? lowerUser : `${lowerUser}@zekra.app`;
            // A migrated vault keeps a verifier and no password, so this can no longer
            // sign in to delete the Firebase Auth account. The database node is still
            // removed; the Auth account is left for the master.
            const password = data.settings?.dualAuth?.a_p || data.p; 
            
            if (password) {
                const secondary = firebase.initializeApp(firebaseConfig, "Secondary_" + Date.now());
                try {
                    await secondary.auth().signInWithEmailAndPassword(email, password);
                    await secondary.auth().currentUser.delete();
                } catch (e) {
                    console.error("Auth account deletion failed:", e);
                } finally {
                    await secondary.delete();
                }
            }

            // 2. Delete from Database
            await firebase.database().ref(`users/${username.toLowerCase()}`).remove();
            return true;
        }


        static syncFrame(callback) {
            return (window.requestAnimationFrame || (cb => setTimeout(cb, 16)))(callback);
        }
    }
// =========================
// v4.4.1 PATCHES (Gallery, Fonts, Auto-Sync)
// =========================

// Debounced auto-sync scheduler
Engine.__sync = Engine.__sync || { timer: null, lastHash: null, inFlight: false };

Engine.__hashPayload = function(obj) {
    try { return JSON.stringify(obj); } catch (e) { return String(Date.now()); }
};

Engine.scheduleAutoCloudSync = function(getPayload, opts) {
    const debounceMs = (opts && typeof opts.debounceMs === 'number') ? opts.debounceMs : 850;
    let payload = getPayload ? getPayload() : null;
    if (!payload) return;

    const hash = Engine.__hashPayload(payload);
    if (Engine.__sync.lastHash === hash) return;
    Engine.__sync.lastHash = hash;

    if (Engine.__sync.timer) clearTimeout(Engine.__sync.timer);

    Engine.__sync.timer = setTimeout(async () => {
        if (Engine.__sync.inFlight) return;
        if (typeof window.pushToCloud !== 'function') return;

        Engine.__sync.inFlight = true;
        try {
            await window.pushToCloud();
        } catch (e) {
            console.error('Auto-sync pushToCloud failed:', e);
        } finally {
            Engine.__sync.inFlight = false;
        }
    }, debounceMs);
};

// Media detection helpers
Engine.isVideoFile = function(fileOrTypeOrName) {
    const type = (typeof fileOrTypeOrName === 'object' && fileOrTypeOrName && fileOrTypeOrName.type) ? fileOrTypeOrName.type : '';
    const name = (typeof fileOrTypeOrName === 'object' && fileOrTypeOrName && fileOrTypeOrName.name) ? fileOrTypeOrName.name : '';
    const t = String(type || '').toLowerCase();
    const n = String(name || '').toLowerCase();
    if (t.startsWith('video/')) return true;
    return /\.(mp4|mov|webm|ogg|m4v|avi|mkv)(\?.*)?$/.test(n);
};

Engine.inferMediaType = function(file) {
    return Engine.isVideoFile(file) ? 'video' : 'image';
};

Engine.readFileAsDataURL = function(file) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onerror = () => reject(new Error('Failed to read file'));
        fr.onload = () => resolve(fr.result);
        fr.readAsDataURL(file);
    });
};

Engine.prepareGalleryMediaItem = async function(file, caption) {
    const type = Engine.inferMediaType(file);
    const src = await Engine.readFileAsDataURL(file);
    return {
        id: 'gal_' + Date.now() + '_' + Math.random().toString(16).slice(2),
        type,
        src,
        caption: String(caption || '').trim(),
        createdAt: Date.now()
    };
};

// Font application for Name + Page Message
Engine.normalizeFontFamily = function(selValue) {
    if (!selValue) return "'Nunito'";
    const v = String(selValue).trim();
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) return v;
    return "'" + v.replace(/^'+|'+$/g, '') + "'";
};

Engine.applyFontToNameAndMessages = function(fontNameFamily, fontMsgFamily) {
    const famName = Engine.normalizeFontFamily(fontNameFamily);
    const famMsg = Engine.normalizeFontFamily(fontMsgFamily);

    const nameEl = document.getElementById('ui-n');
    const msgEl = document.getElementById('ui-msg');

    if (nameEl) nameEl.style.fontFamily = famName;
    if (msgEl) msgEl.style.fontFamily = famMsg;
};

window.SanctuaryEngine = Engine;

})();
