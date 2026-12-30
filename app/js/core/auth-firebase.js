// Firebase Email/Password auth (compat 10.7.0). Auth state is kept on the phone (LOCAL
// persistence), so a farmer who signed in once opens straight into the app with no signal.
import { fbApp } from "./channel.js";

/** Google's sign-in code asks the internet two things before it will say who is signed in, and everything
 *  else (the phone's own records too) waits for that. On a signal that never answers, the app sat on its logo
 *  for minutes (Tom, 30 Dec). So until it has answered once:
 *   - its pop-up helper is not fetched (it has no time limit, and we only sign in by email and password);
 *   - its check of the saved sign-in is told "no signal", so it opens with the one kept on the phone.
 *  app.js makes that check as soon as the app is open. Returns done(), which puts things back. */
export function openFromPhone(w = window) {
  if (!w.gapi) w.gapi = { iframes: { Iframe: function Iframe() {}, CROSS_ORIGIN_IFRAMES_FILTER: null, getContext: () => ({ open() { throw new Error("pop-up sign-in is not used"); } }) } };
  const real = w.fetch; const HOSTS = /^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//;
  const held = (req, opts) => (HOSTS.test(String((req && req.url) || req)) ? Promise.reject(new TypeError("opening from the phone")) : real.call(w, req, opts));
  w.fetch = held;
  return () => { if (w.fetch === held) w.fetch = real; };
}
export function createFirebaseAuth() {
  const firebase = window.firebase; const opened = openFromPhone();
  const a = fbApp(firebase).auth();
  try { a.setPersistence(firebase.auth.Auth.Persistence.LOCAL); } catch (e) { /* default is LOCAL */ }
  const stop = a.onAuthStateChanged(() => { opened(); setTimeout(() => stop(), 0); }, opened);
  const pub = (u) => (u ? { uid: u.uid, email: u.email, displayName: u.displayName || "", emailVerified: !!u.emailVerified } : null);
  const actionSettings = () => ({ url: location.href.split("#")[0] + "#/signin", handleCodeInApp: false });
  return {
    name: "firebase",
    user: () => pub(a.currentUser),
    onChange: (cb) => a.onAuthStateChanged((u) => cb(pub(u))),
    async signUp(email, password, displayName) {
      const cred = await a.createUserWithEmailAndPassword(email, password);
      if (displayName) await cred.user.updateProfile({ displayName });
      try { await cred.user.sendEmailVerification(actionSettings()); } catch (e) { console.warn("verification email", e); }
      return pub(a.currentUser);
    },
    signIn: async (email, password) => pub((await a.signInWithEmailAndPassword(email, password)).user),
    signOut: () => a.signOut(),
    sendVerification: () => a.currentUser.sendEmailVerification(actionSettings()),
    async reload() { if (a.currentUser) await a.currentUser.reload(); return pub(a.currentUser); },
    resetPassword: (email) => a.sendPasswordResetEmail(email, actionSettings()),
    updateName: (name) => a.currentUser.updateProfile({ displayName: name }),
    changeEmail: (email) => a.currentUser.verifyBeforeUpdateEmail(email, actionSettings()),
    reauthenticate(password) {
      const u = a.currentUser;
      return u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, password));
    },
    deleteUser: () => a.currentUser.delete(),
  };
}
