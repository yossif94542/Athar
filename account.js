/**
 * ZEKRA ACCOUNT LAYER
 * ----------------------------------------------------------------------------
 * One job: let a customer sign in with Google and have their own designs,
 * cards and orders follow them to another device.
 *
 * Ownership model (see database.rules.json):
 *   accounts/<auth.uid>  = { email, name, provider, vaultId, createdAt }
 *     read/write only by that uid.
 *   accounts/<uid>/vaultId may only name a couple folder whose
 *     users/<folder>/settings/authEmails/google (or googleB) equals the
 *     signed-in email, so nobody can point their account at someone else's
 *     folder.
 *
 * Nothing here widens access to another couple's folder: the folder is still
 * the unit of data, and the account is only a pointer to a folder that already
 * names your own verified email.
 */
(function () {
    if (window.ZekraAccount) return;

    var SESSION_KEY = 'zekra_session_id';   // the key SanctuaryEngine reads
    var DRAFT_MAX_BYTES = 512 * 1024;       // keep a draft write well under RTDB limits
    var listeners = [];
    var state = { ready: false, user: null, account: null };
    var restorePromise = null;
    var draftTimer = null;
    var pendingDraft = null;

    function auth() {
        if (typeof firebase === 'undefined' || !firebase.auth) return null;
        return firebase.auth();
    }

    function db() {
        if (typeof firebase === 'undefined' || !firebase.database) return null;
        return firebase.database();
    }

    function accountRef(uid) {
        return db().ref('accounts/' + uid);
    }

    // A Firebase user is a Google account when one of its providers is
    // google.com. Anonymous and synthetic email/password sessions are left
    // exactly as they are.
    function isGoogleUser(user) {
        if (!user || user.isAnonymous) return false;
        var providers = user.providerData || [];
        for (var i = 0; i < providers.length; i++) {
            if (providers[i] && providers[i].providerId === 'google.com') return true;
        }
        return false;
    }

    function vaultIdFor(uid) {
        return 'g_' + String(uid).slice(-12).toLowerCase();
    }

    function displayNameFor(user) {
        var name = (user && user.displayName) || '';
        if (!name && user && user.email) name = String(user.email).split('@')[0];
        return (name || 'Zekra').slice(0, 60);
    }

    function writeSession(account, uid) {
        var session = {
            id: account.vaultId,
            uid: uid,
            email: account.email,
            role: 'user',
            provider: 'google',
            displayName: account.name || '',
            partnerName: account.name || '',
            lastLogin: Date.now()
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        localStorage.setItem('userRole', 'user');
        if (account.name) localStorage.setItem('zekra_partner_name', account.name);
        return session;
    }

    /**
     * First sign-in for this uid: create the account record and a couple folder
     * that belongs to it. Two separate writes on purpose - the folder write is
     * validated as a whole object, and the account write is validated against
     * the folder's authEmails.
     */
    async function provision(user) {
        var uid = user.uid;
        var email = user.email;
        if (!email) throw new Error('Google did not return an email address for this account.');
        var vaultId = vaultIdFor(uid);
        var now = Date.now();
        var name = displayNameFor(user);

        await db().ref('users/' + vaultId).set({
            u: name,
            role: 'user',
            created: now,
            settings: {
                ownerUid: uid,
                provider: 'google',
                partnerA: name,
                partnerB: '',
                locked: false,
                authEmails: { google: email }
            }
        });

        var account = {
            email: email,
            name: name,
            provider: 'google',
            vaultId: vaultId,
            createdAt: now
        };
        await accountRef(uid).set(account);
        return account;
    }

    /**
     * Point this signed-in account at an existing couple folder. The rules only
     * accept a folder that already names this account's email, so this fails
     * with a plain message when the partner has not added the Gmail yet.
     */
    async function claimVault(vaultId) {
        var user = state.user;
        if (!user) throw new Error('Sign in with Google first.');
        var clean = String(vaultId || '').trim().toLowerCase();
        if (!clean) throw new Error('Enter the vault code you were given.');
        var ref = accountRef(user.uid);
        // An invite is a note, not a permission. The permission is written here, from
        // the invited account's own session, after they have signed in and typed the
        // code: that is what makes it an acceptance rather than a silent grant.
        try {
            var inviteSnap = await db().ref('users/' + clean + '/settings/invite').once('value');
            var invite = inviteSnap.val() || {};
            var myEmail = String(user.email || '').toLowerCase();
            if (invite.email && String(invite.email).toLowerCase() === myEmail) {
                var mineSnap = await db().ref('users/' + clean + '/settings/authEmails/googleB').once('value');
                if (!mineSnap.exists()) {
                    await db().ref('users/' + clean + '/settings/authEmails/googleB').set(myEmail);
                }
            }
        } catch (inviteErr) { /* no invite waiting for this account */ }
        try {
            await ref.child('vaultId').set(clean);
        } catch (err) {
            throw new Error('That vault does not list your Gmail yet. Ask your partner to add this email in the vault settings, then try again.');
        }
        var snap = await ref.once('value');
        var account = snap.val() || { email: user.email, name: displayNameFor(user), provider: 'google' };
        account.vaultId = clean;
        state.account = account;
        writeSession(account, user.uid);
        emit();
        return account;
    }

    async function adopt(user) {
        if (!isGoogleUser(user)) return null;
        var snap = await accountRef(user.uid).once('value');
        var account = snap.val();
        if (!account || !account.vaultId) {
            account = await provision(user);
        }
        state.user = user;
        state.account = account;
        state.ready = true;
        writeSession(account, user.uid);
        emit();
        return account;
    }

    function emit() {
        for (var i = 0; i < listeners.length; i++) {
            try { listeners[i](current()); } catch (e) { /* a listener bug must not break sign-in */ }
        }
    }

    function current() {
        if (!state.account) return null;
        return {
            uid: state.user ? state.user.uid : null,
            email: state.account.email,
            name: state.account.name || '',
            vaultId: state.account.vaultId,
            provider: state.account.provider || 'google'
        };
    }

    function friendlyError(err) {
        var code = (err && err.code) || '';
        var map = {
            'auth/operation-not-allowed': 'Google sign-in is not switched on for this site yet. / تسجيل الدخول بجوجل مش مفعّل لسه.',
            'auth/unauthorized-domain': 'This web address is not allowed to use Google sign-in yet. / العنوان ده مش مسموح بيه لسه.',
            'auth/popup-closed-by-user': 'Sign-in window was closed. / قفلت نافذة تسجيل الدخول.',
            'auth/cancelled-popup-request': 'Sign-in window was closed. / قفلت نافذة تسجيل الدخول.',
            'auth/account-exists-with-different-credential': 'This email already has an account with a password. Sign in with your name and password first.',
            'auth/network-request-failed': 'Connection problem. Check your internet and try again. / في مشكلة في النت.'
        };
        if (map[code]) return map[code];
        var message = (err && err.message) ? String(err.message) : 'Sign-in failed. Please try again.';
        return message.replace(/^Firebase:\s*/i, '').slice(0, 180);
    }

    var account = {
        /** Restore an existing Google session. Safe to call on every page. */
        restore: function () {
            if (restorePromise) return restorePromise;
            var a = auth();
            if (!a) { restorePromise = Promise.resolve(null); return restorePromise; }
            restorePromise = new Promise(function (resolve) {
                var settled = false;
                function finish(value) {
                    if (settled) return;
                    settled = true;
                    state.ready = true;
                    resolve(value);
                }
                // A redirect sign-in comes back here with the result in hand.
                a.getRedirectResult().then(function (cred) {
                    if (cred && cred.user) return adopt(cred.user);
                    return null;
                }).then(finish).catch(function () { finish(null); });
                a.onAuthStateChanged(function (user) {
                    if (!isGoogleUser(user)) return finish(null);
                    var stored = null;
                    try { stored = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { stored = null; }
                    // Never take over an active master session.
                    if (stored && stored.provider !== 'google' && stored.role === 'master') return finish(null);
                    adopt(user).then(finish).catch(function () { finish(null); });
                });
                setTimeout(function () { finish(state.account ? current() : null); }, 8000);
            });
            return restorePromise;
        },

        /** Continue with Google. Popup first, redirect when the popup cannot open. */
        signIn: async function () {
            var a = auth();
            if (!a) throw new Error('Firebase Auth is not loaded on this page.');
            var provider = new firebase.auth.GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            try {
                await a.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
            } catch (e) { /* older browsers: keep the default */ }
            try {
                var cred = await a.signInWithPopup(provider);
                return await adopt(cred.user);
            } catch (err) {
                var code = (err && err.code) || '';
                var retryWithRedirect = code === 'auth/popup-blocked' ||
                    code === 'auth/operation-not-supported-in-this-environment' ||
                    code === 'auth/web-storage-unsupported';
                if (!retryWithRedirect) throw new Error(friendlyError(err));
                await a.signInWithRedirect(provider);
                return null; // the page is leaving; getRedirectResult picks it up
            }
        },

        signOut: async function () {
            var a = auth();
            if (a) { try { await a.signOut(); } catch (e) { /* already gone */ } }
            localStorage.removeItem(SESSION_KEY);
            localStorage.removeItem('userRole');
            state.user = null;
            state.account = null;
            emit();
            window.location.replace('login.html');
        },

        /**
         * Put the partner's Gmail on this vault, so their own Google account can
         * claim it. Only someone already inside the folder can write this, which
         * is why the invite lives on the signed-in side of the login page.
         */
        invitePartner: async function (email) {
            if (!state.account || !state.user) throw new Error('Sign in with Google first.');
            var clean = String(email || '').trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('That does not look like an email address.');
            if (clean === String(state.account.email || '').toLowerCase()) throw new Error('That is your own email.');
            try {
                // The invite names the email and waits. It does not hand out access:
                // the invited account has to sign in and enter the vault code, and the
                // rules only let that account write its own slot afterwards.
                await db().ref('users/' + state.account.vaultId + '/settings/invite').set({
                    email: clean,
                    at: Date.now(),
                    by: String(state.account.email || '').toLowerCase()
                });
            } catch (e) {
                throw new Error('Could not save that invite. / مش قادر أحفظ الدعوة.');
            }
            return true;
        },

        current: current,
        claimVault: claimVault,
        onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },

        /**
         * Save the studio draft to the account so it follows the customer to
         * another device. Debounced: the studio calls its autosave on every
         * edit, and this must not turn into a write per keystroke.
         */
        saveDraft: function (draftState) {
            if (!state.account || !state.account.vaultId) return Promise.resolve(false);
            pendingDraft = draftState;
            if (draftTimer) clearTimeout(draftTimer);
            draftTimer = setTimeout(function () {
                draftTimer = null;
                account.saveDraftNow(pendingDraft);
            }, 4000);
            return Promise.resolve(true);
        },

        saveDraftNow: async function (draftState) {
            if (!state.account || !state.user) return false;
            var payload = draftState || pendingDraft;
            if (!payload) return false;
            pendingDraft = null;
            if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
            try {
                var json = JSON.stringify(payload);
                if (json.length > DRAFT_MAX_BYTES) {
                    // Drawings are inline PNG data URLs; drop them rather than fail
                    // the write. The text, layout and links still travel.
                    payload = JSON.parse(json);
                    if (payload.sideA) payload.sideA.drawing = '';
                    if (payload.sideB) payload.sideB.drawing = '';
                }
                await accountRef(state.user.uid).child('designs/latest').set({
                    state: payload,
                    updatedAt: Date.now()
                });
                return true;
            } catch (e) {
                return false;
            }
        },

        loadDraft: async function () {
            if (!state.account || !state.user) return null;
            try {
                var snap = await accountRef(state.user.uid).child('designs/latest').once('value');
                var val = snap.val();
                return (val && val.state) ? val.state : null;
            } catch (e) {
                return null;
            }
        },

        /** Keep the customer's own copy of an order next to their account. */
        saveOrder: async function (orderId, payload) {
            if (!state.account || !state.user) return false;
            try {
                var record = {};
                for (var k in (payload || {})) {
                    if (Object.prototype.hasOwnProperty.call(payload, k)) record[k] = payload[k];
                }
                record.uid = state.user.uid;
                record.accountEmail = state.account.email;
                record.savedAt = Date.now();
                await accountRef(state.user.uid).child('orders/' + orderId).set(record);
                return true;
            } catch (e) {
                return false;
            }
        },

        orders: async function () {
            if (!state.account || !state.user) return [];
            try {
                var snap = await accountRef(state.user.uid).child('orders').once('value');
                var val = snap.val() || {};
                return Object.keys(val).map(function (id) {
                    var row = val[id] || {};
                    row.orderId = id;
                    return row;
                }).sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
            } catch (e) {
                return [];
            }
        },

        friendlyError: friendlyError
    };

    window.ZekraAccount = account;

    // Kick off restore as soon as the SDK is up.
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { account.restore(); });
        } else {
            account.restore();
        }
    }
})();
